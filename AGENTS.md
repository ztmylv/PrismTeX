# PrismTeX — Project Guide & Agent Rules

> Persistent workspace context for Antigravity and coding agents working in this repository.
> Named `AGENTS.md` so it is automatically discovered and loaded at the workspace root.

## 1. Project Overview

**PrismTeX** is a standalone desktop LaTeX editor and real-time PDF previewer featuring an Apple-inspired **Liquid Glass** UI, WebGL aurora shader background, smooth spring physics animations, and zero-external-CLI **SyncTeX** bidirectional navigation.

- **Stack**: Electron 36 + React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS v4
- **Editor**: CodeMirror 6 + offline-bundled `@fontsource/jetbrains-mono` + KaTeX inline/hover math preview
- **PDF Viewer**: `pdfjs-dist` v5 continuous high-DPI viewer with selectable text layer
- **Motion & UI**: `motion` (`motion/react`), `lucide-react`, custom SVG displacement Liquid Glass filters, WebGL GLSL aurora background
- **OS Target**: Windows (PowerShell 5.1 shell environment — avoid `&&`/`||`, use `;` and check `$LASTEXITCODE`)

---

## 2. Architecture & File Map

```text
shared/
  types.ts                      # Single source of truth for IPC contracts, EngineId, AppSettings, DEFAULT_SETTINGS, PrismTexApi

electron/                       # Bundled to dist-electron/*.cjs via esbuild
  main.ts                       # Frameless BrowserWindow & IPC handler registration
  preload.ts                    # contextBridge exposing typed window.prismtex API
  compiler.ts                   # Multi-engine detection, managed Tectonic downloader, compile runner, SyncTeX cache
  synctex.ts                    # Pure TypeScript .synctex.gz / .synctex parser (forward & inverse sync)
  logParser.ts                  # Parses Tectonic, -file-line-error, classic TeX `!`, and box/LaTeX warnings
  fsManager.ts                  # Demo workspace, open folder/file dialogs, file tree, templates, PDF export, settings persistence
  templates.ts                  # Built-in starter templates (academic, math-notes, chinese-xelatex)

src/
  styles/index.css              # Fonts, KaTeX CSS, Tailwind v4, dual-theme CSS variables, glass & beam keyframes
  types/global.d.ts             # Window.prismtex ambient typing
  components/
    glass/
      LiquidGlassFilters.tsx    # Offscreen canvas bevel displacement map + SVG <filter id="liquid-glass-refract">
      LiquidGlass.tsx           # Reusable glass surface wrapper with pointer-tracking specular sheen (--mx/--my)
      AuroraBackground.tsx      # WebGL GLSL fluid aurora shader (dark/light palettes, quietMode, focusDimmed throttling)
      BorderBeam.tsx            # Conic-gradient iridescent border sweep shown while compiling
      MagneticButton.tsx        # Spring magnetic button using motion/react
      SyncBeamOverlay.tsx       # Cross-pane Bezier light beam + endpoint liquid ripples for SyncTeX jumps
      DynamicStatusIsland.tsx   # Morphing titlebar status pill (no-engine / installing / compiling / ready / error / warning)
    editor/
      LatexEditor.tsx           # CodeMirror 6 wrapper with reactive Compartments, jumpToLine(), Ctrl+S, Ctrl+Shift+J, Alt+Click
      latexLanguage.ts          # StreamLanguage syntax, foldService (\begin/\end & \section), smart autocompletion
      katexExtension.ts         # Inline display math widgets (when cursor outside) + hover tooltips
      focusModeExtension.ts     # Dims non-active paragraphs (.cm-focus-dimmed)
      editorThemes.ts           # 4 translucent themes (obsidian-glass, aurora-dusk, glacier-light, nordic-mist) + sync flash
      DisplaySettingsDrawer.tsx # Live customization popover for presets, themes, ligatures, typography, KaTeX, aurora
    preview/
      PdfPreview.tsx            # PDF.js viewer, zoom, dark invert, Sync Mode click handler & highlight rects
    workspace/
      TitleBar.tsx              # Frameless custom titlebar & controls
      WorkspaceSidebar.tsx      # Default-collapsed multi-file sidebar & templates
      DiagnosticsBar.tsx        # Collapsible compile error/warning & raw log bar
      EngineSetupModal.tsx      # Engine selector, custom path & one-click Tectonic installer
  App.tsx                       # Split-pane layout orchestrating editor, preview, sync beams & IPC

scripts/
  build-electron.mjs            # esbuild bundler for electron/main.ts & preload.ts -> dist-electron/*.cjs
  dev.mjs                       # Builds Electron, starts Vite on 127.0.0.1:5173, waits, launches Electron
  verify-core.mjs               # End-to-end compile, SyncTeX round-trip & logParser verification
```

---

## 3. Product & UX Invariants

1. **Frameless Liquid Glass Desktop App**: Custom draggable titlebar (`.app-drag` / `.app-no-drag`) with native minimize/maximize/close controls. Keep `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
2. **Multi-Engine Compilation + Zero-CLI SyncTeX**:
   - Auto-detect `tectonic`, `xelatex`, `pdflatex`, `lualatex`, `latexmk` (plus custom executable path).
   - Provide one-click managed `Tectonic` installation from GitHub Releases (`x86_64-pc-windows-msvc.zip`).
   - `.synctex.gz` parsing stays pure TypeScript inside `electron/synctex.ts` (no dependency on external `synctex` CLI).
3. **Real-Time Preview & Bidirectional Sync**:
   - Toggleable debounced auto-compile (~750ms default) + `Ctrl+S` immediate save & compile.
   - Zero-flash PDF refresh: keep existing rendered PDF visible while new bytes render, preserving scroll position and zoom.
   - **Sync Mode** toggle in titlebar:
     - **ON**: single-click PDF element triggers inverse sync (`pdf -> code`).
     - **OFF**: normal PDF text selection/copying works; `Ctrl+Click` still triggers inverse sync.
   - Forward sync (`code -> pdf`): toolbar button, `Ctrl+Shift+J`, or `Alt+Click` on a code line.
   - Every sync jump animates the cross-pane `SyncBeamOverlay` and endpoint highlights (`.cm-synctex-flash` / `.synctex-highlight-rect`).
4. **Editor Readability & Custom Display Modes**:
   - CodeMirror 6 with offline-bundled `JetBrains Mono` (ligatures toggleable).
   - Customizable font size, line height, max measure (`ch`), word wrap, line numbers, indent guides, folding, KaTeX preview.
   - 3 display mode presets: `standard`, `focus` (dims non-active paragraphs), `zen` (minimizes chrome).
   - 4 translucent themes aligned with dual app theme (`dark` default / `light`).
5. **Liquid Glass Visual Clarity**:
   - Apply SVG optical refraction (`liquid-glass-refractive`) to floating chrome/pills only — **never distort code editor text or PDF canvas pixels**.
   - WebGL `AuroraBackground` supports `quietMode` (zero GPU loop static gradient) and automatically dims/throttles in `focus`/`zen` mode.
6. **Lightweight Workspace Chrome**:
   - File tree sidebar starts collapsed by default; supports opening local folders/files, multi-tab editing, setting main entry `.tex` file, and 3 starter templates.
   - Bottom compile log & diagnostics bar starts collapsed and jumps to exact `file:line` on click.
   - PDF preview includes **Dark Mode Smart Invert** (`.pdf-canvas-invert`).

---

## 4. Commands & Verification

```powershell
# Type-check both renderer and Electron main/shared code
npm run typecheck

# Build Electron CJS bundles and Vite renderer dist/
npm run build

# Development mode (builds Electron, starts Vite on 127.0.0.1:5173, launches Electron)
npm run dev

# Launch built desktop app
npm run start

# Core compile + SyncTeX round-trip + logParser verification (once scripts/verify-core.mjs exists)
npm run verify:core
```

**PowerShell 5.1 note**: Do not chain commands with `&&` or `||`. Use `;` and check `$LASTEXITCODE`.

---

## 5. Known Pitfalls & Technical Constraints

- **Electron Packaging & Bundling**:
  - `electron/main.ts` and `electron/preload.ts` MUST be bundled as CommonJS `.cjs` with `external: ['electron']` (`scripts/build-electron.mjs`).
  - Keep `base: './'` in `vite.config.ts` so built `file://` assets resolve cleanly.
  - Import the PDF.js worker using Vite URL suffix: `pdfjs-dist/build/pdf.worker.min.mjs?url`.
- **Chromium SVG Filter Gotcha**:
  - Never put `display: none` on the `<svg>` in `LiquidGlassFilters.tsx` — Chromium disables `<filter>` definitions inside `display: none` subtrees. Keep `width="0" height="0"` with `position: absolute; overflow: hidden; pointer-events: none`.
- **SyncTeX Coordinates & Paths**:
  - Conversion factor: `(unit / 65781.76) * (magnification / 1000)` producing PDF top-left point coordinates (`x`, `y`, `width`, `height`).
  - TeX engines emit mixed slashes on Windows (`./main.tex`, `C:/...`, `C:\...`); preserve `path.resolve` normalization, lowercase keys on `win32`, and unique basename fallback.
- **Tectonic Behavior**:
  - Managed binary location: `%APPDATA%\prismtex\bin\tectonic.exe` (overridable via `PRISMTEX_BIN_DIR` for standalone tests).
  - First-run compilation downloads TeX bundle packages and can take 15–180s+; `electron/compiler.ts` resets the 180s idle timeout whenever `downloading` progress arrives.
  - Compile flags: `-X compile <mainBase> --synctex --keep-logs --outdir <outDir>`.
- **Isolated Build Directory**:
  - Build artifacts (`.pdf`, `.synctex.gz`, `.log`, `.aux`) go to `os.tmpdir()/prismtex-builds/<sha1(projectRoot)>` so user folders stay clean.
- **KaTeX Safety**:
  - Always pass `{ throwOnError: false, strict: false }` so incomplete formulas while typing never throw or crash the editor view.
  - Show inline display-math widgets only when the cursor is outside the math range; clicking moves the cursor inside raw LaTeX.

---

## 6. Conventions for Extending This Repo

- **Adding a new IPC channel**:
  1. Add method signature and types to `shared/types.ts` (`PrismTexApi`).
  2. Implement the `ipcMain.handle(...)` handler in `electron/main.ts`.
  3. Expose the method via `contextBridge.exposeInMainWorld('prismtex', ...)` in `electron/preload.ts`.
- **Adding a new editor display setting**:
  1. Add the field and default value to `AppSettings` / `DEFAULT_SETTINGS` in `shared/types.ts`.
  2. Wire a reactive CodeMirror `Compartment` in `src/components/editor/LatexEditor.tsx`.
  3. Add its control to `src/components/editor/DisplaySettingsDrawer.tsx`.
- **Verification before wrapping up**:
  - Run `npm run typecheck` and `npm run build` after code changes.
  - Run `npm run verify:core` whenever modifying `electron/compiler.ts`, `electron/synctex.ts`, or `electron/logParser.ts`.
  - Keep this `AGENTS.md` updated whenever major modules, scripts, or architectural invariants change.
