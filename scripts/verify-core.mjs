import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

await verifyProjectManager();

console.log('ALL CORE VERIFICATIONS PASSED!');
