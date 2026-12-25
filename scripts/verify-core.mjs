import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const tmpDir = path.join(os.tmpdir(), 'prismtex-verify');
fs.mkdirSync(tmpDir, { recursive: true });

// 1. Bundle electron core modules for standalone Node verification
const bundlePath = path.join(tmpDir, 'core-bundle.mjs');
await build({
  entryPoints: [path.join(rootDir, 'electron', 'compiler.ts')],
  outfile: bundlePath,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  external: ['electron'],
  logLevel: 'silent',
});

const templatesPath = path.join(tmpDir, 'templates-bundle.mjs');
await build({
  entryPoints: [path.join(rootDir, 'electron', 'templates.ts')],
  outfile: templatesPath,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  logLevel: 'silent',
});

const core = await import(pathToFileURL(bundlePath).href);
const { TEMPLATES } = await import(pathToFileURL(templatesPath).href);

console.log('=== PrismTeX Core Verification ===');

// 2. Ensure Tectonic engine is installed
let status = await core.detectEngines('auto', '');
console.log('Detected engines:', status.engines.map((e) => `${e.id}(${e.source}): ${e.path}`));

if (!status.engines.some((e) => e.id === 'tectonic')) {
  console.log('Installing Tectonic into managed bin dir:', core.getManagedTectonicPath());
  const installRes = await core.installTectonic((p) => {
    if (p.stage === 'downloading' && p.percent % 15 === 0) {
      console.log(`  [${p.percent}%] ${p.message}`);
    } else if (p.stage !== 'downloading') {
      console.log(`  [${p.stage}] ${p.message}`);
    }
  });
  if (!installRes.success) {
    throw new Error(`Tectonic install failed: ${installRes.error}`);
  }
  status = await core.detectEngines('auto', '');
}

const tecPath = status.engines.find((e) => e.id === 'tectonic')?.path;
if (!tecPath) throw new Error('Tectonic binary still not found after installation');
console.log('Tectonic binary verified at:', tecPath);
console.log('Tectonic version:', execFileSync(tecPath, ['--version'], { encoding: 'utf8' }).trim());

// 3. Compile built-in Academic Paper template
const workDir = path.join(tmpDir, 'academic-test');
fs.mkdirSync(workDir, { recursive: true });
const mainTex = path.join(workDir, 'main.tex');
fs.writeFileSync(mainTex, TEMPLATES.academic.content, 'utf8');

console.log('Compiling academic template (first run may download bundle cache)...');
const compileRes = await core.compileLatex(
  { projectRoot: workDir, mainFile: mainTex, engine: 'tectonic' },
  (stage, msg) => console.log(`  [${stage}] ${msg}`)
);

console.log('Compile result:', {
  success: compileRes.success,
  engineUsed: compileRes.engineUsed,
  durationMs: compileRes.durationMs,
  pdfBytes: compileRes.pdfData?.length ?? 0,
  hasSyncTex: compileRes.hasSyncTex,
  synctexPath: compileRes.synctexPath,
  errorMessage: compileRes.errorMessage,
  diagnosticsCount: compileRes.diagnostics.length,
});

if (!compileRes.success) {
  console.error('LOG:\n', compileRes.log.slice(-2000));
  throw new Error('Academic template compilation failed');
}
if (!compileRes.pdfData || compileRes.pdfData.length < 1000) {
  throw new Error('Generated PDF is unexpectedly small or missing');
}
const header = Buffer.from(compileRes.pdfData.slice(0, 5)).toString('ascii');
if (header !== '%PDF-') {
  throw new Error(`Invalid PDF header: ${header}`);
}
if (!compileRes.hasSyncTex) {
  throw new Error('SyncTeX file was not generated or failed to parse');
}

// 4. Verify bidirectional SyncTeX accuracy
const lines = TEMPLATES.academic.content.split(/\r?\n/);
const findLine = (needle) => lines.findIndex((l) => l.includes(needle)) + 1;

const probes = [
  { label: 'Section 1 heading', line: findLine('\\section{Introduction}') },
  { label: 'Snell equation', line: findLine('n_1 \\sin\\theta_1') },
  { label: 'Cauchy paragraph', line: findLine('wavelength-dependent refraction') },
];

for (const probe of probes) {
  if (probe.line <= 0) throw new Error(`Probe line not found: ${probe.label}`);
  const fwd = core.forwardSyncQuery(workDir, mainTex, probe.line);
  console.log(`ForwardSync [${probe.label} L${probe.line}]:`, fwd);
  if (!fwd || fwd.rects.length === 0) {
    throw new Error(`Forward sync returned empty for ${probe.label} (L${probe.line})`);
  }
  const r = fwd.rects[0];
  if (r.page < 1 || r.x < -10 || r.x > 650 || r.y < -10 || r.y > 900 || r.width <= 0 || r.height <= 0) {
    throw new Error(`Forward sync rect out of bounds for ${probe.label}: ${JSON.stringify(r)}`);
  }

  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  const inv = core.inverseSyncQuery(workDir, r.page, cx, cy);
  console.log(`InverseSync [${probe.label} -> (${cx.toFixed(1)}, ${cy.toFixed(1)}) p${r.page}]:`, inv);
  if (!inv) {
    throw new Error(`Inverse sync returned null for ${probe.label}`);
  }
  const diff = Math.abs(inv.line - probe.line);
  if (diff > 3) {
    throw new Error(`Inverse sync line mismatch for ${probe.label}: expected ~${probe.line}, got ${inv.line} (diff ${diff})`);
  }
}

// 5. Verify diagnostic error extraction on intentionally broken LaTeX
const brokenDir = path.join(tmpDir, 'broken-test');
fs.mkdirSync(brokenDir, { recursive: true });
const brokenTex = path.join(brokenDir, 'broken.tex');
fs.writeFileSync(
  brokenTex,
  [
    '\\documentclass{article}',
    '\\begin{document}',
    'Hello world.',
    '\\thisCommandDoesNotExist{foo}',
    '\\end{document}',
  ].join('\n'),
  'utf8'
);

const brokenRes = await core.compileLatex({ projectRoot: brokenDir, mainFile: brokenTex, engine: 'tectonic' });
console.log('Broken compile diagnostics:', brokenRes.diagnostics);
if (brokenRes.success) {
  throw new Error('Expected broken TeX to fail');
}
if (!brokenRes.diagnostics.some((d) => d.severity === 'error')) {
  console.error('Broken log:\n', brokenRes.log);
  throw new Error('Expected at least one parsed error diagnostic');
}

async function verifyProjectManager() {
  console.log('\n=== PrismTeX Project Manager Verification ===');
  const pmTmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'prismtex-pm-verify-'));
  const dataDir = path.join(pmTmpRoot, 'userData');
  const projADir = path.join(pmTmpRoot, 'proj-alpha');
  const projBDir = path.join(pmTmpRoot, 'proj-beta');
  const tplBaseDir = path.join(pmTmpRoot, 'tpl-parent');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(projADir, { recursive: true });
  fs.mkdirSync(projBDir, { recursive: true });
  fs.mkdirSync(tplBaseDir, { recursive: true });

  const pmBundlePath = path.join(tmpDir, 'project-manager-bundle.mjs');
  const electronStubPlugin = {
    name: 'electron-stub',
    setup(buildCtx) {
      buildCtx.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'electron-stub' }));
      buildCtx.onLoad({ filter: /.*/, namespace: 'electron-stub' }, () => ({
        contents: `
          export const app = { getPath: () => process.env.PRISMTEX_TEST_DATA_DIR || '' };
          export const dialog = {
            showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
            showSaveDialog: async () => ({ canceled: true }),
          };
          export const shell = {
            showItemInFolder: () => {},
            openPath: async () => '',
          };
        `,
        loader: 'js',
      }));
    },
  };

  try {
    await build({
      entryPoints: [path.join(rootDir, 'electron', 'projectManager.ts')],
      outfile: pmBundlePath,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node20',
      plugins: [electronStubPlugin],
      logLevel: 'silent',
    });

    process.env.PRISMTEX_TEST_DATA_DIR = dataDir;
    const pm = await import(pathToFileURL(pmBundlePath).href);
    pm.setProjectDataDir(dataDir);

    // Prepare project files
    const aMain = path.join(projADir, 'main.tex');
    const aChapter = path.join(projADir, 'chapter1.tex');
    const aBib = path.join(projADir, 'refs.bib');
    const aFig = path.join(projADir, 'figure.png');
    fs.writeFileSync(aMain, '\\documentclass{article}\\begin{document}Alpha\\end{document}', 'utf8');
    fs.writeFileSync(aChapter, '\\section{Intro}Chapter 1', 'utf8');
    fs.writeFileSync(aBib, '@article{k,title={T}}', 'utf8');
    fs.writeFileSync(aFig, Buffer.from([137, 80, 78, 71]));

    const bPaper = path.join(projBDir, 'paper.tex');
    fs.writeFileSync(bPaper, '\\documentclass{article}\\begin{document}Beta\\end{document}', 'utf8');

    // 1. Register 2 projects & verify deterministic IDs + inspection
    const projA = pm.registerWorkspace(projADir);
    const projB = pm.registerWorkspace(projBDir, bPaper, 'Beta Original');
    if (projA.texFileCount !== 2 || projA.totalFileCount !== 4 || !projA.exists) {
      throw new Error(`Unexpected projA stats: ${JSON.stringify(projA)}`);
    }
    if (projA.previewFiles[0] !== aMain) {
      throw new Error(`Expected main.tex first in previewFiles, got ${projA.previewFiles[0]}`);
    }
    if (projB.name !== 'Beta Original' || projB.mainFile !== bPaper) {
      throw new Error(`Unexpected projB registration: ${JSON.stringify(projB)}`);
    }

    // 2. Rename/tags/pin/notes/recordCompile on projB
    const updatedB = pm.updateProjectMeta(projB.id, {
      name: 'Beta Renamed',
      tags: ['学术论文', '实验报告', '学术论文'],
      pinned: true,
      notes: 'Draft for submission',
    });
    pm.recordProjectCompile(projB.id, 'warning');
    if (!updatedB || updatedB.name !== 'Beta Renamed' || updatedB.tags.length !== 2 || !updatedB.pinned) {
      throw new Error(`updateProjectMeta failed: ${JSON.stringify(updatedB)}`);
    }

    // 3. Verify pinned sorting + compile status persistence
    const listed = pm.listProjects();
    if (listed.projects.length !== 2 || listed.projects[0].id !== projB.id) {
      throw new Error(`Expected pinned projB sorted first: ${JSON.stringify(listed.projects.map((p) => p.id))}`);
    }
    if (listed.projects[0].lastCompileStatus !== 'warning' || !listed.projects[0].lastCompiledAt) {
      throw new Error(`Compile status not persisted: ${JSON.stringify(listed.projects[0])}`);
    }

    // 4. Create template project in isolated subfolder
    const tplRes = await pm.createTemplateProject({
      templateId: 'math-notes',
      name: 'Calculus Notes',
      targetDir: tplBaseDir,
    });
    if (!tplRes || !tplRes.project.tags.includes('模板') || !fs.existsSync(tplRes.workspace.mainFile)) {
      throw new Error(`createTemplateProject failed: ${JSON.stringify(tplRes)}`);
    }

    // 5. Remember last opened & restore tabs/activeFile on projA
    pm.saveProjectSession(projA.id, {
      openTabs: [aMain, aChapter, path.join(projADir, 'missing.tex')],
      lastActiveFile: aChapter,
    });
    const openedA = pm.openProjectById(projA.id);
    if (!openedA || openedA.activeFile !== aChapter || openedA.openTabs.length !== 2) {
      throw new Error(`openProjectById session restore failed: ${JSON.stringify(openedA)}`);
    }
    const restored = pm.getInitialWorkspace();
    if (
      restored.project.id !== projA.id ||
      restored.activeFile !== aChapter ||
      restored.openTabs.length !== 2 ||
      restored.fallbackUsed
    ) {
      throw new Error(`getInitialWorkspace failed to restore projA: ${JSON.stringify(restored)}`);
    }

    // 5b. Verify getProjectPreview() reads .tex source, respects preferredFile, and detects local project-pdf
    const aLocalPdf = path.join(projADir, 'main.pdf');
    fs.writeFileSync(aLocalPdf, Buffer.from('%PDF-1.4\n%stub\n', 'ascii'));
    const previewMain = pm.getProjectPreview(projA.id);
    if (
      !previewMain ||
      !previewMain.exists ||
      previewMain.fileName !== 'main.tex' ||
      !previewMain.texSource.includes('Alpha') ||
      previewMain.pdfSource !== 'project-pdf' ||
      !previewMain.pdfData ||
      previewMain.pdfData.length < 5 ||
      previewMain.texFiles.length !== 2
    ) {
      throw new Error(`getProjectPreview(main) failed: ${JSON.stringify(previewMain)}`);
    }
    const previewChapter = pm.getProjectPreview(projA.id, aChapter);
    if (
      !previewChapter ||
      previewChapter.fileName !== 'chapter1.tex' ||
      !previewChapter.texSource.includes('Chapter 1') ||
      previewChapter.pdfSource !== 'project-pdf'
    ) {
      throw new Error(`getProjectPreview(preferredFile) failed: ${JSON.stringify(previewChapter)}`);
    }

    // 6. Delete projA folder on disk & verify graceful fallback without crash
    fs.rmSync(projADir, { recursive: true, force: true });
    const previewMissing = pm.getProjectPreview(projA.id);
    if (
      !previewMissing ||
      previewMissing.exists !== false ||
      previewMissing.pdfData !== null ||
      previewMissing.pdfSource !== null ||
      previewMissing.texFiles.length !== 0
    ) {
      throw new Error(`getProjectPreview(missing) failed: ${JSON.stringify(previewMissing)}`);
    }
    const fallbackRes = pm.getInitialWorkspace();
    if (!fallbackRes.fallbackUsed || !fallbackRes.fallbackNotice || !fallbackRes.workspace) {
      throw new Error(`Expected fallbackUsed=true when last project missing: ${JSON.stringify(fallbackRes)}`);
    }
    if (fallbackRes.project.id === projA.id) {
      throw new Error('Fallback should have switched away from deleted projA');
    }

    // 7. Remove projB from registry & verify disk files remain untouched
    const afterRemove = pm.removeProject(projB.id);
    if (afterRemove.projects.some((p) => p.id === projB.id)) {
      throw new Error('projB should be removed from registry');
    }
    if (!fs.existsSync(bPaper)) {
      throw new Error('CRITICAL: removeProject deleted files on disk!');
    }

    console.log('ProjectManager checks passed:', {
      registeredCountBeforeRemove: listed.projects.length,
      templateCreated: path.basename(tplRes.project.rootPath),
      fallbackNotice: fallbackRes.fallbackNotice,
      projBDiskPreserved: fs.existsSync(bPaper),
    });
  } finally {
    fs.rmSync(pmTmpRoot, { recursive: true, force: true });
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createValidPngBuffer(width, height, rgbA = [38, 128, 218], rgbB = [16, 185, 129]) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // filter None
    const t = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const px = rowOff + 1 + x * 3;
      const border = x < 4 || y < 4 || x >= width - 4 || y >= height - 4;
      if (border) {
        raw[px] = 20;
        raw[px + 1] = 40;
        raw[px + 2] = 70;
      } else {
        raw[px] = Math.round(rgbA[0] * (1 - t) + rgbB[0] * t);
        raw[px + 1] = Math.round(rgbA[1] * (1 - t) + rgbB[1] * t);
        raw[px + 2] = Math.round(rgbA[2] * (1 - t) + rgbB[2] * t);
      }
    }
  }

  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function assert(cond, message) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function verifyTwoColumnAndBlockSyncTex() {
  console.log('\n=== PrismTeX Two-Column & Whole-Block SyncTeX Verification ===');

  // Bundle synctex & latexBlocks for direct layout/parser assertions alongside core IPC wrappers
  const synctexBundlePath = path.join(tmpDir, 'synctex-bundle.mjs');
  await build({
    entryPoints: [path.join(rootDir, 'electron', 'synctex.ts')],
    outfile: synctexBundlePath,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    logLevel: 'silent',
  });
  const blocksBundlePath = path.join(tmpDir, 'blocks-bundle.mjs');
  await build({
    entryPoints: [path.join(rootDir, 'electron', 'latexBlocks.ts')],
    outfile: blocksBundlePath,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    logLevel: 'silent',
  });
  const { SyncTexIndex } = await import(pathToFileURL(synctexBundlePath).href);
  const { parseLatexBlocks } = await import(pathToFileURL(blocksBundlePath).href);

  // Unit check: latexBlocks edge cases (nested tabular/subfigure, comments, verbatim, standalone \includegraphics)
  {
    const sample = [
      '% \\begin{figure}',
      '100\\% valid text \\\\ % \\begin{table}',
      '\\begin{verbatim}',
      '\\begin{figure}',
      '\\includegraphics{fake.png}',
      '\\end{figure}',
      '\\end{verbatim}',
      '\\begin{figure}[t]',
      '  \\begin{subfigure}{0.45\\linewidth}',
      '    \\includegraphics[width=\\linewidth]{a.png}',
      '  \\end{subfigure}',
      '  \\caption{Nested subfigure}',
      '\\end{figure}',
      '\\begin{table*}[tb]',
      '  \\caption{Nested tabular}',
      '  \\begin{tabular}{ll}',
      '    A & B \\\\',
      '  \\end{tabular}',
      '\\end{table*}',
      '\\includegraphics[',
      '  width=0.5\\linewidth',
      ']{standalone.png}',
      'Inline math $a^2 + b^2 = c^2$ stays prose.',
      '\\begin{equation}',
      '  E = mc^2',
      '\\end{equation}',
      '\\begin{align*}',
      '  x &= 1 \\\\[4pt]',
      '  y &= 2',
      '\\end{align*}',
      '\\[',
      '  \\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}',
      '\\]',
      '$$ \\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0} $$',
    ].join('\n');
    const parsed = parseLatexBlocks(sample);
    assert(parsed.length === 7, `Expected 7 structural blocks in parser edge test, got ${JSON.stringify(parsed)}`);
    assert(
      parsed[0].startLine === 8 && parsed[0].endLine === 13 && parsed[0].kind === 'figure' && parsed[0].envName === 'figure',
      `Nested subfigure block mismatch: ${JSON.stringify(parsed[0])}`
    );
    assert(
      parsed[1].startLine === 14 && parsed[1].endLine === 19 && parsed[1].kind === 'table' && parsed[1].envName === 'table*',
      `Nested tabular inside table* mismatch: ${JSON.stringify(parsed[1])}`
    );
    assert(
      parsed[2].startLine === 20 && parsed[2].endLine === 22 && parsed[2].kind === 'figure' && parsed[2].envName === 'includegraphics',
      `Multi-line standalone includegraphics mismatch: ${JSON.stringify(parsed[2])}`
    );
    assert(
      parsed[3].startLine === 24 && parsed[3].endLine === 26 && parsed[3].kind === 'equation' && parsed[3].envName === 'equation',
      `Equation env block mismatch: ${JSON.stringify(parsed[3])}`
    );
    assert(
      parsed[4].startLine === 27 && parsed[4].endLine === 30 && parsed[4].kind === 'equation' && parsed[4].envName === 'align*',
      `Align* env with \\\\[4pt] block mismatch: ${JSON.stringify(parsed[4])}`
    );
    assert(
      parsed[5].startLine === 31 && parsed[5].endLine === 33 && parsed[5].kind === 'equation' && parsed[5].envName === '\\[...\\]',
      `Bracket display math block mismatch: ${JSON.stringify(parsed[5])}`
    );
    assert(
      parsed[6].startLine === 34 && parsed[6].endLine === 34 && parsed[6].kind === 'equation' && parsed[6].envName === '$$...$$',
      `Single-line double-dollar math block mismatch: ${JSON.stringify(parsed[6])}`
    );
    console.log('LaTeX structural block parser edge-case checks passed (7/7 blocks, incl. equations).');
  }

  const twoColDir = path.join(tmpDir, 'twocol-synctex-test');
  fs.rmSync(twoColDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(twoColDir, 'sections'), { recursive: true });

  // Generate real valid PNG images on disk
  fs.writeFileSync(path.join(twoColDir, 'plot_single.png'), createValidPngBuffer(240, 160, [14, 165, 233], [59, 130, 246]));
  fs.writeFileSync(path.join(twoColDir, 'plot_wide.png'), createValidPngBuffer(420, 140, [99, 102, 241], [14, 165, 233]));
  fs.writeFileSync(path.join(twoColDir, 'plot_inline.png'), createValidPngBuffer(200, 120, [16, 185, 129], [5, 150, 105]));

  // Multi-file \input subfile with standalone \includegraphics and paragraph
  const subTexPath = path.join(twoColDir, 'sections', 'subsec.tex');
  const subTexLines = [
    '\\section{Multi-File Subfile Analysis}',
    'SUBFILE-PARA-MARKER This paragraph lives inside an external subfile loaded via input and verifies Windows path resolution.',
    '',
    '\\noindent\\includegraphics[width=0.85\\columnwidth]{plot_inline.png}',
    '',
    'SUBFILE-AFTER-IMG Additional prose after the standalone image inside the subfile.',
  ];
  fs.writeFileSync(subTexPath, subTexLines.join('\n'), 'utf8');

  const mainTwoColTex = path.join(twoColDir, 'paper.tex');
  const mainLines = [
    '\\documentclass[twocolumn,10pt]{article}',
    '\\usepackage[margin=0.75in]{geometry}',
    '\\usepackage{graphicx}',
    '\\usepackage{booktabs}',
    '\\usepackage{amsmath}',
    '\\title{PrismTeX Two-Column SyncTeX Benchmark Paper}',
    '\\author{Verification Suite}',
    '\\date{}',
    '\\begin{document}',
    '\\maketitle',
    '',
    '\\section{Left Column Theory}',
    'LEFT-COL-P1 Line one of the left column establishes baseline optical refraction across dense dual-column typography.',
    'LEFT-COL-P2 Line two continues in the left column with carefully measured kerning and stable horizontal metrics.',
    'LEFT-COL-P3 Line three fills the left column body to ensure reliable side-by-side layout against the right column.',
    'LEFT-COL-P4 Line four examines spatial partitioning across narrow inter-column gutters without cross-column drift.',
    'LEFT-COL-P5 Line five evaluates deterministic coordinate transformations between PDF user space and TeX scaled points.',
    'LEFT-COL-P6 Line six adds further vertical coverage down the left column for thorough multi-band probing.',
    '',
    '\\begin{figure}[htbp]',
    '  \\centering',
    '  \\includegraphics[width=0.92\\columnwidth]{plot_single.png}',
    '  \\caption{Single-column spectral response curve with full image and caption unified selection.}',
    '  \\label{fig:single}',
    '\\end{figure}',
    '',
    'LEFT-COL-P7 Additional left-column discussion below the single-column figure so the column fills cleanly.',
    'LEFT-COL-P8 Continuing left-column analysis with extended prose to force the next section into the right column.',
    'LEFT-COL-P9 More left-column text describing experimental calibration procedures and measurement repeatability.',
    'LEFT-COL-P10 Concluding the left column with a crisp transition before forcing an explicit column break.',
    '\\newpage',
    '',
    '\\section{Right Column Experiments}',
    'RIGHT-COL-P1 Line one of the right column stands directly opposite the left column across the center gutter.',
    'RIGHT-COL-P2 Line two of the right column verifies strict column affinity even when clicking near the left edge.',
    'RIGHT-COL-P3 Line three provides dense right-column typography parallel to the left-column paragraphs.',
    'RIGHT-COL-P4 Line four validates anisotropic fallback distance so vertical gaps stay locked inside the right column.',
    'RIGHT-COL-P5 Line five ensures that right-column clicks never accidentally jump to left-column source lines.',
    'RIGHT-COL-P6 Line six extends the right column text block before presenting the single-column booktabs table.',
    '',
    '\\begin{table}[htbp]',
    '  \\centering',
    '  \\caption{Single-column booktabs performance summary across engines.}',
    '  \\label{tab:single}',
    '  \\begin{tabular}{lrr}',
    '    \\toprule',
    '    Engine & Latency (ms) & Accuracy \\\\',
    '    \\midrule',
    '    Tectonic & 0.14 & 99.8\\% \\\\',
    '    XeLaTeX & 0.18 & 99.6\\% \\\\',
    '    pdfLaTeX & 0.15 & 99.7\\% \\\\',
    '    LuaLaTeX & 0.21 & 99.5\\% \\\\',
    '    \\bottomrule',
    '  \\end{tabular}',
    '\\end{table}',
    '',
    'RIGHT-COL-P7 Post-table commentary in the right column discussing benchmark stability and throughput.',
    'RIGHT-COL-P8 Additional right-column text to balance page one before moving to spanning two-column floats.',
    '\\clearpage',
    '',
    '\\begin{figure*}[t]',
    '  \\centering',
    '  \\includegraphics[width=0.82\\textwidth,height=115pt]{plot_wide.png}',
    '  \\caption{Full-width spanning figure across both columns testing cross-gutter unified block selection.}',
    '  \\label{fig:wide}',
    '\\end{figure*}',
    '',
    '\\begin{table*}[t]',
    '  \\centering',
    '  \\caption{Full-width spanning booktabs table comparing multi-column SyncTeX metrics.}',
    '  \\label{tab:wide}',
    '  \\begin{tabular}{lcccc}',
    '    \\toprule',
    '    Benchmark Scenario & Queries & Mean Latency & Column Lock & Block Coverage \\\\',
    '    \\midrule',
    '    Left/Right Gutter Edge & 200 & 0.05 ms & 100\\% & N/A \\\\',
    '    Single-Column Figure & 50 & 0.03 ms & 100\\% & Full Image + Caption \\\\',
    '    Spanning Figure* & 50 & 0.03 ms & Span & Full Width + Caption \\\\',
    '    Single/Spanning Tables & 50 & 0.04 ms & 100\\% & Full Table + Rules \\\\',
    '    \\bottomrule',
    '  \\end{tabular}',
    '\\end{table*}',
    '',
    '\\section{Page Two Left Column}',
    'PAGE2-LEFT-1 First paragraph on page two beneath the spanning two-column floats in the left column.',
    '\\begin{equation}',
    '  n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2 + \\frac{\\Delta \\lambda}{\\lambda_0}',
    '\\end{equation}',
    'PAGE2-LEFT-2 Second paragraph in page two left column providing clear two-column structure below floats.',
    '\\begin{align}',
    '  \\alpha(t) &= \\int_0^t e^{-\\gamma s}\\,ds \\\\[4pt]',
    '  \\beta(t)  &= \\frac{1 - e^{-\\gamma t}}{\\gamma}',
    '\\end{align}',
    '\\[',
    '  \\mathcal{L}(\\theta) = \\sum_{i=1}^{N} \\| y_i - f_\\theta(x_i) \\|_2^2',
    '\\]',
    'PAGE2-LEFT-3 Third paragraph in page two left column adding vertical height to trigger column balance.',
    '\\newpage',
    '\\input{sections/subsec.tex}',
    '\\end{document}',
  ];
  fs.writeFileSync(mainTwoColTex, mainLines.join('\n'), 'utf8');

  const findMainLine = (needle) => {
    const idx = mainLines.findIndex((l) => l.includes(needle));
    assert(idx >= 0, `Could not find line containing: ${needle}`);
    return idx + 1;
  };
  const findSubLine = (needle) => {
    const idx = subTexLines.findIndex((l) => l.includes(needle));
    assert(idx >= 0, `Could not find subfile line containing: ${needle}`);
    return idx + 1;
  };

  console.log('Compiling two-column academic paper with real PNG images & booktabs...');
  const res = await core.compileLatex({
    projectRoot: twoColDir,
    mainFile: mainTwoColTex,
    engine: 'tectonic',
  });
  if (!res.success) {
    console.error('Two-column compile log:\n', res.log.slice(-2500));
    throw new Error(`Two-column paper compilation failed: ${res.errorMessage}`);
  }
  assert(res.hasSyncTex && res.synctexPath, 'Two-column compilation must produce valid SyncTeX');

  const rawIndex = SyncTexIndex.fromFile(res.synctexPath, twoColDir);
  const p1Layout = rawIndex.getPageLayout(1);
  console.log('Detected Page 1 layout:', p1Layout);
  assert(p1Layout && p1Layout.isTwoColumn, `Expected Page 1 to be detected as two-column: ${JSON.stringify(p1Layout)}`);
  assert(
    p1Layout.gutterRight > p1Layout.gutterLeft && p1Layout.gutterCenter > 220 && p1Layout.gutterCenter < 400,
    `Unexpected Page 1 gutter coordinates: ${JSON.stringify(p1Layout)}`
  );

  // Locate key line ranges in paper.tex
  const leftStart = findMainLine('\\section{Left Column Theory}');
  const leftEnd = findMainLine('LEFT-COL-P10');
  const rightStart = findMainLine('\\section{Right Column Experiments}');
  const rightEnd = findMainLine('RIGHT-COL-P8');

  const figStart = findMainLine('\\begin{figure}[htbp]');
  const figImgLine = findMainLine('plot_single.png');
  const figCapLine = findMainLine('\\caption{Single-column spectral');
  const figEnd = mainLines.findIndex((l, idx) => idx >= figStart && l.includes('\\end{figure}')) + 1;

  const tabStart = findMainLine('\\begin{table}[htbp]');
  const tabCapLine = findMainLine('\\caption{Single-column booktabs');
  const tabMidruleLine = mainLines.findIndex((l, idx) => idx >= tabStart && l.includes('\\midrule')) + 1;
  const tabEnd = mainLines.findIndex((l, idx) => idx >= tabStart && l.includes('\\end{table}')) + 1;

  const figStarStart = findMainLine('\\begin{figure*}[t]');
  const figStarImgLine = findMainLine('plot_wide.png');
  const figStarCapLine = findMainLine('\\caption{Full-width spanning figure');
  const figStarEnd = mainLines.findIndex((l, idx) => idx >= figStarStart && l.includes('\\end{figure*}')) + 1;

  const tabStarStart = findMainLine('\\begin{table*}[t]');
  const tabStarCapLine = findMainLine('\\caption{Full-width spanning booktabs');
  const tabStarMidruleLine = mainLines.findIndex((l, idx) => idx >= tabStarStart && l.includes('\\midrule')) + 1;
  const tabStarEnd = mainLines.findIndex((l, idx) => idx >= tabStarStart && l.includes('\\end{table*}')) + 1;

  const eqStart = findMainLine('\\begin{equation}');
  const eqBodyLine = findMainLine('n_1 \\sin\\theta_1');
  const eqEnd = mainLines.findIndex((l, idx) => idx >= eqStart && l.includes('\\end{equation}')) + 1;

  const alignStart = findMainLine('\\begin{align}');
  const alignRow2Line = findMainLine('\\beta(t)');
  const alignEnd = mainLines.findIndex((l, idx) => idx >= alignStart && l.includes('\\end{align}')) + 1;

  const bracketMathStart = mainLines.findIndex((l) => l.trim() === '\\[') + 1;
  assert(bracketMathStart > 0, 'Could not find standalone \\[ line');
  const bracketMathBodyLine = findMainLine('\\mathcal{L}(\\theta)');
  const bracketMathEnd = mainLines.findIndex((l, idx) => idx >= bracketMathStart && l.trim() === '\\]') + 1;

  // --- A. Left-column vs Right-column side-by-side affinity (including near-gutter clicks) ---
  const leftLine1 = findMainLine('LEFT-COL-P1');
  const leftLine4 = findMainLine('LEFT-COL-P4');
  const rightLine1 = findMainLine('RIGHT-COL-P1');
  const rightLine4 = findMainLine('RIGHT-COL-P4');

  const fwdLeft1 = core.forwardSyncQuery(twoColDir, mainTwoColTex, leftLine1);
  const fwdLeft4 = core.forwardSyncQuery(twoColDir, mainTwoColTex, leftLine4);
  const fwdRight1 = core.forwardSyncQuery(twoColDir, mainTwoColTex, rightLine1);
  const fwdRight4 = core.forwardSyncQuery(twoColDir, mainTwoColTex, rightLine4);
  assert(fwdLeft1 && fwdLeft4 && fwdRight1 && fwdRight4, 'Forward sync for left/right column lines must succeed');
  assert(
    fwdLeft1.page === 1 && fwdRight1.page === 1,
    `Expected left & right paragraphs side-by-side on page 1, got L=p${fwdLeft1.page}, R=p${fwdRight1.page}`
  );

  const leftRect1 = fwdLeft1.rects[0];
  const leftRect4 = fwdLeft4.rects[0];
  const rightRect1 = fwdRight1.rects[0];
  const rightRect4 = fwdRight4.rects[0];

  // Probe left column: center, near right edge, and just left of gutterCenter
  const leftProbes = [
    { label: 'left-center-1', x: leftRect1.x + leftRect1.width * 0.5, y: leftRect1.y + leftRect1.height * 0.5 },
    { label: 'left-near-gutter-1', x: p1Layout.gutterLeft - 2, y: leftRect1.y + leftRect1.height * 0.5 },
    { label: 'left-gutter-edge-1', x: p1Layout.gutterCenter - 1.5, y: leftRect1.y + leftRect1.height * 0.5 },
    { label: 'left-near-gutter-4', x: p1Layout.gutterLeft - 1, y: leftRect4.y + leftRect4.height * 0.5 },
    { label: 'left-gutter-edge-4', x: p1Layout.gutterCenter - 1, y: leftRect4.y + leftRect4.height * 0.5 },
  ];
  for (const p of leftProbes) {
    const inv = core.inverseSyncQuery(twoColDir, 1, p.x, p.y);
    assert(inv !== null, `Left probe ${p.label} returned null`);
    assert(
      inv.line >= leftStart && inv.line <= leftEnd,
      `Left probe ${p.label} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) jumped out of left column [${leftStart}..${leftEnd}] to L${inv.line}!`
    );
  }

  // Probe right column: center, near left edge, and just right of gutterCenter
  const rightProbes = [
    { label: 'right-center-1', x: rightRect1.x + rightRect1.width * 0.5, y: rightRect1.y + rightRect1.height * 0.5 },
    { label: 'right-near-gutter-1', x: p1Layout.gutterRight + 2, y: rightRect1.y + rightRect1.height * 0.5 },
    { label: 'right-gutter-edge-1', x: p1Layout.gutterCenter + 1.5, y: rightRect1.y + rightRect1.height * 0.5 },
    { label: 'right-near-gutter-4', x: p1Layout.gutterRight + 1, y: rightRect4.y + rightRect4.height * 0.5 },
    { label: 'right-gutter-edge-4', x: p1Layout.gutterCenter + 1, y: rightRect4.y + rightRect4.height * 0.5 },
  ];
  for (const p of rightProbes) {
    const inv = core.inverseSyncQuery(twoColDir, 1, p.x, p.y);
    assert(inv !== null, `Right probe ${p.label} returned null`);
    assert(
      inv.line >= rightStart && inv.line <= rightEnd,
      `Right probe ${p.label} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) jumped out of right column [${rightStart}..${rightEnd}] to L${inv.line}!`
    );
  }
  console.log('Two-column left/right & near-gutter affinity checks passed (10/10 probes, 0 cross-column jumps).');

  // --- B. Forward sync on figure, figure*, table, table* ---
  const verifyUnifiedBlockResult = (resObj, expected, label) => {
    assert(resObj !== null, `${label}: returned null`);
    assert(resObj.blockRange, `${label}: missing blockRange (${JSON.stringify(resObj)})`);
    assert(
      resObj.blockRange.startLine === expected.startLine &&
        resObj.blockRange.endLine === expected.endLine &&
        resObj.blockRange.kind === expected.kind &&
        resObj.blockRange.envName === expected.envName,
      `${label}: blockRange mismatch. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(resObj.blockRange)}`
    );
    const rects = resObj.rects ?? (resObj.rect ? [resObj.rect] : []);
    assert(rects.length >= 1, `${label}: missing unified rect(s)`);
    const r = rects[0];
    assert(r.kind === expected.kind, `${label}: rect.kind=${r.kind}, expected ${expected.kind}`);
    if (expected.minHeight) {
      assert(
        r.height >= expected.minHeight,
        `${label}: unified rect height ${r.height.toFixed(1)}pt < min ${expected.minHeight}pt (truncated!)`
      );
    }
    if (expected.minWidth) {
      assert(
        r.width >= expected.minWidth,
        `${label}: unified rect width ${r.width.toFixed(1)}pt < min ${expected.minWidth}pt`
      );
    }
    return r;
  };

  const figExpected = { startLine: figStart, endLine: figEnd, kind: 'figure', envName: 'figure', minHeight: 110, minWidth: 140 };
  const figFwdBegin = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, figStart), figExpected, 'Fwd \\begin{figure}');
  const figFwdImg = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, figImgLine), figExpected, 'Fwd \\includegraphics');
  const figFwdCap = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, figCapLine), figExpected, 'Fwd \\caption (figure)');
  assert(
    Math.abs(figFwdBegin.y - figFwdImg.y) < 1 && Math.abs(figFwdBegin.height - figFwdCap.height) < 1,
    'All lines inside figure must forward-sync to the identical unified rect'
  );

  const tabExpected = { startLine: tabStart, endLine: tabEnd, kind: 'table', envName: 'table', minHeight: 65, minWidth: 120 };
  const tabFwdBegin = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabStart), tabExpected, 'Fwd \\begin{table}');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabCapLine), tabExpected, 'Fwd \\caption (table)');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabMidruleLine), tabExpected, 'Fwd \\midrule (table)');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabEnd), tabExpected, 'Fwd \\end{table}');

  const figStarExpected = { startLine: figStarStart, endLine: figStarEnd, kind: 'figure', envName: 'figure*', minHeight: 110, minWidth: 280 };
  const figStarRect = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, figStarStart), figStarExpected, 'Fwd \\begin{figure*}');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, figStarImgLine), figStarExpected, 'Fwd \\includegraphics (figure*)');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, figStarCapLine), figStarExpected, 'Fwd \\caption (figure*)');

  const tabStarExpected = { startLine: tabStarStart, endLine: tabStarEnd, kind: 'table', envName: 'table*', minHeight: 65, minWidth: 280 };
  const tabStarRect = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabStarStart), tabStarExpected, 'Fwd \\begin{table*}');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabStarMidruleLine), tabStarExpected, 'Fwd \\midrule (table*)');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabStarCapLine), tabStarExpected, 'Fwd \\caption (table*)');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, tabStarEnd), tabStarExpected, 'Fwd \\end{table*}');

  // Equation / Align / Bracket display math unified blocks
  const eqExpected = { startLine: eqStart, endLine: eqEnd, kind: 'equation', envName: 'equation', minHeight: 12, minWidth: 60 };
  const eqFwdBegin = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, eqStart), eqExpected, 'Fwd \\begin{equation}');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, eqBodyLine), eqExpected, 'Fwd equation body');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, eqEnd), eqExpected, 'Fwd \\end{equation}');

  const alignExpected = { startLine: alignStart, endLine: alignEnd, kind: 'equation', envName: 'align', minHeight: 28, minWidth: 60 };
  const alignFwdBegin = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, alignStart), alignExpected, 'Fwd \\begin{align}');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, alignRow2Line), alignExpected, 'Fwd align row 2');
  verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, alignEnd), alignExpected, 'Fwd \\end{align}');

  const bracketExpected = { startLine: bracketMathStart, endLine: bracketMathEnd, kind: 'equation', envName: '\\[...\\]', minHeight: 14, minWidth: 60 };
  const bracketFwd = verifyUnifiedBlockResult(core.forwardSyncQuery(twoColDir, mainTwoColTex, bracketMathBodyLine), bracketExpected, 'Fwd \\[...\\]');

  for (const [label, rect, expected] of [
    ['equation', eqFwdBegin, eqExpected],
    ['align', alignFwdBegin, alignExpected],
    ['\\[...\\]', bracketFwd, bracketExpected],
  ]) {
    const cx = rect.x + rect.width * 0.5;
    const cy = rect.y + rect.height * 0.5;
    const invCenter = core.inverseSyncQuery(twoColDir, rect.page, cx, cy);
    verifyUnifiedBlockResult(invCenter, expected, `Inv ${label} center`);
    assert(invCenter.line === expected.startLine && invCenter.endLine === expected.endLine, `Inv ${label} line span mismatch`);
  }
  console.log('Standalone equation / align / \\[...\\] unified block checks passed (forward + inverse).');

  console.log('Whole-block forward sync passed:', {
    figureRect: `${figFwdBegin.width.toFixed(1)}x${figFwdBegin.height.toFixed(1)}pt p${figFwdBegin.page}`,
    tableRect: `${tabFwdBegin.width.toFixed(1)}x${tabFwdBegin.height.toFixed(1)}pt p${tabFwdBegin.page}`,
    figureStarRect: `${figStarRect.width.toFixed(1)}x${figStarRect.height.toFixed(1)}pt p${figStarRect.page}`,
    tableStarRect: `${tabStarRect.width.toFixed(1)}x${tabStarRect.height.toFixed(1)}pt p${tabStarRect.page}`,
  });

  // --- C. Inverse sync clicks across single-column figure (image center, top-left, bottom-right, caption) ---
  const figClickPoints = [
    { label: 'figure image center', x: figFwdBegin.x + figFwdBegin.width * 0.5, y: figFwdBegin.y + figFwdBegin.height * 0.4 },
    { label: 'figure image top-left', x: figFwdBegin.x + 8, y: figFwdBegin.y + 8 },
    { label: 'figure image bottom-right', x: figFwdBegin.x + figFwdBegin.width - 8, y: figFwdBegin.y + figFwdBegin.height * 0.72 },
    { label: 'figure caption', x: figFwdBegin.x + figFwdBegin.width * 0.5, y: figFwdBegin.y + figFwdBegin.height - 6 },
  ];
  for (const pt of figClickPoints) {
    const inv = core.inverseSyncQuery(twoColDir, figFwdBegin.page, pt.x, pt.y);
    verifyUnifiedBlockResult(inv, figExpected, `Inv ${pt.label}`);
    assert(inv.line === figStart && inv.endLine === figEnd, `Inv ${pt.label} line/endLine mismatch: ${inv.line}..${inv.endLine}`);
  }

  // --- D. Inverse sync clicks across spanning figure* (left, center/gutter, right, caption) ---
  const figStarClickPoints = [
    { label: 'figure* left', x: figStarRect.x + 20, y: figStarRect.y + figStarRect.height * 0.4 },
    { label: 'figure* center/gutter', x: figStarRect.x + figStarRect.width * 0.5, y: figStarRect.y + figStarRect.height * 0.45 },
    { label: 'figure* right', x: figStarRect.x + figStarRect.width - 20, y: figStarRect.y + figStarRect.height * 0.4 },
    { label: 'figure* caption', x: figStarRect.x + figStarRect.width * 0.5, y: figStarRect.y + figStarRect.height - 6 },
  ];
  for (const pt of figStarClickPoints) {
    const inv = core.inverseSyncQuery(twoColDir, figStarRect.page, pt.x, pt.y);
    verifyUnifiedBlockResult(inv, figStarExpected, `Inv ${pt.label}`);
    assert(inv.line === figStarStart && inv.endLine === figStarEnd, `Inv ${pt.label} line/endLine mismatch`);
  }

  // --- E. Inverse sync clicks across single-column table & spanning table* (caption, cells, rules/whitespace) ---
  const tabClickPoints = [
    { label: 'table caption', x: tabFwdBegin.x + tabFwdBegin.width * 0.5, y: tabFwdBegin.y + 8 },
    { label: 'table rule/whitespace', x: tabFwdBegin.x + tabFwdBegin.width * 0.5, y: tabFwdBegin.y + tabFwdBegin.height * 0.48 },
    { label: 'table cell left', x: tabFwdBegin.x + 20, y: tabFwdBegin.y + tabFwdBegin.height * 0.72 },
    { label: 'table cell right', x: tabFwdBegin.x + tabFwdBegin.width - 15, y: tabFwdBegin.y + tabFwdBegin.height - 8 },
  ];
  for (const pt of tabClickPoints) {
    const inv = core.inverseSyncQuery(twoColDir, tabFwdBegin.page, pt.x, pt.y);
    verifyUnifiedBlockResult(inv, tabExpected, `Inv ${pt.label}`);
    assert(inv.line === tabStart && inv.endLine === tabEnd, `Inv ${pt.label} line/endLine mismatch`);
  }

  const tabStarClickPoints = [
    { label: 'table* caption', x: tabStarRect.x + tabStarRect.width * 0.5, y: tabStarRect.y + 8 },
    { label: 'table* center/gutter', x: tabStarRect.x + tabStarRect.width * 0.5, y: tabStarRect.y + tabStarRect.height * 0.55 },
    { label: 'table* left cell', x: tabStarRect.x + 25, y: tabStarRect.y + tabStarRect.height * 0.75 },
    { label: 'table* right cell', x: tabStarRect.x + tabStarRect.width - 25, y: tabStarRect.y + tabStarRect.height - 8 },
  ];
  for (const pt of tabStarClickPoints) {
    const inv = core.inverseSyncQuery(twoColDir, tabStarRect.page, pt.x, pt.y);
    verifyUnifiedBlockResult(inv, tabStarExpected, `Inv ${pt.label}`);
    assert(inv.line === tabStarStart && inv.endLine === tabStarEnd, `Inv ${pt.label} line/endLine mismatch`);
  }
  console.log('Whole-block inverse sync checks passed (16/16 figure/table/figure*/table* probes).');

  // --- F. Multi-file \input + standalone \includegraphics ---
  const subParaLine = findSubLine('SUBFILE-PARA-MARKER');
  const subImgLine = findSubLine('plot_inline.png');
  const fwdSubPara = core.forwardSyncQuery(twoColDir, subTexPath, subParaLine);
  assert(fwdSubPara && fwdSubPara.rects.length > 0, 'Forward sync on \\input subfile paragraph failed');
  const subParaRect = fwdSubPara.rects[0];
  const invSubPara = core.inverseSyncQuery(
    twoColDir,
    subParaRect.page,
    subParaRect.x + subParaRect.width * 0.5,
    subParaRect.y + subParaRect.height * 0.5
  );
  assert(
    invSubPara && path.resolve(invSubPara.file).toLowerCase() === path.resolve(subTexPath).toLowerCase(),
    `Inverse sync on subfile paragraph returned wrong file: ${JSON.stringify(invSubPara)}`
  );

  const standaloneExpected = { startLine: subImgLine, endLine: subImgLine, kind: 'figure', envName: 'includegraphics', minHeight: 80 };
  const fwdStandalone = verifyUnifiedBlockResult(
    core.forwardSyncQuery(twoColDir, subTexPath, subImgLine),
    standaloneExpected,
    'Fwd standalone \\includegraphics in subfile'
  );
  const invStandalone = core.inverseSyncQuery(
    twoColDir,
    fwdStandalone.page,
    fwdStandalone.x + fwdStandalone.width * 0.5,
    fwdStandalone.y + fwdStandalone.height * 0.5
  );
  verifyUnifiedBlockResult(invStandalone, standaloneExpected, 'Inv standalone \\includegraphics in subfile');
  assert(
    path.resolve(invStandalone.file).toLowerCase() === path.resolve(subTexPath).toLowerCase(),
    `Standalone image inverse sync returned wrong file: ${invStandalone.file}`
  );
  console.log('Multi-file \\input & standalone \\includegraphics SyncTeX checks passed.');

  // --- G. Performance benchmark: 200 inverse sync queries across the two-column PDF ---
  const queryPoints = [];
  for (let i = 0; i < 200; i++) {
    const page = (i % 2) + 1;
    const x = 60 + ((i * 37) % 480);
    const y = 70 + ((i * 53) % 640);
    queryPoints.push({ page, x, y });
  }
  const t0 = performance.now();
  let hits = 0;
  for (const q of queryPoints) {
    if (core.inverseSyncQuery(twoColDir, q.page, q.x, q.y)) hits++;
  }
  const totalMs = performance.now() - t0;
  const avgMs = totalMs / queryPoints.length;
  console.log(`Inverse sync perf (200 queries): total=${totalMs.toFixed(2)}ms, avg=${avgMs.toFixed(4)}ms/query, hits=${hits}/200`);
  assert(avgMs < 2.0, `Inverse sync average latency ${avgMs.toFixed(3)}ms exceeded 2.0ms budget`);

  // --- H. Cache-miss lazy disk reload test ---
  core.clearSyncCache(twoColDir);
  const reloadedInv = core.inverseSyncQuery(
    twoColDir,
    figFwdBegin.page,
    figFwdBegin.x + figFwdBegin.width * 0.5,
    figFwdBegin.y + figFwdBegin.height * 0.4
  );
  verifyUnifiedBlockResult(reloadedInv, figExpected, 'Cache-miss lazy reload inverseSync');

  core.clearSyncCache(twoColDir);
  const reloadedFwd = core.forwardSyncQuery(twoColDir, mainTwoColTex, tabMidruleLine);
  verifyUnifiedBlockResult(reloadedFwd, tabExpected, 'Cache-miss lazy reload forwardSync');
  console.log('Cache-miss lazy SyncTeX disk reload checks passed (inverse + forward).');
}

await verifyTwoColumnAndBlockSyncTex();
await verifyProjectManager();

console.log('ALL CORE VERIFICATIONS PASSED!');
