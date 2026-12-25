import { spawn, execFile, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import type {
  CompileRequest,
  CompileResult,
  ConcreteEngineId,
  EngineId,
  EngineInfo,
  EngineStatus,
  ForwardSyncResult,
  InstallProgress,
  InverseSyncResult,
} from '../shared/types';
import { parseCompileLog } from './logParser';
import { SyncTexIndex } from './synctex';

let userDataDirOverride: string | null = null;

export function setUserDataDir(dir: string) {
  userDataDirOverride = dir;
}

export function getManagedBinDir(): string {
  if (process.env.PRISMTEX_BIN_DIR) {
    return path.resolve(process.env.PRISMTEX_BIN_DIR);
  }
  if (userDataDirOverride) {
    return path.join(userDataDirOverride, 'bin');
  }
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'prismtex', 'bin');
}

export function getManagedTectonicPath(): string {
  const exe = process.platform === 'win32' ? 'tectonic.exe' : 'tectonic';
  return path.join(getManagedBinDir(), exe);
}

interface CachedSyncIndex {
  index: SyncTexIndex;
  synctexPath: string;
  mtimeMs: number;
}

const syncCache = new Map<string, CachedSyncIndex>();
const activeProcesses = new Map<string, ChildProcess>();
const activeProcessExits = new Map<string, Promise<void>>();
const latestCompileSeq = new Map<string, number>();

export function clearSyncCache(projectRoot?: string) {
  if (projectRoot) {
    syncCache.delete(path.resolve(projectRoot).toLowerCase());
  } else {
    syncCache.clear();
  }
}

function getBuildDirPath(projectRoot: string): string {
  const hash = crypto.createHash('sha1').update(path.resolve(projectRoot).toLowerCase()).digest('hex').slice(0, 12);
  return path.join(os.tmpdir(), 'prismtex-builds', hash);
}

function findSyncTexFileInDir(dir: string, preferredStem?: string): { filePath: string; mtimeMs: number } | null {
  if (!dir || !fs.existsSync(dir)) return null;

  if (preferredStem) {
    for (const ext of ['.synctex.gz', '.synctex']) {
      const candidate = path.join(dir, `${preferredStem}${ext}`);
      try {
        const st = fs.statSync(candidate);
        if (st.isFile() && st.size > 0) {
          return { filePath: candidate, mtimeMs: st.mtimeMs };
        }
      } catch {
        // ignore
      }
    }
  }

  let best: { filePath: string; mtimeMs: number } | null = null;
  try {
    for (const entry of fs.readdirSync(dir)) {
      const lower = entry.toLowerCase();
      if (!lower.endsWith('.synctex.gz') && !lower.endsWith('.synctex')) continue;
      const full = path.join(dir, entry);
      try {
        const st = fs.statSync(full);
        if (st.isFile() && st.size > 0 && (!best || st.mtimeMs > best.mtimeMs)) {
          best = { filePath: full, mtimeMs: st.mtimeMs };
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
  return best;
}

function getOrLoadSyncIndex(projectRoot: string, hintFilePath?: string): SyncTexIndex | null {
  const key = path.resolve(projectRoot).toLowerCase();
  const cached = syncCache.get(key);
  if (cached) {
    return cached.index;
  }

  const preferredStem = hintFilePath
    ? path.basename(hintFilePath, path.extname(hintFilePath))
    : undefined;
  const buildDir = getBuildDirPath(projectRoot);
  const found =
    findSyncTexFileInDir(buildDir, preferredStem) ??
    findSyncTexFileInDir(path.resolve(projectRoot), preferredStem);

  if (!found) return null;

  try {
    const idx = SyncTexIndex.fromFile(found.filePath, path.resolve(projectRoot));
    syncCache.set(key, {
      index: idx,
      synctexPath: found.filePath,
      mtimeMs: found.mtimeMs,
    });
    return idx;
  } catch {
    return null;
  }
}

function killActiveProcess(projectKey: string): Promise<void> | undefined {
  const proc = activeProcesses.get(projectKey);
  const exitPromise = activeProcessExits.get(projectKey);
  activeProcesses.delete(projectKey);
  if (proc && !proc.killed) {
    try {
      proc.kill();
    } catch {
      // ignore
    }
  }
  return exitPromise;
}

function execFileAsync(cmd: string, args: string[], timeoutMs = 8000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(err);
      else resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
    });
  });
}

async function getVersionLine(exePath: string): Promise<string> {
  try {
    const { stdout, stderr } = await execFileAsync(exePath, ['--version'], 6000);
    const first = (stdout || stderr).split(/\r?\n/).find((l) => l.trim().length > 0);
    return first ? first.trim().slice(0, 60) : 'detected';
  } catch {
    return 'detected';
  }
}

async function findInPath(cmdName: string): Promise<string | null> {
  try {
    const finder = process.platform === 'win32' ? 'where.exe' : 'which';
    const { stdout } = await execFileAsync(finder, [cmdName], 4000);
    const first = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && fs.existsSync(l));
    return first ?? null;
  } catch {
    return null;
  }
}

function getCommonWindowsTexDirs(): string[] {
  const dirs: string[] = [];
  if (process.platform !== 'win32') return dirs;

  const texliveRoot = 'C:\\texlive';
  if (fs.existsSync(texliveRoot)) {
    try {
      for (const entry of fs.readdirSync(texliveRoot)) {
        const winBin = path.join(texliveRoot, entry, 'bin', 'windows');
        if (fs.existsSync(winBin)) dirs.push(winBin);
        const win32Bin = path.join(texliveRoot, entry, 'bin', 'win32');
        if (fs.existsSync(win32Bin)) dirs.push(win32Bin);
      }
    } catch {
      // ignore
    }
  }

  const miktexCandidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'MiKTeX', 'miktex', 'bin', 'x64'),
    'C:\\Program Files\\MiKTeX\\miktex\\bin\\x64',
    path.join(os.homedir(), '.cargo', 'bin'),
  ];
  for (const c of miktexCandidates) {
    if (c && fs.existsSync(c)) dirs.push(c);
  }
  return dirs;
}

const ENGINE_META: Record<ConcreteEngineId, { name: string; exe: string }> = {
  tectonic: { name: 'Tectonic', exe: process.platform === 'win32' ? 'tectonic.exe' : 'tectonic' },
  xelatex: { name: 'XeLaTeX', exe: process.platform === 'win32' ? 'xelatex.exe' : 'xelatex' },
  pdflatex: { name: 'pdfLaTeX', exe: process.platform === 'win32' ? 'pdflatex.exe' : 'pdflatex' },
  lualatex: { name: 'LuaLaTeX', exe: process.platform === 'win32' ? 'lualatex.exe' : 'lualatex' },
  latexmk: { name: 'latexmk', exe: process.platform === 'win32' ? 'latexmk.exe' : 'latexmk' },
};

export async function detectEngines(configuredEngine: EngineId = 'auto', customPath = ''): Promise<EngineStatus> {
  const engines: EngineInfo[] = [];
  const seenIds = new Set<string>();
  const extraDirs = getCommonWindowsTexDirs();

  // 1. Check managed Tectonic
  const managedTectonic = getManagedTectonicPath();
  if (fs.existsSync(managedTectonic)) {
    engines.push({
      id: 'tectonic',
      name: 'Tectonic (内置管理)',
      path: managedTectonic,
      version: await getVersionLine(managedTectonic),
      source: 'managed',
    });
    seenIds.add('tectonic');
  }

  // 2. Check PATH & common Windows dirs
  for (const id of ['tectonic', 'xelatex', 'pdflatex', 'lualatex', 'latexmk'] as ConcreteEngineId[]) {
    if (seenIds.has(id)) continue;
    let found = await findInPath(ENGINE_META[id].exe);
    if (!found) {
      for (const dir of extraDirs) {
        const candidate = path.join(dir, ENGINE_META[id].exe);
        if (fs.existsSync(candidate)) {
          found = candidate;
          break;
        }
      }
    }
    if (found) {
      engines.push({
        id,
        name: ENGINE_META[id].name,
        path: found,
        version: await getVersionLine(found),
        source: 'system',
      });
      seenIds.add(id);
    }
  }

  // 3. Determine active engine
  let activeEngine: ConcreteEngineId | null = null;
  if (customPath && fs.existsSync(customPath)) {
    const inferredId: ConcreteEngineId = configuredEngine !== 'auto' ? configuredEngine : 'tectonic';
    activeEngine = inferredId;
  } else if (configuredEngine !== 'auto' && engines.some((e) => e.id === configuredEngine)) {
    activeEngine = configuredEngine;
  } else if (engines.length > 0) {
    activeEngine = engines[0].id;
  }

  return {
    engines,
    activeEngine,
    configuredEngine,
    customPath,
    managedTectonicPath: managedTectonic,
  };
}

function httpsGetJson(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'PrismTeX-Desktop/1.0',
          Accept: 'application/vnd.github+json',
        },
        timeout: 20000,
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          httpsGetJson(res.headers.location).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
  });
}

function downloadFileWithRedirects(
  url: string,
  destPath: string,
  onPercent: (pct: number, received: number, total: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        headers: { 'User-Agent': 'PrismTeX-Desktop/1.0' },
        timeout: 60000,
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          downloadFileWithRedirects(res.headers.location, destPath, onPercent).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Download failed with HTTP ${res.statusCode}`));
          return;
        }
        const total = Number.parseInt(res.headers['content-length'] || '0', 10) || 0;
        let received = 0;
        const out = fs.createWriteStream(destPath);
        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (total > 0) {
            onPercent(Math.min(99, Math.round((received / total) * 100)), received, total);
          }
        });
        res.pipe(out);
        out.on('finish', () => {
          out.close();
          resolve();
        });
        out.on('error', (err) => {
          fs.rmSync(destPath, { force: true });
          reject(err);
        });
      }
    );
    request.on('error', reject);
    request.on('timeout', () => {
      request.destroy(new Error('Download timed out'));
    });
  });
}

export async function installTectonic(
  onProgress: (p: InstallProgress) => void
): Promise<{ success: boolean; path?: string; version?: string; error?: string }> {
  try {
    onProgress({ stage: 'fetching', percent: 5, message: '正在查询 Tectonic 最新发行版本…' });

    let downloadUrl =
      'https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.15.0/tectonic-0.15.0-x86_64-pc-windows-msvc.zip';
    let assetName = 'tectonic-x86_64-pc-windows-msvc.zip';

    try {
      const release = await httpsGetJson('https://api.github.com/repos/tectonic-typesetting/tectonic/releases/latest');
      if (release && Array.isArray(release.assets)) {
        const asset = release.assets.find(
          (a: any) => typeof a?.name === 'string' && a.name.endsWith('x86_64-pc-windows-msvc.zip')
        );
        if (asset?.browser_download_url) {
          downloadUrl = asset.browser_download_url;
          assetName = asset.name;
        }
      }
    } catch {
      // Fallback to pinned release URL if GitHub API rate-limits
    }

    const binDir = getManagedBinDir();
    fs.mkdirSync(binDir, { recursive: true });
    const tempZip = path.join(os.tmpdir(), `prismtex-${Date.now()}-${assetName}`);
    const tempExtractDir = path.join(os.tmpdir(), `prismtex-extract-${Date.now()}`);
    const targetExe = getManagedTectonicPath();

    onProgress({ stage: 'downloading', percent: 10, message: `正在下载 ${assetName}…` });
    await downloadFileWithRedirects(downloadUrl, tempZip, (pct, received, total) => {
      const mbDone = (received / (1024 * 1024)).toFixed(1);
      const mbTotal = total > 0 ? (total / (1024 * 1024)).toFixed(1) : '?';
      onProgress({
        stage: 'downloading',
        percent: 10 + Math.round(pct * 0.72),
        message: `正在下载 Tectonic… ${mbDone} / ${mbTotal} MB (${pct}%)`,
      });
    });

    onProgress({ stage: 'extracting', percent: 86, message: '正在解压 tectonic.exe…' });
    fs.mkdirSync(tempExtractDir, { recursive: true });
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${tempZip.replace(/'/g, "''")}' -DestinationPath '${tempExtractDir.replace(/'/g, "''")}' -Force`,
      ],
      60000
    );

    const extractedExe = path.join(tempExtractDir, 'tectonic.exe');
    if (!fs.existsSync(extractedExe)) {
      throw new Error('压缩包中未找到 tectonic.exe');
    }
    fs.copyFileSync(extractedExe, targetExe);

    fs.rmSync(tempZip, { force: true });
    fs.rmSync(tempExtractDir, { recursive: true, force: true });

    onProgress({ stage: 'verifying', percent: 95, message: '正在验证 Tectonic 引擎…' });
    const version = await getVersionLine(targetExe);
    onProgress({ stage: 'done', percent: 100, message: `Tectonic 安装完成：${version}` });

    return { success: true, path: targetExe, version };
  } catch (err: any) {
    const msg = err?.message || String(err);
    onProgress({ stage: 'error', percent: 0, message: `安装失败：${msg}` });
    return { success: false, error: msg };
  }
}

export function cancelCompile(projectRoot: string) {
  const key = path.resolve(projectRoot).toLowerCase();
  latestCompileSeq.set(key, (latestCompileSeq.get(key) ?? 0) + 1);
  killActiveProcess(key);
}

export function getBuildDirForProject(projectRoot: string): string {
  const dir = getBuildDirPath(projectRoot);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function compileLatex(
  req: CompileRequest,
  onStatus?: (stage: string, message: string) => void
): Promise<CompileResult> {
  const started = Date.now();
  const projectKey = path.resolve(req.projectRoot).toLowerCase();
  const compileSeq = (latestCompileSeq.get(projectKey) ?? 0) + 1;
  latestCompileSeq.set(projectKey, compileSeq);
  const isStale = () => latestCompileSeq.get(projectKey) !== compileSeq;

  const makeCancelledResult = (engineUsed: ConcreteEngineId | null, log = ''): CompileResult => ({
    success: false,
    cancelled: true,
    engineUsed,
    durationMs: Date.now() - started,
    pdfData: null,
    pdfPath: null,
    synctexPath: null,
    hasSyncTex: false,
    diagnostics: [],
    log,
  });

  // Cancel any in-flight compile for this workspace and briefly await OS file handle release
  const prevExit = killActiveProcess(projectKey);
  if (prevExit) {
    await Promise.race([
      prevExit,
      new Promise<void>((resolve) => setTimeout(resolve, 400)),
    ]);
  }
  if (isStale()) return makeCancelledResult(null);

  const status = await detectEngines(req.engine ?? 'auto', req.customPath ?? '');
  if (isStale()) return makeCancelledResult(null);

  if (!status.activeEngine) {
    return {
      success: false,
      engineUsed: null,
      durationMs: Date.now() - started,
      pdfData: null,
      pdfPath: null,
      synctexPath: null,
      hasSyncTex: false,
      diagnostics: [],
      log: '',
      errorMessage: '未检测到可用的 LaTeX 编译引擎，请先一键安装 Tectonic 或配置本机 TeX 引擎路径。',
    };
  }

  const engineId = status.activeEngine;
  const exePath =
    req.customPath && fs.existsSync(req.customPath)
      ? req.customPath
      : status.engines.find((e) => e.id === engineId)?.path;

  if (!exePath || !fs.existsSync(exePath)) {
    return {
      success: false,
      engineUsed: engineId,
      durationMs: Date.now() - started,
      pdfData: null,
      pdfPath: null,
      synctexPath: null,
      hasSyncTex: false,
      diagnostics: [],
      log: '',
      errorMessage: `找不到引擎可执行文件：${exePath || engineId}`,
    };
  }

  if (isStale()) return makeCancelledResult(engineId);

  const mainFile = path.resolve(req.mainFile);
  const workDir = path.dirname(mainFile);
  const mainBase = path.basename(mainFile);
  const stem = path.basename(mainFile, path.extname(mainFile));
  const outDir = getBuildDirForProject(req.projectRoot);

  let args: string[];
  if (engineId === 'tectonic') {
    args = ['-X', 'compile', mainBase, '--synctex', '--keep-logs', '--outdir', outDir];
  } else if (engineId === 'latexmk') {
    args = ['-pdf', '-synctex=1', '-interaction=nonstopmode', '-file-line-error', `-outdir=${outDir}`, mainBase];
  } else {
    args = ['-synctex=1', '-interaction=nonstopmode', '-file-line-error', `-output-directory=${outDir}`, mainBase];
  }

  const emitStatus = (stage: string, message: string) => {
    if (!isStale()) {
      onStatus?.(stage, message);
    }
  };

  emitStatus('compiling', `正在使用 ${ENGINE_META[engineId].name} 编译…`);

  let stdout = '';
  let stderr = '';
  let cancelled = false;
  let exitCode: number | null = null;
  let spawnErr: Error | null = null;

  let resolveExit!: () => void;
  const exitPromise = new Promise<void>((resolve) => {
    resolveExit = resolve;
  });
  activeProcessExits.set(projectKey, exitPromise);

  const proc = spawn(exePath, args, {
    cwd: workDir,
    windowsHide: true,
    env: { ...process.env },
  });
  activeProcesses.set(projectKey, proc);

  let timer: NodeJS.Timeout;
  const resetTimer = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!proc.killed) {
        proc.kill();
      }
    }, ms);
  };
  resetTimer(180000);

  proc.stdout?.setEncoding('utf8');
  proc.stderr?.setEncoding('utf8');
  const handleChunk = (chunk: string, isErr: boolean) => {
    if (isErr) stderr += chunk;
    else stdout += chunk;
    if (/downloading/i.test(chunk)) {
      resetTimer(180000);
      const m = /downloading\s+([^\r\n]+)/i.exec(chunk);
      emitStatus('downloading-bundle', m ? `正在获取宏包：${m[1].trim()}` : '正在自动获取宏包…');
    }
  };
  proc.stdout?.on('data', (chunk: string) => handleChunk(chunk, false));
  proc.stderr?.on('data', (chunk: string) => handleChunk(chunk, true));

  const cleanupTracking = () => {
    clearTimeout(timer);
    if (activeProcesses.get(projectKey) === proc) {
      activeProcesses.delete(projectKey);
    }
    if (activeProcessExits.get(projectKey) === exitPromise) {
      activeProcessExits.delete(projectKey);
    }
  };

  proc.on('error', (err) => {
    spawnErr = err;
    cleanupTracking();
    resolveExit();
  });

  proc.on('exit', (code, signal) => {
    const wasActive = activeProcesses.get(projectKey) === proc;
    cleanupTracking();
    if (!wasActive || isStale()) {
      cancelled = true;
    }
    if (signal === 'SIGTERM' && cancelled) {
      cancelled = true;
    }
    exitCode = code;
    resolveExit();
  });

  await exitPromise;

  if (cancelled || isStale()) {
    return makeCancelledResult(engineId, stdout + stderr);
  }

  if (spawnErr) {
    return {
      success: false,
      engineUsed: engineId,
      durationMs: Date.now() - started,
      pdfData: null,
      pdfPath: null,
      synctexPath: null,
      hasSyncTex: false,
      diagnostics: [],
      log: '',
      errorMessage: `启动引擎失败：${(spawnErr as Error).message}`,
    };
  }

  const pdfPath = path.join(outDir, `${stem}.pdf`);
  const synctexGzPath = path.join(outDir, `${stem}.synctex.gz`);
  const synctexRawPath = path.join(outDir, `${stem}.synctex`);
  const logFilePath = path.join(outDir, `${stem}.log`);

  let logContent = [stdout, stderr].filter(Boolean).join('\n');
  if (fs.existsSync(logFilePath)) {
    try {
      const fileLog = fs.readFileSync(logFilePath, 'utf8');
      logContent = logContent ? `${logContent}\n\n--- ${stem}.log ---\n${fileLog}` : fileLog;
    } catch {
      // ignore
    }
  }

  if (isStale()) {
    return makeCancelledResult(engineId, logContent);
  }

  const diagnostics = parseCompileLog(logContent, mainFile);
  const pdfStat = fs.existsSync(pdfPath) ? fs.statSync(pdfPath) : null;
  const pdfExists = !!pdfStat && pdfStat.size > 0;
  // Exit code 0 with non-fatal warnings (e.g. Tectonic font-path warnings) MUST still succeed and return pdfData
  const success = exitCode === 0 && pdfExists;
  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  const producedFreshPdf = !!pdfStat && pdfStat.mtimeMs >= started - 1500;
  const shouldReturnPdf = success || (pdfExists && !hasErrors && producedFreshPdf);
  const pdfData = shouldReturnPdf ? new Uint8Array(fs.readFileSync(pdfPath)) : null;

  let foundSyncTex: string | null = null;
  if (fs.existsSync(synctexGzPath)) foundSyncTex = synctexGzPath;
  else if (fs.existsSync(synctexRawPath)) foundSyncTex = synctexRawPath;

  let hasSyncTex = false;
  if (foundSyncTex && shouldReturnPdf && !isStale()) {
    try {
      const idx = SyncTexIndex.fromFile(foundSyncTex, workDir);
      const stMtime = fs.statSync(foundSyncTex).mtimeMs;
      if (!isStale()) {
        syncCache.set(projectKey, {
          index: idx,
          synctexPath: foundSyncTex,
          mtimeMs: stMtime,
        });
        hasSyncTex = true;
      }
    } catch {
      hasSyncTex = false;
    }
  }

  if (isStale()) {
    return makeCancelledResult(engineId, logContent);
  }

  return {
    success,
    engineUsed: engineId,
    durationMs: Date.now() - started,
    pdfData,
    pdfPath: shouldReturnPdf ? pdfPath : null,
    synctexPath: foundSyncTex,
    hasSyncTex,
    diagnostics,
    log: logContent,
    errorMessage: !success ? diagnostics.find((d) => d.severity === 'error')?.message || `编译失败（退出码 ${exitCode}）` : undefined,
  };
}

export function forwardSyncQuery(projectRoot: string, filePath: string, line: number): ForwardSyncResult | null {
  const idx = getOrLoadSyncIndex(projectRoot, filePath);
  if (!idx) return null;
  return idx.forwardSync(filePath, line);
}

export function inverseSyncQuery(projectRoot: string, page: number, xPt: number, yPt: number): InverseSyncResult | null {
  const idx = getOrLoadSyncIndex(projectRoot);
  if (!idx) return null;
  return idx.inverseSync(page, xPt, yPt);
}
