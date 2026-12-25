# PrismTeX

> **[Live Showcase Website](https://ztmylv.github.io/PrismTeX/)** · **[Download Latest Release (Windows x64)](https://github.com/ztmylv/PrismTeX/releases/latest)**

PrismTeX is a standalone desktop LaTeX editor and real-time PDF previewer built with Electron, React, TypeScript, CodeMirror 6, and PDF.js. Its interface follows a calm, Apple macOS Tahoe and visionOS inspired **Liquid Glass** spatial hierarchy: floating chrome uses physically inspired rim refraction and directional Fresnel highlights, while code and PDF reading surfaces remain optically flat and razor-sharp.

---

## Core Features

### Real-Time Split Preview & Zero-CLI SyncTeX
- **Zero-Flash PDF Preview**: Powered by `pdfjs-dist` (legacy Chromium-compatible worker bundle) with continuous high-DPI canvas rendering, selectable text layer, zoom controls, and Dark Mode Smart Invert. Recompilations keep the previous PDF visible until the new document finishes rendering while preserving scroll position and zoom.
- **7-State Compile Lifecycle & Auto-Shrinking Status Island**: Tracks `uncompiled`, `compiling`, `loading-pdf`, `success`, `warning`, `compile-error`, and `pdf-load-error` with race-safe run IDs so stale compilation results never overwrite newer output. Settled states (`success`, `warning`, `uncompiled`) smoothly auto-collapse into a compact circular Liquid Glass orb (`30×30px`) with a centered status dot after 3.2s and expand back to the full pill on hover or focus without shifting neighboring controls; active/error states stay expanded.
- **Ignore Yellow Warnings (`ignoreWarnings` / `忽略黄色警告`)**: Toggleable in Display Settings -> Editor to suppress non-fatal compile warning alerts in the status island and inline editor squiggles while keeping errors prominent and retaining all raw logs/warnings in Diagnostics (``Ctrl+` ``).
- **Pure TypeScript Bidirectional SyncTeX (Two-Column & Whole-Block Ready)**: Parses `.synctex.gz` and `.synctex` directly in `electron/synctex.ts` + `electron/latexBlocks.ts` without requiring an external `synctex` binary, with lazy disk-cache reload when `syncCache` is cold.
  - **Two-Column Spatial Indexing**: Automatically detects single- vs two-column layouts and gutters, building a column-partitioned 24pt Y-band spatial index (`~0.01ms/query`) with strict column affinity and anisotropic fallback to eliminate cross-column mis-jumps while supporting full-width `figure*` / `table*` floats.
  - **Unified Whole-Block Figure, Table & Equation Selection**: Comment- and `verbatim`-aware LaTeX block parsing unifies `figure`, `figure*`, `table`, `table*`, `tabular*`, `longtable`, `tikzpicture`, `algorithm`, standalone `\includegraphics`, and standalone display formulas (`equation*`, `align*`, `gather*`, `multline*`, `eqnarray*`, `displaymath`, `subequations`, `\[...\]`, `$$...$$`), lifting nested captions/rules/images to their outermost container. Clicking anywhere inside a figure, table, or equation frames the entire object on the PDF (corner brackets + `Figure` / `Table` / `Equation` pill badge) and jumps to & highlights the entire multi-line code block in CodeMirror.
  - **Forward Sync (Code -> PDF)**: Trigger via toolbar button, `Ctrl+Shift+J`, or `Alt+Click` on any line (clicking inside a figure/table block frames the entire float on the PDF).
  - **Inverse Sync (PDF -> Code)**: Single-click any PDF element when **Sync Mode** is enabled, or `Ctrl+Click` when Sync Mode is off (allowing normal text selection and copying), using `<canvas>` bounding-rect and `viewBox`-accurate coordinate mapping.
  - **Optical Sync Feedback**: Animates a cross-pane luminous Bezier arc with traveling pulse and dual-ring endpoint ripples (`SyncBeamOverlay`), paired with single-line or multi-line block highlight animations (`.cm-synctex-flash` / `.cm-synctex-block-*`) and PDF bounding-box framing (`.synctex-highlight-rect` / `.synctex-highlight-block`).

### Liquid Glass Optical Refraction & 3-Layer Surface System
- **Layer 1 (Ambient Canvas)**: Customizable background supporting WebGL GLSL fluid aurora (`aurora`), static multi-stop ambient gradient (`gradient`), or clean solid fill (`solid`).
- **Layer 2 (Content Panes)**: Optically flat frosted surfaces (`.glass-content-pane`) for the editor, PDF viewport, sidebar, and diagnostics bar—ensuring zero distortion of source text or PDF pixels.
- **Layer 3 (Floating Chrome)**: Dynamic Status Island, Display Settings popover, Visual Formula Editor modal & pick-position HUD banner, Engine Setup modal, and Software Update modal render via React Portals (`document.body`) with adaptive light/dark backdrop scrims (`.modal-backdrop-scrim`), per-size quantized SVG `<filter>` convex bevel displacement maps (`LiquidGlassFilters`), subtle rim-only chromatic dispersion, Fresnel specular edge highlights, and live optical sliders (**Opacity**, **Blur**, and **Refraction**).

### Background & Appearance Customization
- **Three Background Modes**: Switch live between **Dynamic Aurora**, **Static Gradient** (zero GPU loop), and **Solid Color** (with color picker and validated `#RRGGBB` input).
- **8 Curated Presets**: Four dark palettes (`Obsidian`, `Graphite`, `Midnight`, `Ocean`) and four light palettes (`Arctic`, `Ivory`, `Sage`, `Lavender`) paired with 4 translucent editor color themes (`Obsidian Glass`, `Aurora Dusk`, `Glacier Light`, `Nordic Mist`).
- **Fine-Grained Ambient Controls**: Live controls for custom 3-stop aurora palette, animation speed, background brightness, and saturation, with automatic throttling in `Focus` and `Zen` modes.

### CodeMirror 6 Editing & Typora-Style KaTeX Preview
- **Typography & Display Modes**: Offline-bundled `JetBrains Mono` with toggleable programming ligatures, CJK fallback stack, customizable font size, line height, line width (`ch`), word wrap, line numbers, and code folding across `Standard`, `Focus` (paragraph and environment dimming), and `Zen` modes.
- **True Leading-Whitespace Indent Guides**: Viewport-scoped CodeMirror `ViewPlugin` (`indentGuidesExtension.ts`) draws hairline guides strictly inside real leading spaces and tabs—never on unindented prose or soft-wrapped lines.
- **5-Mode Seamless KaTeX Preview**: Switch between `source` (raw LaTeX), `hover`, `inline`, `display`, and `live` (inline + display + hover). Formulas render borderlessly inline with the document flow; clicking or moving the cursor into a formula immediately unfolds the raw LaTeX source, and leaving restores the rendered math.
- **WYSIWYG Floating Formula Studio (`mathlive`) & Click-to-Insert**: Open via the TitleBar `Σ` button, `Ctrl+Shift+M`, or **double-clicking any rendered formula** in the editor. Powered by offline-bundled `mathlive` 0.111.4 (`dist/mathlive-fonts/`, 20 `.woff2` fonts), it renders as a non-blocking, draggable, and resizable Liquid Glass window (no dark backdrop scrim; position & size persisted) with direct keyboard editing, balanced smart shortcuts (`<= >= != -> => <=> +- -+ ~~ ...`, `/` fractions, `^/_`, `\command` completion without hijacking plain words), live bidirectional LaTeX source sync, fuzzy Chinese/English/LaTeX symbol search with Favorites & Recents, one-click matrix row/column controls (`+行/-行/+列/-列`) & `1–6 × 1–6` builder, Undo/Redo/Wrap helpers, continuous-insert **Pin Window** mode, in-place replacement, and **Targeted Pick-Position Mode** (`FormulaPickBanner`).
- **LaTeX Tokenizer & Completion**: Structure-aware `StreamLanguage` highlighting covering commands, section headings, environment keywords/names, math delimiters/bodies, optional arguments, comments, citations, and cross-references, paired with environment/section folding and autocompletion.

### Multi-Engine Compilation & Lightweight Workspace
- **Multi-Engine Support**: Auto-detects `tectonic`, `xelatex`, `pdflatex`, `lualatex`, and `latexmk`, or accepts a custom executable path.
- **One-Click Managed Tectonic**: Downloads and verifies a self-contained Tectonic binary from GitHub Releases directly into `%APPDATA%\prismtex\bin\tectonic.exe`.
- **Clean Build Isolation**: Stores intermediate build artifacts (`.pdf`, `.synctex.gz`, `.log`, `.aux`) in `os.tmpdir()/prismtex-builds/<hash>` to keep project directories clean.
- **Workspace & Diagnostics**: Collapsible multi-file tree sidebar, borderless tab bar with stable hover width, 3 starter templates (`Academic Paper`, `Math & Physics Notes`, `Chinese XeLaTeX`), PDF export, and a collapsible diagnostics/log bar with click-to-jump `file:line` navigation.

### Glass Archive Project Management System
- **Interactive Side-View Physical File Drawer (`Ctrl+Shift+P`)**: Portal-mounted project center featuring an oblique parallel-rail frosted acrylic file drawer (`GlassFolderCarousel`) over a calm obsidian `#070a0d` / light `#edf2f6` studio backdrop (`GlassArchiveWebGL`), a two-tier glowing capsule header, a sculpted S-wave emerald 3-column dossier deck (`GlassDossierDeck`), and a switchable grid view with search, pin, tag filtering, and sorting.
  - **True Left-to-Right Occlusion & Single-Source `previewId`**: Every folder's right half tucks cleanly behind its right neighbor's crisp spine so all vertical index/title labels stay unobstructed; real projects determine rail count with smooth scrolling for 40+ projects.
  - **Spring Physics, Wheel Accumulation & Stationary Pointer Lock**: Static resting-spine hit-zones with `8px` hysteresis, normalized wheel/trackpad accumulation that locks stationary pointers (`>=7px` travel to unlock so clicking opens the wheel-selected project), 4-substep damped springs with asymmetric neighbor parting (`[0, 36, 15, 5]` right / `[0, 26, 12, 4]` left), and per-project draft preservation (`draftsRef`) that freezes the dossier during inline edits.
  - **Continuous 3-Stage Spine-Hinged Unfold (`LatexPaperPreview`)**: Left-clicking glides the same SVG folder entity along a continuous origin-to-center arc (`p > 0.12` rises in front of retracted flanks), hinges the emerald cover leftward, and hands off seamlessly (`f >= 0.72`, zero stretch) to real scrollable dual-mode preview via `projects.getPreview`—PDF Page 1 (`pdfjs-dist/legacy`) or instant offline LaTeX + KaTeX paper sheet, with exact reverse close on `Esc`.
- **Persistent Registry & Session Restore**: Tracks projects atomically in `%APPDATA%\prismtex\projects.json` via the `window.prismtex.projects` IPC namespace. Automatically remembers and restores your last opened project, open tabs, active file, and main `.tex` entry—falling back cleanly to the demo workspace with a toast notice if a folder is missing.
- **Safe, Non-Destructive Workflows**: Supports metadata-only project removal (never deletes disk files), folder relocation, Reveal in Explorer, inline rename/tags/notes, compile status history, folder import, and new project creation from built-in templates.

### Packaging & In-App Auto-Updates
- **Windows NSIS Installer**: Packaged via `electron-builder` (`electron-builder.yml`) with custom generated app/installer icons (`build/icon.ico`, `build/icon.png`), directory selection, Desktop/Start Menu shortcuts, and `release/PrismTeX-Setup-${version}.exe` output (plus `latest.yml` and `.blockmap` for differential updates).
- **Public GitHub Releases Auto-Updater**: Powered by `electron/updater.ts` (`electron-updater`) and `UpdateModal.tsx` against the public `ztmylv/PrismTeX` repository—checking and downloading updates directly with no token required, live download progress, release notes preview, automatic GitHub Releases API fallback in development/unpackaged builds, and optional locally stored GitHub Personal Access Token (PAT) support if pointing at a private mirror.
- **Automated CI Releases**: Pushing a semver tag (`v*.*.*`) triggers `.github/workflows/release.yml` on `windows-latest` to type-check, build, package, and publish the Windows NSIS installer directly to GitHub Releases.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Desktop Runtime | Electron 36 (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`) |
| UI & Styling | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, `motion` (`motion/react`), `lucide-react` |
| Code Editor | CodeMirror 6, `@fontsource/jetbrains-mono`, `@fontsource/inter`, KaTeX |
| PDF & TeX Core | `pdfjs-dist` v5 (legacy build/worker), pure TypeScript SyncTeX parser, multi-engine compiler |
| Build & Packaging | `esbuild` (Electron main/preload CJS bundles), Vite 6 (renderer), `electron-builder` (Windows NSIS x64), `electron-updater` |

---

## Architecture

```text
shared/
  types.ts                      # IPC contracts, EngineId, CompileUiPhase, BackgroundType, MathPreviewMode, AppSettings

electron/                       # Bundled to dist-electron/*.cjs via esbuild
  main.ts                       # Frameless BrowserWindow & IPC handler registration
  preload.ts                    # Typed window.prismtex contextBridge API
  compiler.ts                   # Engine detection, managed Tectonic installer, compile runner, SyncTeX cache + lazy disk reload
  synctex.ts                    # Pure TypeScript .synctex.gz / .synctex parser, two-column spatial index & unified block bounds
  latexBlocks.ts                # Comment/verbatim-aware LaTeX figure/table/graphic structural block parser (mtime+size cached)
  logParser.ts                  # Structured diagnostic parser for Tectonic & classic TeX engines
  fsManager.ts                  # Workspace management, dialogs, templates, PDF export, settings persistence
  projectManager.ts             # Glass Archive project registry (projects.json atomic persistence, session restore, getProjectPreview, safe remove/relocate)
  templates.ts                  # Built-in starter templates (academic, math-notes, chinese-xelatex)
  updater.ts                    # GitHub Releases auto-updater (electron-updater + API fallback & optional PAT)

src/
  styles/
    tokens.ts                   # 8 background presets (BACKGROUND_PRESETS) & spring/easing MOTION_TOKENS
    index.css                   # Fonts, KaTeX CSS, Tailwind v4, theme variables, @layer components glass system
    glassArchive.css            # Glass Archive #070a0d/pearl side-view file drawer, Harmony Green, folio & drawer pill styles
    formulaStudio.css           # Non-blocking floating MathLive WYSIWYG Formula Studio styles
  types/global.d.ts             # Ambient Window.prismtex declarations
  components/
    glass/
      LiquidGlassFilters.tsx    # Quantized SVG bevel displacement filter registry & LiquidGlassProvider
      LiquidGlass.tsx           # 3-layer glass surface wrapper (content / control / floating / pill / island)
      AuroraBackground.tsx      # Ambient canvas supporting WebGL aurora, static gradient, and solid fill
      GlassButton.tsx           # Drift-free tactile button with pointer sheen and press feedback
      PrismLogo.tsx             # Minimal geometric monochrome prism mark & wordmark
      BorderBeam.tsx            # Subtle optical edge shimmer during compilation
      SyncBeamOverlay.tsx       # Cross-pane Bezier arc & endpoint ripples for SyncTeX jumps
      DynamicStatusIsland.tsx   # Centered morphing status pill (auto-collapses to 30px circular orb, expands on hover/focus) covering all 7 compile/PDF phases
    editor/
      LatexEditor.tsx           # CodeMirror 6 wrapper with granular reactive Compartments, SyncTeX jump & pick-insert API
      formulaCatalog.ts         # Formula categories, fuzzy search, balanced MathLive shortcuts, matrix builder & cached KaTeX renderer
      FormulaEditorModal.tsx    # Portal-mounted non-blocking MathLive WYSIWYG Formula Studio & FormulaPickBanner pick-position HUD
      indentGuidesExtension.ts  # Viewport-only leading-whitespace indent guide ViewPlugin
      latexLanguage.ts          # Structure-aware LaTeX StreamLanguage tokenizer, folding & autocompletion
      katexExtension.ts         # Seamless 5-mode KaTeX inline/display/hover preview extension
      focusModeExtension.ts     # Non-active paragraph & environment dimming for Focus/Zen modes
      editorThemes.ts           # 4 translucent editor themes + SyncTeX highlight flash
      DisplaySettingsDrawer.tsx # Portal-mounted Appearance & Editor customization popover
    preview/
      PdfPreview.tsx            # Legacy pdfjs-dist v5 continuous high-DPI viewer, zoom, dark invert, Sync Mode
    projects/
      GlassArchiveWebGL.tsx     # Calm Rhine-Lab obsidian #070a0d / light #edf2f6 studio backdrop with restrained contact pool
      GlassFolderCarousel.tsx   # Oblique side-view physical file drawer (parallel rail, L->R occlusion, damped springs, spine-hinged unfold)
      LatexPaperPreview.tsx     # Dual-mode folio preview (legacy PDF.js Page 1 + instant offline LaTeX/KaTeX paper sheet)
      GlassDossierDeck.tsx      # 3-column dossier inspection deck with per-project draft preservation (draftsRef)
      ProjectManagerModal.tsx   # Portal-mounted Glass Archive project center overlay (Ctrl+Shift+P) with unified previewId
    workspace/
      TitleBar.tsx              # Frameless titlebar, borderless file tabs, centered island & layout controls
      WorkspaceSidebar.tsx      # Collapsible file tree & template switcher
      DiagnosticsBar.tsx        # Collapsible error/warning list & raw compile log viewer
      EngineSetupModal.tsx      # Portal-mounted engine selector, custom path & Tectonic installer
      UpdateModal.tsx           # Portal-mounted GitHub Releases update checker, downloader & optional PAT config
  App.tsx                       # Split-pane layout orchestrating editor, preview, sync beams & IPC

scripts/
  build-electron.mjs            # Bundles electron/main.ts & preload.ts to dist-electron/*.cjs
  generate-icon.mjs             # Generates build/icon.png & multi-size build/icon.ico
  dev.mjs                       # Builds Electron, launches Vite (127.0.0.1:5173), starts Electron
  verify-core.mjs               # End-to-end compile, SyncTeX round-trip & logParser verification

build/
  icon.png                      # Master application icon source
  icon.ico                      # Multi-resolution Windows app & NSIS installer icon

docs/
  index.html                    # Interactive Liquid Glass GitHub Pages showcase website (live SyncTeX demo & 8 presets)
  styles.css                    # Showcase Liquid Glass stylesheet matching desktop optical tokens
  app.js                        # Interactive workbench demo, 8-preset switcher, CN/EN i18n & live GitHub Releases binding

electron-builder.yml            # Windows NSIS x64 packaging & GitHub Releases publish config
.github/workflows/release.yml   # Tag-triggered (v*.*.*) GitHub Actions Windows release pipeline
```

---

## Getting Started

### Prerequisites
- **Node.js** 20+ and **npm**
- **Windows** (primary target; PowerShell 5.1+ or Windows Terminal)
- Optional: an existing TeX distribution (`TeX Live`, `MiKTeX`, or `Tectonic`). If none is installed, PrismTeX provides a one-click managed Tectonic installer inside the Engine Setup modal.

### Installation

```powershell
npm install
```

### Running & Building

```powershell
# Development mode (bundles Electron, starts Vite on 127.0.0.1:5173, launches Electron)
npm run dev

# Build production Electron CJS bundles and Vite renderer assets
npm run build

# Launch the built desktop application
npm run start

# Regenerate build/icon.png and build/icon.ico
npm run build:icon

# Package Windows x64 NSIS installer -> release/PrismTeX-Setup-${version}.exe
npm run dist:win
```

### Automated GitHub Releases

Push a semantic version tag matching `v*.*.*` (for example `v1.1.0`) to trigger `.github/workflows/release.yml`, which builds, packages, and publishes `PrismTeX-Setup-${version}.exe`, `latest.yml`, and its `.blockmap` to public GitHub Releases on `ztmylv/PrismTeX`. The in-app updater (`UpdateModal`) checks `ztmylv/PrismTeX` Releases automatically with no PAT required (with optional PAT support for private forks/mirrors).

### Verification Commands

```powershell
# Type-check renderer, shared, and Electron main/preload TypeScript projects
npm run typecheck

# Run end-to-end compilation, SyncTeX round-trip, and log parser verification
npm run verify:core
```

> On Windows PowerShell 5.1, separate commands with `;` and check `$LASTEXITCODE` rather than using `&&` or `||`.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+S` | Save current file and trigger immediate compilation |
| `Ctrl+Shift+P` | Open or close the Glass Archive Project Manager |
| `Ctrl+Shift+M` | Open the Visual Formula Editor (pre-fills & offers replacement if cursor is inside a formula) |
| `Ctrl+Enter` (in Formula Modal) | Commit formula directly at cursor or replace active formula |
| `Ctrl+Shift+J` | Forward SyncTeX jump from current cursor line to PDF |
| `Alt+Click` (in Editor) | Forward SyncTeX jump for the clicked source line |
| `Click` (in PDF, Sync Mode ON) | Inverse SyncTeX jump from PDF element to source line |
| `Ctrl+Click` (in PDF, Sync Mode OFF) | Inverse SyncTeX jump without leaving text selection mode |
| ``Ctrl+` `` | Toggle the bottom Diagnostics & Compile Log bar |
| `Escape` | Close open floating popovers/modals or cancel formula pick-position mode and restore focus |
