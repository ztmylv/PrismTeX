import { app, BrowserWindow, shell } from 'electron';
import { autoUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater';
import fs from 'node:fs';
import path from 'node:path';
import type { UpdateState } from '../shared/types';
import { loadSettings, saveSettings } from './fsManager';

const GITHUB_OWNER = 'ztmylv';
const GITHUB_REPO = 'PrismTeX';
const RELEASES_PAGE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const REPO_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
const LATEST_RELEASE_API_URL = `${REPO_API_URL}/releases/latest`;

interface GitHubAsset {
  name: string;
  url: string;
  browser_download_url: string;
  size?: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

let getMainWindow: () => BrowserWindow | null = () => null;
let initialized = false;
let nativeEventsWired = false;
let usingNativeUpdater = false;
let suppressNativeCheckError = false;
let inFlightCheck: Promise<UpdateState> | null = null;
let inFlightDownload = false;
let latestApiAssetUrl: string | null = null;
let latestAssetFileName: string | null = null;

const state: UpdateState = {
  status: 'idle',
  currentVersion: '1.0.0',
  latestVersion: null,
  releaseName: null,
  releaseNotes: null,
  releaseUrl: RELEASES_PAGE_URL,
  downloadUrl: null,
  downloadedFilePath: null,
  progressPercent: 0,
  bytesPerSecond: 0,
  transferred: 0,
  total: 0,
  isPackaged: false,
  error: null,
  needsAuth: false,
  checkedAt: null,
};

function broadcast(patch?: Partial<UpdateState>): UpdateState {
  if (patch) {
    Object.assign(state, patch);
  }
  const snapshot: UpdateState = { ...state };
  const win = getMainWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('updater:state-change', snapshot);
  }
  return snapshot;
}

function getEffectiveToken(): string {
  const saved = loadSettings().githubToken?.trim();
  if (saved) return saved;
  return (process.env.PRISMTEX_GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
}

function stripLeadingV(v: string): string {
  return v.trim().replace(/^v/i, '');
}

/**
 * Compares two semver strings (e.g. "1.2.0" vs "1.1.9" or "1.2.0-beta.1").
 * Returns > 0 if `a` is newer than `b`, < 0 if older, 0 if equal.
 */
function compareVersions(a: string, b: string): number {
  const cleanA = stripLeadingV(a);
  const cleanB = stripLeadingV(b);

  const [coreA, preA = ''] = cleanA.split('-', 2);
  const [coreB, preB = ''] = cleanB.split('-', 2);

  const partsA = coreA.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const partsB = coreB.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length, 3);

  for (let i = 0; i < maxLen; i++) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) return diff;
  }

  // Stable release is newer than prerelease of same core version
  if (!preA && preB) return 1;
  if (preA && !preB) return -1;
  if (preA && preB) return preA.localeCompare(preB, undefined, { numeric: true });
  return 0;
}

function normalizeReleaseNotes(raw: UpdateInfo['releaseNotes']): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.replace(/<[^>]+>/g, '').trim();
    return trimmed || null;
  }
  if (Array.isArray(raw)) {
    const joined = raw
      .map((entry) => {
        if (!entry) return '';
        const title = entry.version ? `v${stripLeadingV(entry.version)}` : '';
        const body = (entry.note || '').replace(/<[^>]+>/g, '').trim();
        return [title, body].filter(Boolean).join('\n');
      })
      .filter(Boolean)
      .join('\n\n')
      .trim();
    return joined || null;
  }
  return null;
}

function configureAutoUpdaterFeed(): void {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  const token = getEffectiveToken();
  if (token) {
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: GITHUB_OWNER,
      repo: GITHUB_REPO,
      private: true,
      token,
    });
    autoUpdater.requestHeaders = {
      Authorization: `token ${token}`,
    };
  } else {
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: GITHUB_OWNER,
      repo: GITHUB_REPO,
      releaseType: 'release',
    });
    autoUpdater.requestHeaders = {};
  }
}

function wireNativeAutoUpdaterEvents(): void {
  if (nativeEventsWired || !app.isPackaged) return;
  nativeEventsWired = true;

  autoUpdater.on('checking-for-update', () => {
    broadcast({
      status: 'checking',
      error: null,
      needsAuth: false,
    });
  });

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    usingNativeUpdater = true;
    const version = stripLeadingV(info.version);
    broadcast({
      status: 'available',
      latestVersion: version,
      releaseName: info.releaseName || `PrismTeX v${version}`,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/v${version}`,
      progressPercent: 0,
      bytesPerSecond: 0,
      transferred: 0,
      total: 0,
      error: null,
      needsAuth: false,
      checkedAt: Date.now(),
    });
  });

  autoUpdater.on('update-not-available', (info: UpdateInfo) => {
    usingNativeUpdater = false;
    broadcast({
      status: 'not-available',
      latestVersion: info?.version ? stripLeadingV(info.version) : state.currentVersion,
      releaseName: info?.releaseName || null,
      releaseNotes: normalizeReleaseNotes(info?.releaseNotes),
      error: null,
      needsAuth: false,
      checkedAt: Date.now(),
    });
  });

  autoUpdater.on('download-progress', (p: ProgressInfo) => {
    broadcast({
      status: 'downloading',
      progressPercent: Math.min(100, Math.max(0, Math.round(p.percent))),
      bytesPerSecond: Math.round(p.bytesPerSecond || 0),
      transferred: p.transferred || 0,
      total: p.total || 0,
      error: null,
    });
  });

  autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
    inFlightDownload = false;
    const version = info?.version ? stripLeadingV(info.version) : state.latestVersion;
    broadcast({
      status: 'downloaded',
      latestVersion: version,
      progressPercent: 100,
      bytesPerSecond: 0,
      error: null,
    });
  });

  autoUpdater.on('error', (err: Error) => {
    inFlightDownload = false;
    if (suppressNativeCheckError) {
      // Handled gracefully by GitHub API fallback during checkForUpdates()
      return;
    }
    const msg = err?.message || String(err);
    const looksLikeAuth = /\b(401|403|404)\b/.test(msg);
    broadcast({
      status: 'error',
      error: looksLikeAuth && !getEffectiveToken()
        ? '无法访问 GitHub Release（私有仓库需配置访问令牌，公开仓库请确认已发布 Release）。'
        : `更新失败：${msg}`,
      needsAuth: looksLikeAuth && !getEffectiveToken(),
    });
  });
}

async function fetchGitHubJson(url: string, token: string): Promise<{ status: number; data: unknown }> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': `PrismTeX/${state.currentVersion}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, data };
  } finally {
    clearTimeout(timeout);
  }
}

async function checkViaGitHubApi(): Promise<UpdateState> {
  const token = getEffectiveToken();
  usingNativeUpdater = false;
  latestApiAssetUrl = null;
  latestAssetFileName = null;

  try {
    const { status, data } = await fetchGitHubJson(LATEST_RELEASE_API_URL, token);

    if (status === 401 || status === 403) {
      return broadcast({
        status: 'error',
        needsAuth: true,
        error: token
          ? 'GitHub 访问令牌无效、已过期或缺少仓库读取权限，请更新令牌后重试。'
          : 'GitHub 仓库受访问限制，请填写 Personal Access Token 后重试（公开仓库无需令牌）。',
        checkedAt: Date.now(),
      });
    }

    if (status === 404) {
      // Distinguish between a private repo (repo endpoint also 404/401) and a repo with no releases yet (repo 200)
      try {
        const repoRes = await fetchGitHubJson(REPO_API_URL, token);
        if (repoRes.status === 200) {
          return broadcast({
            status: 'not-available',
            latestVersion: state.currentVersion,
            releaseName: null,
            releaseNotes: null,
            releaseUrl: RELEASES_PAGE_URL,
            downloadUrl: null,
            needsAuth: false,
            error: null,
            checkedAt: Date.now(),
          });
        }
      } catch {
        // Fall through to private-repo prompt below
      }

      return broadcast({
        status: 'error',
        needsAuth: true,
        error: token
          ? '未找到仓库或令牌无权访问私有仓库 ztmylv/PrismTeX，请确认令牌具备 repo 读取权限。'
          : '当前 GitHub 仓库为私有仓库，需要填写访问令牌 (PAT) 才能检查更新；若仓库改为公开则无需令牌。',
        checkedAt: Date.now(),
      });
    }

    if (status < 200 || status >= 300 || !data || typeof data !== 'object') {
      return broadcast({
        status: 'error',
        needsAuth: false,
        error: `GitHub Releases API 返回异常状态 (${status})，请稍后重试。`,
        checkedAt: Date.now(),
      });
    }

    const release = data as GitHubReleaseResponse;
    const rawTag = release.tag_name || release.name || '';
    const latestVersion = stripLeadingV(rawTag);
    if (!latestVersion) {
      return broadcast({
        status: 'not-available',
        latestVersion: state.currentVersion,
        releaseName: release.name || null,
        releaseNotes: release.body?.trim() || null,
        releaseUrl: release.html_url || RELEASES_PAGE_URL,
        downloadUrl: null,
        needsAuth: false,
        error: null,
        checkedAt: Date.now(),
      });
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const exeAsset =
      assets.find((a) => /prismtex.*setup.*\.exe$/i.test(a.name)) ||
      assets.find((a) => /\.exe$/i.test(a.name)) ||
      null;

    latestApiAssetUrl = exeAsset?.url || null;
    latestAssetFileName = exeAsset?.name || `PrismTeX-Setup-${latestVersion}.exe`;

    const hasUpdate = compareVersions(latestVersion, state.currentVersion) > 0;
    return broadcast({
      status: hasUpdate ? 'available' : 'not-available',
      latestVersion,
      releaseName: release.name?.trim() || `PrismTeX v${latestVersion}`,
      releaseNotes: release.body?.trim() || null,
      releaseUrl: release.html_url || RELEASES_PAGE_URL,
      downloadUrl: exeAsset?.browser_download_url || null,
      downloadedFilePath: null,
      progressPercent: 0,
      bytesPerSecond: 0,
      transferred: 0,
      total: exeAsset?.size || 0,
      needsAuth: false,
      error: null,
      checkedAt: Date.now(),
    });
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const detail = isAbort ? '请求超时，请检查网络连接。' : err instanceof Error ? err.message : String(err);
    return broadcast({
      status: 'error',
      needsAuth: false,
      error: `检查更新失败：${detail}`,
      checkedAt: Date.now(),
    });
  }
}

export function initUpdater(windowGetter: () => BrowserWindow | null): void {
  getMainWindow = windowGetter;
  state.currentVersion = stripLeadingV(app.getVersion() || '1.0.0');
  state.isPackaged = app.isPackaged;

  if (!initialized) {
    initialized = true;
    wireNativeAutoUpdaterEvents();
    configureAutoUpdaterFeed();
  }
}

export function getUpdateState(): UpdateState {
  state.currentVersion = stripLeadingV(app.getVersion() || '1.0.0');
  state.isPackaged = app.isPackaged;
  return { ...state };
}

export async function checkForUpdates(): Promise<UpdateState> {
  if (inFlightCheck) return inFlightCheck;

  inFlightCheck = (async () => {
    state.currentVersion = stripLeadingV(app.getVersion() || '1.0.0');
    state.isPackaged = app.isPackaged;

    broadcast({
      status: 'checking',
      error: null,
      needsAuth: false,
      progressPercent: 0,
      bytesPerSecond: 0,
    });

    if (app.isPackaged) {
      configureAutoUpdaterFeed();
      suppressNativeCheckError = true;
      try {
        const result = await autoUpdater.checkForUpdates();
        suppressNativeCheckError = false;
        if (result?.updateInfo) {
          const latestVersion = stripLeadingV(result.updateInfo.version);
          const hasUpdate = compareVersions(latestVersion, state.currentVersion) > 0;
          usingNativeUpdater = hasUpdate;
          return broadcast({
            status: hasUpdate ? 'available' : 'not-available',
            latestVersion,
            releaseName: result.updateInfo.releaseName || `PrismTeX v${latestVersion}`,
            releaseNotes: normalizeReleaseNotes(result.updateInfo.releaseNotes),
            releaseUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/v${latestVersion}`,
            needsAuth: false,
            error: null,
            checkedAt: Date.now(),
          });
        }
      } catch {
        suppressNativeCheckError = false;
        // Gracefully fall back to direct GitHub Releases API (handles missing latest.yml or private auth)
        return checkViaGitHubApi();
      }
    }

    // Unpackaged dev mode (or fallback when native check returned null)
    return checkViaGitHubApi();
  })();

  try {
    return await inFlightCheck;
  } finally {
    inFlightCheck = null;
  }
}

async function downloadInstallerFallback(): Promise<{
  started: boolean;
  filePath?: string;
  openedExternal?: boolean;
  error?: string;
}> {
  const token = getEffectiveToken();
  const targetUrl = token && latestApiAssetUrl ? latestApiAssetUrl : state.downloadUrl;

  if (!targetUrl) {
    await openReleasePage();
    return { started: false, openedExternal: true };
  }

  inFlightDownload = true;
  broadcast({
    status: 'downloading',
    progressPercent: 0,
    bytesPerSecond: 0,
    transferred: 0,
    error: null,
  });

  const downloadsDir = app.getPath('downloads');
  const fileName =
    latestAssetFileName ||
    `PrismTeX-Setup-${state.latestVersion || 'latest'}.exe`;
  const finalPath = path.join(downloadsDir, fileName);
  const partPath = `${finalPath}.part`;

  try {
    const headers: Record<string, string> = {
      'User-Agent': `PrismTeX/${state.currentVersion}`,
      Accept: token && latestApiAssetUrl ? 'application/octet-stream' : '*/*',
    };
    if (token && latestApiAssetUrl) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(targetUrl, { headers, redirect: 'follow' });
    if (!res.ok || !res.body) {
      throw new Error(`下载失败 (HTTP ${res.status})`);
    }

    const total = Number.parseInt(res.headers.get('content-length') || '0', 10) || state.total || 0;
    fs.mkdirSync(downloadsDir, { recursive: true });
    const outStream = fs.createWriteStream(partPath);
    const reader = res.body.getReader();

    let transferred = 0;
    const startMs = Date.now();
    let lastEmitMs = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          outStream.write(Buffer.from(value));
          transferred += value.byteLength;
          const now = Date.now();
          if (now - lastEmitMs >= 120) {
            lastEmitMs = now;
            const elapsedSec = Math.max((now - startMs) / 1000, 0.1);
            const percent = total > 0 ? Math.min(99, Math.round((transferred / total) * 100)) : 0;
            broadcast({
              status: 'downloading',
              progressPercent: percent,
              bytesPerSecond: Math.round(transferred / elapsedSec),
              transferred,
              total,
            });
          }
        }
      }
      await new Promise<void>((resolve, reject) => {
        outStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });
    } catch (streamErr) {
      outStream.destroy();
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {
        // ignore cleanup error
      }
      throw streamErr;
    }

    if (fs.existsSync(finalPath)) {
      fs.unlinkSync(finalPath);
    }
    fs.renameSync(partPath, finalPath);

    inFlightDownload = false;
    broadcast({
      status: 'downloaded',
      downloadedFilePath: finalPath,
      progressPercent: 100,
      bytesPerSecond: 0,
      transferred,
      total: total || transferred,
      error: null,
    });
    return { started: true, filePath: finalPath };
  } catch (err: unknown) {
    inFlightDownload = false;
    const msg = err instanceof Error ? err.message : String(err);
    broadcast({
      status: 'error',
      error: `下载安装包失败：${msg}`,
    });
    return { started: false, error: msg };
  }
}

export async function downloadUpdate(): Promise<{
  started: boolean;
  filePath?: string;
  openedExternal?: boolean;
  error?: string;
}> {
  if (inFlightDownload) {
    return { started: true };
  }

  if (app.isPackaged && usingNativeUpdater) {
    inFlightDownload = true;
    broadcast({
      status: 'downloading',
      progressPercent: 0,
      bytesPerSecond: 0,
      transferred: 0,
      error: null,
    });
    try {
      await autoUpdater.downloadUpdate();
      return { started: true };
    } catch (err: unknown) {
      inFlightDownload = false;
      const msg = err instanceof Error ? err.message : String(err);
      broadcast({
        status: 'error',
        error: `下载更新失败：${msg}`,
      });
      return { started: false, error: msg };
    }
  }

  return downloadInstallerFallback();
}

export async function installUpdate(): Promise<{ ok: boolean; error?: string }> {
  if (app.isPackaged && usingNativeUpdater) {
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
    return { ok: true };
  }

  if (state.downloadedFilePath && fs.existsSync(state.downloadedFilePath)) {
    const errMsg = await shell.openPath(state.downloadedFilePath);
    if (errMsg) {
      return { ok: false, error: errMsg };
    }
    return { ok: true };
  }

  await openReleasePage();
  return { ok: true };
}

export async function openReleasePage(): Promise<void> {
  await shell.openExternal(state.releaseUrl || RELEASES_PAGE_URL);
}

export function setUpdaterGithubToken(token: string): void {
  const settings = loadSettings();
  const nextToken = token.trim();
  saveSettings({
    ...settings,
    githubToken: nextToken,
  });
  configureAutoUpdaterFeed();
}
