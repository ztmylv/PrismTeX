import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:5173';

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

const buildProc = spawn(process.execPath, [path.join(__dirname, 'build-electron.mjs')], {
  cwd: rootDir,
  stdio: 'inherit',
});

await new Promise((resolve, reject) => {
  buildProc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`build-electron failed: ${code}`))));
});

const viteProc = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--host', '127.0.0.1', '--port', '5173'], {
  cwd: rootDir,
  stdio: 'inherit',
});

await waitForServer(DEV_URL);

const electronProc = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['electron', '.'], {
  cwd: rootDir,
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: DEV_URL },
});

const cleanup = () => {
  viteProc.kill();
  electronProc.kill();
};

electronProc.on('exit', () => {
  cleanup();
  process.exit(0);
});
process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});
