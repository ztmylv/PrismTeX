import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

function copyMathLiveFontsPlugin(): Plugin {
  const sourceDir = path.resolve(__dirname, 'node_modules/mathlive/fonts');

  const mimeMap: Record<string, string> = {
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
  };

  let outDir = path.resolve(__dirname, 'dist');

  return {
    name: 'prismtex-mathlive-fonts',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/mathlive-fonts', (req, res, next) => {
        const rawUrl = (req.url || '/').split('?')[0];
        const safeRel = path.basename(decodeURIComponent(rawUrl));
        if (!safeRel || safeRel === '.' || safeRel === '..') {
          next();
          return;
        }
        const filePath = path.join(sourceDir, safeRel);
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          next();
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        fs.createReadStream(filePath).pipe(res);
      });
    },
    writeBundle() {
      if (!fs.existsSync(sourceDir)) {
        throw new Error(`MathLive fonts directory not found: ${sourceDir}`);
      }
      const targetDir = path.join(outDir, 'mathlive-fonts');
      fs.rmSync(targetDir, { recursive: true, force: true });
      fs.mkdirSync(targetDir, { recursive: true });
      for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        fs.copyFileSync(path.join(sourceDir, entry.name), path.join(targetDir, entry.name));
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), copyMathLiveFontsPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  optimizeDeps: {
    include: ['pdfjs-dist/legacy/build/pdf.mjs'],
  },
});
