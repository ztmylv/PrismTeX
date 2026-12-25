# PrismTeX — Project Guide & Agent Rules

> Persistent workspace context for Antigravity and coding agents working in this repository.
> Named `AGENTS.md` so it is automatically discovered and loaded at the workspace root.

## 1. Project Overview

**PrismTeX** is a standalone desktop LaTeX editor and real-time PDF previewer featuring an Apple macOS Tahoe / visionOS inspired **Liquid Glass** UI, customizable ambient background engine (WebGL aurora / static gradient / solid), refined spring physics animations, and zero-external-CLI **SyncTeX** bidirectional navigation.

- **Stack**: Electron 36 + React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS v4 + `electron-builder` + `electron-updater`
- **Editor**: CodeMirror 6 + offline-bundled `@fontsource/jetbrains-mono` & `@fontsource/inter` + true leading-whitespace indent guides + Typora-style 5-mode KaTeX math preview + WYSIWYG floating Formula Studio (`mathlive` 0.111.4, offline `dist/mathlive-fonts/`) with targeted click-to-insert mode
- **PDF Viewer**: `pdfjs-dist` v5 (`legacy` build & worker for Electron 36 / Chromium 136 compatibility) continuous high-DPI viewer with selectable text layer and 7-state compile/PDF lifecycle
- **Motion & UI**: `motion` (`motion/react`), `lucide-react`, quantized per-size SVG displacement Liquid Glass filters, WebGL GLSL aurora / gradient / solid background engine
- **OS Target**: Windows (PowerShell 5.1 shell environment — avoid `&&`/`||`, use `;` and check `$LASTEXITCODE`)

---

## 2. Architecture & File Map

```text
shared/
  types.ts                      # Single source of truth for IPC contracts, EngineId, CompileUiPhase, BackgroundType, BackgroundPresetId, MathPreviewMode, AppSettings, DEFAULT_SETTINGS, PrismTexApi

electron/                       # Bundled to dist-electron/*.cjs via esbuild
  main.ts                       # Frameless BrowserWindow & IPC handler registration
  preload.ts                    # contextBridge exposing typed window.prismtex API
  compiler.ts                   # Multi-engine detection, managed Tectonic downloader, compile runner, SyncTeX cache + lazy disk reload
  synctex.ts                    # Pure TypeScript .synctex.gz / .synctex parser, two-column spatial index, column affinity & whole-block bounds
  latexBlocks.ts                # Comment/verbatim-aware mtime+size cached LaTeX figure/table/algorithm/graphic block parser
  logParser.ts                  # Parses Tectonic, -file-line-error, classic TeX `!`, and box/LaTeX warnings
  fsManager.ts                  # Demo workspace, open folder/file dialogs, openWorkspaceAtPath, file tree, templates, PDF export, backward-compatible settings persistence
  projectManager.ts             # Glass Archive project registry (projects.json atomic writes, live disk inspection, session restore, getProjectPreview, metadata-only remove, relocate)
  templates.ts                  # Built-in starter templates (academic, math-notes, chinese-xelatex)
  updater.ts                    # GitHub Releases auto-updater (ztmylv/PrismTeX): electron-updater + GitHub API fallback + optional PAT

src/
  styles/
    tokens.ts                   # 8 curated BackgroundPresets (BACKGROUND_PRESETS / BACKGROUND_PRESET_ORDER) & MOTION_TOKENS
    index.css                   # Fonts, KaTeX CSS, Tailwind v4, dual-theme CSS variables, @layer components glass surfaces & keyframes
    glassArchive.css            # Glass Archive #070a0d/pearl side-view file drawer, Harmony Green (#68e78e), folio & drawer pill styles (@layer components)
    formulaStudio.css           # Non-blocking floating MathLive WYSIWYG Formula Studio styles (@layer components)
  types/global.d.ts             # Window.prismtex ambient typing
  vite-env.d.ts                 # Vite client & legacy pdfjs-dist module typings
  components/
    glass/
      LiquidGlassFilters.tsx    # Quantized (16px buckets, <=32 cache) offscreen-canvas bevel displacement SVG <filter id="lg-..."> registry & LiquidGlassProvider
      LiquidGlass.tsx           # 3-layer glass surface wrapper (content / control / floating / pill / island) applying inline backdropFilter & Fresnel rims
      AuroraBackground.tsx      # Ambient canvas supporting 'aurora' (WebGL GLSL), 'gradient' (static CSS), and 'solid' (zero GPU loop) + brightness/saturation
      GlassButton.tsx           # Drift-free tactile Liquid Glass button (replaces MagneticButton; stable hit area, pointer sheen, 0.98 press)
      MagneticButton.tsx        # Backward-compatible re-export shim of GlassButton
      PrismLogo.tsx             # Minimal geometric monochrome prism SVG mark + Inter wordmark
      BorderBeam.tsx            # Restrained optical edge shimmer shown while compiling
      SyncBeamOverlay.tsx       # Cross-pane luminous Bezier beam, traveling pulse & dual-ring endpoint ripples for SyncTeX jumps
      DynamicStatusIsland.tsx   # Auto-shrinking/hover-expanding centered titlebar status pill/circular orb covering all 7 CompileUiPhase states + no-engine/installing
    editor/
      LatexEditor.tsx           # CodeMirror 6 wrapper with granular reactive Compartments, jumpToLine(), formula pick/insert API, Ctrl+S, Ctrl+Shift+J, Ctrl+Shift+M, Alt+Click
      formulaCatalog.ts         # FormulaFormat, 6 categorized KaTeX/MathLive palettes, keywords search, BALANCED_INLINE_SHORTCUTS, m×n matrix builder & LRU renderKatexSafe
      FormulaEditorModal.tsx    # Portal-mounted non-blocking draggable/resizable MathLive WYSIWYG Formula Studio & FormulaPickBanner pick-position HUD
      indentGuidesExtension.ts  # Viewport-only ViewPlugin placing 1px guides strictly in real leading whitespace (^[ \t]+)
      latexLanguage.ts          # Structure-aware StreamLanguage syntax, foldService (\begin/\end & \section), smart autocompletion
      katexExtension.ts         # Seamless borderless 5-mode KaTeX preview ('source' | 'hover' | 'inline' | 'display' | 'live')
      focusModeExtension.ts     # Dims non-active paragraphs & preserves active \begin{...}...\end{...} blocks (.cm-focus-dimmed)
      editorThemes.ts           # 4 translucent themes (obsidian-glass, aurora-dusk, glacier-light, nordic-mist) + sync flash
      DisplaySettingsDrawer.tsx # React Portal popover anchored to TitleBar button; Appearance (background + glass optics) & Editor tabs
    preview/
      PdfPreview.tsx            # Legacy pdfjs-dist v5 viewer, zoom, dark invert, 7-state empty/error handling, Sync Mode click handler & highlight rects
    projects/
      GlassArchiveWebGL.tsx     # Calm Rhine-Lab obsidian #070a0d / light #edf2f6 studio backdrop with restrained contact pool tracking previewId
      GlassFolderCarousel.tsx   # Oblique side-view physical file drawer (parallel rail, L->R occlusion, damped springs, wheel pointer lock, 3-stage spine-hinged unfold)
      LatexPaperPreview.tsx     # Dual-mode folio preview (pdfjs-dist/legacy Page 1 canvas + offline parseLatexDocumentPreview KaTeX paper sheet)
      GlassDossierDeck.tsx      # 3-column dossier inspection deck with per-project draft preservation map (draftsRef) & frozen editing state
      ProjectManagerModal.tsx   # Portal-mounted Glass Archive Project Manager overlay (Ctrl+Shift+P), unified previewId, previewReqIdRef race guard, grid view & template creator
    workspace/
      TitleBar.tsx              # Frameless 3-column grid titlebar, PrismLogo, borderless tabs (layoutId), centered status island & controls
      WorkspaceSidebar.tsx      # Default-collapsed multi-file sidebar & templates
      DiagnosticsBar.tsx        # Collapsible compile error/warning & raw log bar (Ctrl+`)
      EngineSetupModal.tsx      # React Portal modal for engine selector, custom path & one-click Tectonic installer
      UpdateModal.tsx           # React Portal modal for GitHub Releases update check, download, install & optional private-repo PAT
  App.tsx                       # Root LiquidGlassProvider, CSS var sync, compileRunIdRef race guard, split-pane layout & IPC orchestration

scripts/
  build-electron.mjs            # esbuild bundler for electron/main.ts & preload.ts -> dist-electron/*.cjs
  generate-icon.mjs             # Generates build/icon.png and multi-size Windows build/icon.ico
  dev.mjs                       # Builds Electron, starts Vite on 127.0.0.1:5173, waits, launches Electron
  verify-core.mjs               # End-to-end compile, SyncTeX round-trip & logParser verification

build/
  icon.png                      # Master app icon PNG
  icon.ico                      # Windows app & NSIS installer icon
docs/
  index.html                    # Interactive GitHub Pages showcase site (https://ztmylv.github.io/PrismTeX/)

electron-builder.yml            # Windows x64 NSIS packaging (release/PrismTeX-Setup-${version}.exe) & GitHub publish target
.github/workflows/release.yml   # GitHub Actions workflow auto-releasing Windows NSIS installer on v*.*.* tags
```

---

## 3. Product & UX Invariants

1. **Frameless Liquid Glass Desktop App**: Custom draggable titlebar (`.app-drag` / `.app-no-drag`) with native minimize/maximize/close controls and a 3-column grid keeping `DynamicStatusIsland` centered during width morphs. Keep `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
2. **Multi-Engine Compilation + Zero-CLI SyncTeX**:
   - Auto-detect `tectonic`, `xelatex`, `pdflatex`, `lualatex`, `latexmk` (plus custom executable path).
   - Provide one-click managed `Tectonic` installation from GitHub Releases (`x86_64-pc-windows-msvc.zip`).
   - `.synctex.gz` parsing stays pure TypeScript inside `electron/synctex.ts` (no dependency on external `synctex` CLI).
3. **Real-Time Preview, 7-State Lifecycle & Bidirectional Sync**:
   - Toggleable debounced auto-compile (~750ms default) + `Ctrl+S` immediate save & compile.
   - Track all 7 `CompileUiPhase` states (`uncompiled`, `compiling`, `loading-pdf`, `success`, `warning`, `compile-error`, `pdf-load-error`) with a renderer `compileRunIdRef` guard so stale results never overwrite newer compiles. `DynamicStatusIsland` auto-shrinks settled states (`success`, `warning`, `uncompiled`) into a `30×30px` circular Liquid Glass orb with a centered indicator dot after `3200ms` and smoothly expands on hover/focus (`700ms` leave grace); active/error states remain expanded.
   - `ignoreWarnings` (`忽略黄色警告`, default `false` in `AppSettings`, toggleable in Display Settings -> Editor): suppresses yellow compile warning alerts in `DynamicStatusIsland` (settling to `success` when `errorCount === 0`) and hides inline CodeMirror warning squiggles while keeping errors prominent and retaining all warnings/logs in `DiagnosticsBar` (``Ctrl+` ``).
   - Zero-flash PDF refresh: keep existing rendered PDF visible while new bytes render, preserving scroll position and zoom; surface PDF load errors explicitly rather than failing silently to `0 / 0`.
   - **Sync Mode** toggle in titlebar:
     - **ON**: single-click PDF element triggers inverse sync (`pdf -> code`).
     - **OFF**: normal PDF text selection/copying works; `Ctrl+Click` still triggers inverse sync.
   - Forward sync (`code -> pdf`): toolbar button, `Ctrl+Shift+J`, or `Alt+Click` on a code line.
   - Every sync jump animates the enhanced cross-pane `SyncBeamOverlay` (Bezier light arc, traveling photon pulse, dual-ring endpoint ripples) and destination highlights (`.cm-synctex-flash` / `.cm-synctex-block-*` in CodeMirror and `.synctex-highlight-rect` / `.synctex-highlight-block` in PDF).
   - **Two-Column Spatial Index & Whole-Block Selection**: `electron/synctex.ts` detects per-page two-column gutters and builds a column-partitioned 24pt Y-band spatial index (`~0.01ms/query`) with strict column affinity (preventing cross-gutter mis-jumps while preserving `figure*`/`table*` spans). `electron/latexBlocks.ts` unifies `figure`/`table`/`tabular`/`longtable`/`tikzpicture`/`algorithm`, standalone `\includegraphics`, and display formula blocks (`equation*`/`align*`/`gather*`/`multline*`/`eqnarray*`/`displaymath`/`subequations`/`\[...\]`/`$$...$$`) so clicking anywhere on a figure, table, or equation frames the entire block on the PDF (no 60pt height truncation) and jumps to & highlights the entire multi-line code block in the editor; `electron/compiler.ts` lazily loads `.synctex.gz` from disk on `syncCache` miss.
4. **Editor Readability, Indent Guides & Seamless Math Preview**:
   - CodeMirror 6 with offline-bundled `JetBrains Mono` (ligatures toggleable) and CJK font fallback stack.
   - True leading-whitespace indent guides (`indentGuidesExtension.ts`) — never draw guides on prose or soft-wrapped lines.
   - 5-mode KaTeX math preview (`MathPreviewMode`: `source`, `hover`, `inline`, `display`, `live`) with borderless inline/display rendering; clicking or moving the cursor into a formula unfolds raw LaTeX cleanly.
   - WYSIWYG Floating Formula Studio (`FormulaEditorModal.tsx`, `formulaCatalog.ts`, `formulaStudio.css`, `Ctrl+Shift+M` / TitleBar `Σ` button / double-click rendered KaTeX widget): powered by offline-bundled `mathlive` 0.111.4 (`copyMathLiveFontsPlugin()` in `vite.config.ts` -> `dist/mathlive-fonts/`, 20 `.woff2` fonts). Renders as a non-blocking draggable/resizable Liquid Glass window (`aria-modal="false"`, no dark backdrop scrim, bounds persisted in `localStorage`) with balanced smart shortcuts (`<= >= != -> => <=> +- -+ ~~ ...`, `/` frac, `^/_`, `\command` completion without hijacking plain words), bidirectional LaTeX source sync, fuzzy symbol search + recents/favorites, matrix `+行/-行/+列/-列` & `1–6 × 1–6` builder, Undo/Redo/Wrap helpers, continuous-insert pin toggle, and targeted click-to-insert mode (`FormulaPickBanner`).
   - 3 display mode presets (`standard`, `focus`, `zen`) and 4 translucent editor themes (`obsidian-glass`, `aurora-dusk`, `glacier-light`, `nordic-mist`).
5. **3-Layer Liquid Glass & Background Customization**:
   - **Layer 1 (Background)**: `BackgroundType` (`aurora` | `gradient` | `solid`) + 8 `BackgroundPresetId` presets (`obsidian`, `graphite`, `midnight`, `ocean`, `arctic`, `ivory`, `sage`, `lavender`) + custom solid HEX, 3 aurora colors, speed, brightness, and saturation; `gradient` and `solid` run zero WebGL/RAF loops, and `aurora` throttles in `focus`/`zen` modes.
   - **Layer 2 (Content Panes)**: `.glass-content-pane` stays optically flat — **never distort code editor text or PDF canvas pixels**.
   - **Layer 3 (Floating Chrome)**: Floating pills, popovers, and modals use `<LiquidGlass refractive>` with rim-only bevel displacement and live `glassOpacity` / `glassBlur` / `glassRefraction` controls.
   - Floating overlays (`DisplaySettingsDrawer`, `FormulaEditorModal`, `FormulaPickBanner`, `EngineSetupModal`, `UpdateModal`, `ProjectManagerModal`) MUST render via `createPortal(..., document.body)` with `position: fixed`, adaptive light/dark `.modal-backdrop-scrim` contrast for legibility across light and dark themes, viewport clamping, click-outside & `Escape` dismissal, and focus restoration so they never squeeze `<main>`.
6. **Glass Archive Project Management System**:
   - Persistent `projects.json` registry in `%APPDATA%\prismtex` (overridable via `PRISMTEX_TEST_DATA_DIR`) using atomic writes and deterministic SHA-1 16-char project IDs exposed under the `projects` IPC namespace (`window.prismtex.projects.*`), including instant zero-compile `projects.getPreview(projectId, filePath?)` (12-char SHA-1 build-cache PDF lookup or project PDF + capped UTF-8 `.tex` source).
   - **Interactive Side-View Physical File Drawer** (`GlassFolderCarousel.tsx`): unified oblique parallel rail (`pt(s,t)=[x+s*w, y+t*h-s*d]`) with **left-to-right physical painter's occlusion** (each left folder's right half tucks cleanly behind its right neighbor's crisp spine so every spine label stays unobstructed), real-project count + smooth `scrollOffset` for 40+ projects, single `previewId` source of truth, static resting-spine hit-zones with `8px` hysteresis, wheel/trackpad accumulation + stationary pointer lock (`>=7px` travel to unlock), 4-substep damped spring physics (lift/pull/emerald, neighbor parting `[0, 36, 15, 5]` right / `[0, 26, 12, 4]` left, auto-sleeping `rAF`, `prefers-reduced-motion`), and continuous 3-stage spine-hinged unfold trajectory (`p: 0->1`, rising on top at `p > 0.12`) with pixel-aligned real-DOM hand-off (`f >= 0.72`) to `<LatexPaperPreview />` and exact reverse close on `Esc` (two-step `Escape` folds folio before closing modal).
   - `ProjectManagerModal.tsx` & `GlassDossierDeck.tsx`: unified `previewId`, frozen dossier during `deckEditing`, per-`project.id` draft map (`draftsRef`) so mouse sweeping never wipes unsaved rename/note/tag edits, monotonic `previewReqIdRef` invalidating stale async `getPreview` calls, and strict expanded-state input isolation.
   - Remembers the last opened project, active file, open tabs, and main `.tex` entry across restarts (`getInitialWorkspace`), gracefully falling back to the demo workspace with a non-intrusive toast if the last folder was moved or deleted.
   - Safe metadata-only removal (`removeProject` never deletes files on disk), relocate with ID collision merge, reveal in Explorer, live disk file inspection, pinned-first sorting, compile status tracking (`success` / `warning` / `error` / `uncompiled`), and template creation (`academic`, `math-notes`, `chinese-xelatex`).
   - Accessible via the TitleBar project archive trigger next to `PrismLogo`, the sidebar `项目中心` button, or `Ctrl+Shift+P`.
7. **Lightweight Workspace Chrome & Restraint**:
   - Borderless file tabs with `layoutId` active indicator and fixed close-button width (zero hover layout shift); drift-free `GlassButton` across all toolbars.
   - No redundant editor pane status bar; diagnostics bar (``Ctrl+` ``) and file sidebar stay collapsed by default.
   - PDF preview includes **Dark Mode Smart Invert** (`.pdf-canvas-invert`).
8. **Windows Installer Packaging & Public GitHub Releases Auto-Updater**:
   - `npm run dist:win` packages a Windows x64 NSIS installer via `electron-builder.yml` using `build/icon.ico`, outputting `release/PrismTeX-Setup-${version}.exe`, `release/latest.yml`, and `release/PrismTeX-Setup-${version}.exe.blockmap`.
   - `electron/updater.ts` + `UpdateModal.tsx` check the public `ztmylv/PrismTeX` GitHub Releases with zero token required via `electron-updater` when packaged and fall back to the GitHub Releases API in dev/unpackaged mode (retaining optional local `githubToken` PAT support for private forks/mirrors).
   - `.github/workflows/release.yml` automatically builds and publishes Windows NSIS artifacts whenever a `v*.*.*` tag is pushed (or via `workflow_dispatch`).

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

# Core compile + SyncTeX round-trip + logParser verification
npm run verify:core

# Regenerate build/icon.png & build/icon.ico
npm run build:icon

# Package Windows x64 NSIS installer -> release/PrismTeX-Setup-${version}.exe
npm run dist:win
```

**PowerShell 5.1 note**: Do not chain commands with `&&` or `||`. Use `;` and check `$LASTEXITCODE`.

---

## 5. Known Pitfalls & Technical Constraints

- **Electron Packaging & Bundling**:
  - `electron/main.ts` and `electron/preload.ts` MUST be bundled as CommonJS `.cjs` with `external: ['electron', 'electron-updater']` (`scripts/build-electron.mjs`) so `electron-updater` stays resolved from `dependencies` inside the ASAR package.
  - Keep `base: './'` in `vite.config.ts` so built `file://` assets resolve cleanly.
  - Never commit `release/`, `dist/`, `dist-electron/`, `node_modules/`, or GitHub PAT secrets (`.gitignore` excludes build output and `.env*`).
- **PDF.js Legacy Build Requirement (Electron 36 / Chromium 136)**:
  - Always import `pdfjs-dist/legacy/build/pdf.mjs` and worker `pdfjs-dist/legacy/build/pdf.worker.min.mjs?url` (and list `pdfjs-dist/legacy/build/pdf.mjs` in `vite.config.ts` `optimizeDeps.include`).
  - The modern `pdfjs-dist` v5 bundle calls ES2025 APIs (`Uint8Array.prototype.toHex()`, `Uint8Array.fromBase64()`, `Map.prototype.getOrInsertComputed()`) unsupported in Chromium 136, causing `UnknownErrorException: a.toHex is not a function` and `0 / 0` PDF state.
- **Tailwind v4 / Lightning CSS `backdrop-filter` & Cascade Rules**:
  - Wrap custom glass surface classes (`.glass-content-pane`, `.liquid-glass*`) inside `@layer components { ... }` and **NEVER declare `position: relative`** in those CSS classes (unlayered `position: relative` overrides Tailwind's `@layer utilities` `fixed` class on portals).
  - **NEVER declare manual `-webkit-backdrop-filter` after `backdrop-filter`** in `src/styles/index.css` — Tailwind v4 / Lightning CSS strips standard `backdrop-filter` and drops `url(#lg-...)` in production builds. Apply `backdropFilter: \`url(#${filterId}) blur(...) saturate(...)\`` via React inline style in `LiquidGlass.tsx`.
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
  - Always pass `{ throwOnError: false, strict: false, trust: false }` so incomplete formulas while typing never throw or crash the editor view.
  - Inline/display math widgets unfold automatically when the cursor enters their range; widget `mousedown` stops propagation and `ignoreEvent` returns `true` for primary `mousedown` (non-`altKey`) to avoid CodeMirror mouse race conditions while preserving `Alt+Click` SyncTeX.

---

## 6. Conventions for Extending This Repo

- **Adding a new IPC channel**:
  1. Add method signature and types to `shared/types.ts` (`PrismTexApi`).
  2. Implement the `ipcMain.handle(...)` handler in `electron/main.ts`.
  3. Expose the method via `contextBridge.exposeInMainWorld('prismtex', ...)` in `electron/preload.ts`.
- **Adding a new editor or appearance setting**:
  1. Add the field and default value to `AppSettings` / `DEFAULT_SETTINGS` in `shared/types.ts` and ensure backward-compatible defaulting in `electron/fsManager.ts`.
  2. Wire a granular reactive CodeMirror `Compartment` in `src/components/editor/LatexEditor.tsx` (or CSS variable / `LiquidGlassProvider` prop in `src/App.tsx`).
  3. Add its control to `src/components/editor/DisplaySettingsDrawer.tsx`.
- **Verification before wrapping up**:
  - Run `npm run typecheck` and `npm run build` after code changes.
  - Run `npm run verify:core` whenever modifying `electron/compiler.ts`, `electron/synctex.ts`, or `electron/logParser.ts`.
  - Keep `AGENTS.md` and `README.md` updated whenever major modules, scripts, or architectural invariants change.
