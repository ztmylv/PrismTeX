# PrismTeX

PrismTeX is a standalone desktop LaTeX editor and real-time PDF previewer built with Electron, React, TypeScript, CodeMirror 6, and PDF.js. Its interface follows a calm, Apple macOS Tahoe and visionOS inspired **Liquid Glass** spatial hierarchy: floating chrome uses physically inspired rim refraction and directional Fresnel highlights, while code and PDF reading surfaces remain optically flat and razor-sharp.

---

## Core Features

### Real-Time Split Preview & Zero-CLI SyncTeX
- **Zero-Flash PDF Preview**: Powered by `pdfjs-dist` (legacy Chromium-compatible worker bundle) with continuous high-DPI canvas rendering, selectable text layer, zoom controls, and Dark Mode Smart Invert. Recompilations keep the previous PDF visible until the new document finishes rendering while preserving scroll position and zoom.
- **7-State Compile Lifecycle**: Tracks `uncompiled`, `compiling`, `loading-pdf`, `success`, `warning`, `compile-error`, and `pdf-load-error` with race-safe run IDs so stale compilation results never overwrite newer output.
- **Pure TypeScript Bidirectional SyncTeX**: Parses `.synctex.gz` and `.synctex` directly in `electron/synctex.ts` without requiring an external `synctex` binary.
  - **Forward Sync (Code -> PDF)**: Trigger via toolbar button, `Ctrl+Shift+J`, or `Alt+Click` on any line.
  - **Inverse Sync (PDF -> Code)**: Single-click any PDF element when **Sync Mode** is enabled, or `Ctrl+Click` when Sync Mode is off (allowing normal text selection and copying).
  - **Optical Sync Feedback**: Animates a subtle cross-pane Bezier arc (`SyncBeamOverlay`) and highlights the destination source line or PDF bounding box.

### Liquid Glass Optical Refraction & 3-Layer Surface System
- **Layer 1 (Ambient Canvas)**: Customizable background supporting WebGL GLSL fluid aurora (`aurora`), static multi-stop ambient gradient (`gradient`), or clean solid fill (`solid`).
- **Layer 2 (Content Panes)**: Optically flat frosted surfaces (`.glass-content-pane`) for the editor, PDF viewport, sidebar, and diagnostics bar—ensuring zero distortion of source text or PDF pixels.
- **Layer 3 (Floating Chrome)**: Dynamic Status Island, Display Settings popover, and Engine Setup modal render via React Portals (`document.body`) with per-size quantized SVG `<filter>` convex bevel displacement maps (`LiquidGlassFilters`), subtle rim-only chromatic dispersion, Fresnel specular edge highlights, and live optical sliders (**Opacity**, **Blur**, and **Refraction**).

### Background & Appearance Customization
- **Three Background Modes**: Switch live between **Dynamic Aurora**, **Static Gradient** (zero GPU loop), and **Solid Color** (with color picker and validated `#RRGGBB` input).
- **8 Curated Presets**: Four dark palettes (`Obsidian`, `Graphite`, `Midnight`, `Ocean`) and four light palettes (`Arctic`, `Ivory`, `Sage`, `Lavender`) paired with 4 translucent editor color themes (`Obsidian Glass`, `Aurora Dusk`, `Glacier Light`, `Nordic Mist`).
- **Fine-Grained Ambient Controls**: Live controls for custom 3-stop aurora palette, animation speed, background brightness, and saturation, with automatic throttling in `Focus` and `Zen` modes.

### CodeMirror 6 Editing & Typora-Style KaTeX Preview
- **Typography & Display Modes**: Offline-bundled `JetBrains Mono` with toggleable programming ligatures, CJK fallback stack, customizable font size, line height, line width (`ch`), word wrap, line numbers, and code folding across `Standard`, `Focus` (paragraph and environment dimming), and `Zen` modes.
- **True Leading-Whitespace Indent Guides**: Viewport-scoped CodeMirror `ViewPlugin` (`indentGuidesExtension.ts`) draws hairline guides strictly inside real leading spaces and tabs—never on unindented prose or soft-wrapped lines.
- **5-Mode Seamless KaTeX Preview**: Switch between `source` (raw LaTeX), `hover`, `inline`, `display`, and `live` (inline + display + hover). Formulas render borderlessly inline with the document flow; clicking or moving the cursor into a formula immediately unfolds the raw LaTeX source, and leaving restores the rendered math.
- **LaTeX Tokenizer & Completion**: Structure-aware `StreamLanguage` highlighting covering commands, section headings, environment keywords/names, math delimiters/bodies, optional arguments, comments, citations, and cross-references, paired with environment/section folding and autocompletion.

### Multi-Engine Compilation & Lightweight Workspace
- **Multi-Engine Support**: Auto-detects `tectonic`, `xelatex`, `pdflatex`, `lualatex`, and `latexmk`, or accepts a custom executable path.
- **One-Click Managed Tectonic**: Downloads and verifies a self-contained Tectonic binary from GitHub Releases directly into `%APPDATA%\prismtex\bin\tectonic.exe`.
- **Clean Build Isolation**: Stores intermediate build artifacts (`.pdf`, `.synctex.gz`, `.log`, `.aux`) in `os.tmpdir()/prismtex-builds/<hash>` to keep project directories clean.
- **Workspace & Diagnostics**: Collapsible multi-file tree sidebar, borderless tab bar with stable hover width, 3 starter templates (`Academic Paper`, `Math & Physics Notes`, `Chinese XeLaTeX`), PDF export, and a collapsible diagnostics/log bar with click-to-jump `file:line` navigation.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Desktop Runtime | Electron 36 (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`) |
| UI & Styling | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, `motion` (`motion/react`), `lucide-react` |
| Code Editor | CodeMirror 6, `@fontsource/jetbrains-mono`, `@fontsource/inter`, KaTeX |
| PDF & TeX Core | `pdfjs-dist` v5 (legacy build/worker), pure TypeScript SyncTeX parser, multi-engine compiler |
| Build & Bundling | `esbuild` (Electron main/preload CJS bundles), Vite 6 (renderer) |

---

## Architecture

```text
shared/
  types.ts                      # IPC contracts, EngineId, CompileUiPhase, BackgroundType, MathPreviewMode, AppSettings

electron/                       # Bundled to dist-electron/*.cjs via esbuild
  main.ts                       # Frameless BrowserWindow & IPC handler registration
  preload.ts                    # Typed window.prismtex contextBridge API
  compiler.ts                   # Engine detection, managed Tectonic installer, compile runner, SyncTeX cache
  synctex.ts                    # Pure TypeScript .synctex.gz / .synctex parser (forward & inverse sync)
  logParser.ts                  # Structured diagnostic parser for Tectonic & classic TeX engines
  fsManager.ts                  # Workspace management, dialogs, templates, PDF export, settings persistence
  templates.ts                  # Built-in starter templates (academic, math-notes, chinese-xelatex)

src/
  styles/
    tokens.ts                   # 8 background presets (BACKGROUND_PRESETS) & spring/easing MOTION_TOKENS
    index.css                   # Fonts, KaTeX CSS, Tailwind v4, theme variables, @layer components glass system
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
      DynamicStatusIsland.tsx   # Centered morphing status pill covering all 7 compile/PDF phases
    editor/
      LatexEditor.tsx           # CodeMirror 6 wrapper with granular reactive Compartments & SyncTeX jump API
      indentGuidesExtension.ts  # Viewport-only leading-whitespace indent guide ViewPlugin
      latexLanguage.ts          # Structure-aware LaTeX StreamLanguage tokenizer, folding & autocompletion
      katexExtension.ts         # Seamless 5-mode KaTeX inline/display/hover preview extension
      focusModeExtension.ts     # Non-active paragraph & environment dimming for Focus/Zen modes
      editorThemes.ts           # 4 translucent editor themes + SyncTeX highlight flash
      DisplaySettingsDrawer.tsx # Portal-mounted Appearance & Editor customization popover
    preview/
      PdfPreview.tsx            # Legacy pdfjs-dist v5 continuous high-DPI viewer, zoom, dark invert, Sync Mode
    workspace/
      TitleBar.tsx              # Frameless titlebar, borderless file tabs, centered island & layout controls
      WorkspaceSidebar.tsx      # Collapsible file tree & template switcher
      DiagnosticsBar.tsx        # Collapsible error/warning list & raw compile log viewer
      EngineSetupModal.tsx      # Portal-mounted engine selector, custom path & Tectonic installer
  App.tsx                       # Split-pane layout orchestrating editor, preview, sync beams & IPC

scripts/
  build-electron.mjs            # Bundles electron/main.ts & preload.ts to dist-electron/*.cjs
  dev.mjs                       # Builds Electron, launches Vite (127.0.0.1:5173), starts Electron
  verify-core.mjs               # End-to-end compile, SyncTeX round-trip & logParser verification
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
```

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
| `Ctrl+Shift+J` | Forward SyncTeX jump from current cursor line to PDF |
| `Alt+Click` (in Editor) | Forward SyncTeX jump for the clicked source line |
| `Click` (in PDF, Sync Mode ON) | Inverse SyncTeX jump from PDF element to source line |
| `Ctrl+Click` (in PDF, Sync Mode OFF) | Inverse SyncTeX jump without leaving text selection mode |
| ``Ctrl+` `` | Toggle the bottom Diagnostics & Compile Log bar |
| `Escape` | Close open floating popovers or modals and restore focus |
