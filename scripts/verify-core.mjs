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

console.log('ALL CORE VERIFICATIONS PASSED!');
