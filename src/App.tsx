import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minimize2 } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type BackgroundPresetId,
  type CompileUiPhase,
  type DiagnosticItem,
  type EngineId,
  type EngineStatus,
  type InstallProgress,
  type LayoutMode,
  type TemplateId,
  type UpdateState,
  type WorkspaceInfo,
} from '../shared/types';
import { BACKGROUND_PRESETS, MOTION_TOKENS } from './styles/tokens';
import { AuroraBackground } from './components/glass/AuroraBackground';
import { GlassButton } from './components/glass/GlassButton';
import { LiquidGlassProvider } from './components/glass/LiquidGlassFilters';
import { SyncBeamOverlay, type SyncBeamEvent } from './components/glass/SyncBeamOverlay';
import { LatexEditor, type LatexEditorHandle } from './components/editor/LatexEditor';
import { DisplaySettingsDrawer } from './components/editor/DisplaySettingsDrawer';
import {
  FormulaEditorModal,
  FormulaPickBanner,
  type ExistingFormulaMatch,
} from './components/editor/FormulaEditorModal';
import type { FormulaFormat } from './components/editor/formulaCatalog';
import { PdfPreview, type PdfPreviewHandle } from './components/preview/PdfPreview';
import { WorkspaceSidebar } from './components/workspace/WorkspaceSidebar';
import { DiagnosticsBar } from './components/workspace/DiagnosticsBar';
import { EngineSetupModal } from './components/workspace/EngineSetupModal';
import { UpdateModal } from './components/workspace/UpdateModal';
import { TitleBar } from './components/workspace/TitleBar';

export function App() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState('');
  const [fileContents, setFileContents] = useState<Record<string, string>>({});
  const [dirtyFiles, setDirtyFiles] = useState<Set<string>>(new Set());

  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [installProgress, setInstallProgress] = useState<InstallProgress | null>(null);

  const [isCompiling, setIsCompiling] = useState(false);
  const [compilePhase, setCompilePhase] = useState<CompileUiPhase>('uncompiled');
  const [compileMessage, setCompileMessage] = useState('');
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [pdfLoadError, setPdfLoadError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([]);
  const [compileLog, setCompileLog] = useState('');

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [displayDrawerOpen, setDisplayDrawerOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [engineModalOpen, setEngineModalOpen] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [formulaModalOpen, setFormulaModalOpen] = useState(false);
  const [formulaDraft, setFormulaDraft] = useState<{ latex: string; format: FormulaFormat }>({
    latex: '',
    format: 'display',
  });
  const [formulaCursorPos, setFormulaCursorPos] = useState<{ line: number; col: number }>({
    line: 1,
    col: 1,
  });
  const [existingFormula, setExistingFormula] = useState<ExistingFormulaMatch | null>(null);
  const [pickInsertMode, setPickInsertMode] = useState(false);
  const [pickHoverPos, setPickHoverPos] = useState<{ line: number; col: number } | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('split');
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [syncBeam, setSyncBeam] = useState<SyncBeamEvent | null>(null);

  const editorRef = useRef<LatexEditorHandle | null>(null);
  const previewRef = useRef<PdfPreviewHandle | null>(null);
  const displayBtnRef = useRef<HTMLButtonElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const autoCompileTimerRef = useRef<number | null>(null);
  const beamIdRef = useRef(0);
  const beamTimerRef = useRef<number | null>(null);
  const compileRunIdRef = useRef(0);
  const isCompilingRef = useRef(false);
  const lastCompileOutcomeRef = useRef<{ hasError: boolean; hasWarning: boolean }>({
    hasError: false,
    hasWarning: false,
  });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const fileContentsRef = useRef(fileContents);
  fileContentsRef.current = fileContents;
  const activeFileRef = useRef(activeFile);
  activeFileRef.current = activeFile;

  const isZen = settings.displayMode === 'zen';

  // Apply root theme attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Sync reactive glass & ambient CSS variables onto documentElement
  useEffect(() => {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--glass-opacity', String(settings.glassOpacity));
    rootStyle.setProperty('--glass-blur', `${settings.glassBlur}px`);
    rootStyle.setProperty('--glass-refraction', String(settings.glassRefraction));
    rootStyle.setProperty('--bg-brightness', String(settings.backgroundBrightness));
    rootStyle.setProperty('--bg-saturation', String(settings.backgroundSaturation));
  }, [
    settings.glassOpacity,
    settings.glassBlur,
    settings.glassRefraction,
    settings.backgroundBrightness,
    settings.backgroundSaturation,
  ]);

  const handleOpenFormulaEditor = useCallback(() => {
    if (formulaModalOpen) return;
    if (pickInsertMode) {
      setPickInsertMode(false);
      setPickHoverPos(null);
      setFormulaModalOpen(true);
      return;
    }
    const pos = editorRef.current?.getCursorPosition() ?? { offset: 0, line: 1, col: 1 };
    const found = editorRef.current?.getFormulaAtCursor() ?? null;
    setFormulaCursorPos({ line: pos.line, col: pos.col });
    setExistingFormula(found);
    if (found) {
      setFormulaDraft({ latex: found.latex, format: found.format });
    } else {
      setFormulaDraft({ latex: '', format: 'display' });
    }
    setFormulaModalOpen(true);
  }, [formulaModalOpen, pickInsertMode]);

  const handleInsertFormulaAtCursor = useCallback(
    (latex: string, format: FormulaFormat) => {
      setFormulaModalOpen(false);
      setExistingFormula(null);
      if (layoutMode === 'preview') {
        setLayoutMode('split');
        requestAnimationFrame(() => {
          editorRef.current?.insertFormula(latex, format);
        });
      } else {
        editorRef.current?.insertFormula(latex, format);
      }
    },
    [layoutMode]
  );

  const handleReplaceExistingFormula = useCallback(
    (latex: string, format: FormulaFormat, range: { from: number; to: number }) => {
      setFormulaModalOpen(false);
      setExistingFormula(null);
      editorRef.current?.insertFormula(latex, format, {
        replaceFrom: range.from,
        replaceTo: range.to,
      });
    },
    []
  );

  const handleStartPickFormulaPosition = useCallback(
    (latex: string, format: FormulaFormat) => {
      setFormulaDraft({ latex, format });
      setFormulaModalOpen(false);
      setPickHoverPos(null);
      if (layoutMode === 'preview') {
        setLayoutMode('split');
      }
      setPickInsertMode(true);
    },
    [layoutMode]
  );

  const handlePickFormulaInsert = useCallback(
    (pos: { offset: number; line: number; col: number }) => {
      editorRef.current?.insertFormula(formulaDraft.latex, formulaDraft.format, {
        offset: pos.offset,
      });
      setPickInsertMode(false);
      setPickHoverPos(null);
      setExistingFormula(null);
    },
    [formulaDraft.format, formulaDraft.latex]
  );

  // Keyboard shortcuts: Ctrl+` diagnostics, Ctrl+Shift+M formula editor, Escape cancels pick mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setDiagnosticsOpen((v) => !v);
      } else if (
        !e.defaultPrevented &&
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'm'
      ) {
        e.preventDefault();
        handleOpenFormulaEditor();
      } else if (e.key === 'Escape' && pickInsertMode) {
        e.preventDefault();
        setPickInsertMode(false);
        setPickHoverPos(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleOpenFormulaEditor, pickInsertMode]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      window.prismtex?.settings.save(next);
      return next;
    });
  }, []);

  const fireBeam = useCallback(
    (
      from: { x: number; y: number } | null,
      to: { x: number; y: number } | null,
      direction: 'pdf-to-code' | 'code-to-pdf'
    ) => {
      if (!from || !to) return;
      const id = ++beamIdRef.current;
      setSyncBeam({ id, from, to, direction });
      if (beamTimerRef.current) window.clearTimeout(beamTimerRef.current);
      beamTimerRef.current = window.setTimeout(() => {
        setSyncBeam((cur) => (cur?.id === id ? null : cur));
      }, 1150);
    },
    []
  );

  const resetCompileState = useCallback(() => {
    compileRunIdRef.current += 1;
    isCompilingRef.current = false;
    lastCompileOutcomeRef.current = { hasError: false, hasWarning: false };
    setIsCompiling(false);
    setCompilePhase('uncompiled');
    setCompileMessage('');
    setLastDurationMs(null);
    setPdfData(null);
    setPdfPath(null);
    setPdfLoadError(null);
    setDiagnostics([]);
    setCompileLog('');
  }, []);

  const runCompile = useCallback(
    async (wsOverride?: WorkspaceInfo, overrideEngine?: EngineId, overridePath?: string) => {
      const ws = wsOverride ?? workspaceRef.current;
      if (!ws || !ws.mainFile) return;

      const runId = ++compileRunIdRef.current;

      // Persist open file buffers before compiling
      const contents = fileContentsRef.current;
      for (const [fPath, text] of Object.entries(contents)) {
        try {
          await window.prismtex.fs.writeFile(fPath, text);
        } catch {
          // ignore
        }
      }
      if (runId !== compileRunIdRef.current) return;
      setDirtyFiles(new Set());

      isCompilingRef.current = true;
      setIsCompiling(true);
      setCompilePhase('compiling');
      setPdfLoadError(null);
      setCompileMessage('正在编译');

      try {
        const s = settingsRef.current;
        const res = await window.prismtex.latex.compile({
          projectRoot: ws.rootPath,
          mainFile: ws.mainFile,
          engine: overrideEngine ?? s.engine,
          customPath: overridePath ?? s.customEnginePath,
        });

        // Ignore stale or superseded compile responses
        if (runId !== compileRunIdRef.current || res.cancelled) return;

        isCompilingRef.current = false;
        setIsCompiling(false);
        setCompileMessage('');
        setLastDurationMs(res.durationMs);
        setCompileLog(res.log);
        if (res.pdfPath) setPdfPath(res.pdfPath);

        const nextDiagnostics: DiagnosticItem[] =
          !res.success && res.errorMessage && res.diagnostics.length === 0
            ? [
                {
                  id: 'compile-err',
                  severity: 'error',
                  file: ws.mainFile,
                  line: 1,
                  message: res.errorMessage,
                  raw: res.errorMessage,
                },
              ]
            : res.diagnostics;

        setDiagnostics(nextDiagnostics);

        const hasError = !res.success || nextDiagnostics.some((d) => d.severity === 'error');
        const hasWarning = nextDiagnostics.some((d) => d.severity === 'warning');
        lastCompileOutcomeRef.current = { hasError, hasWarning };

        if (res.success && res.pdfData && res.pdfData.length > 0) {
          setCompilePhase('loading-pdf');
          setPdfData(res.pdfData);
        } else if (!res.success) {
          setCompilePhase('compile-error');
        } else {
          setCompilePhase(
            hasWarning && !settingsRef.current.ignoreWarnings ? 'warning' : 'success'
          );
        }
      } catch (err: unknown) {
        if (runId !== compileRunIdRef.current) return;
        const msg = err instanceof Error ? err.message : String(err);
        isCompilingRef.current = false;
        setIsCompiling(false);
        setCompileMessage('');
        setCompileLog(msg);
        lastCompileOutcomeRef.current = { hasError: true, hasWarning: false };
        setCompilePhase('compile-error');
        setDiagnostics([
          {
            id: 'compile-exception',
            severity: 'error',
            file: ws.mainFile,
            line: 1,
            message: msg,
            raw: msg,
          },
        ]);
      }
    },
    []
  );

  const handlePdfLoadStateChange = useCallback(
    (state: 'idle' | 'loading' | 'loaded' | 'error', errorMsg?: string) => {
      if (state === 'loading') {
        setPdfLoadError(null);
        if (!isCompilingRef.current) {
          setCompilePhase('loading-pdf');
        }
        return;
      }

      if (state === 'loaded') {
        setPdfLoadError(null);
        if (!isCompilingRef.current) {
          const { hasError, hasWarning } = lastCompileOutcomeRef.current;
          setCompilePhase(
            hasError
              ? 'compile-error'
              : hasWarning && !settingsRef.current.ignoreWarnings
                ? 'warning'
                : 'success'
          );
        }
        return;
      }

      if (state === 'error') {
        const msg = errorMsg || 'PDF 解析失败';
        setPdfLoadError(msg);
        if (!isCompilingRef.current) {
          setCompilePhase('pdf-load-error');
        }
        return;
      }
    },
    []
  );

  // Boot: load settings, detect engines, open demo workspace, compile once
  useEffect(() => {
    if (!window.prismtex) return;

    const unsubMax = window.prismtex.window.onMaximizeChange(setIsMaximized);
    const unsubCompile = window.prismtex.latex.onCompileStatus((msg) => {
      if (msg.message && isCompilingRef.current) {
        setCompileMessage(msg.message);
      }
    });
    const unsubInstall = window.prismtex.engine.onInstallProgress((p) => {
      setInstallProgress(p);
      if (p.stage === 'done') {
        setTimeout(() => setInstallProgress(null), 2400);
      }
    });
    const unsubUpdater = window.prismtex.updater.onStateChange(setUpdateState);
    window.prismtex.updater.getState().then(setUpdateState).catch(() => {});

    (async () => {
      const [loadedSettings, maxState, demoWs] = await Promise.all([
        window.prismtex.settings.load(),
        window.prismtex.window.isMaximized(),
        window.prismtex.fs.getDemoWorkspace(),
      ]);
      setSettings(loadedSettings);
      settingsRef.current = loadedSettings;
      setIsMaximized(maxState);

      const eng = await window.prismtex.engine.detect(loadedSettings.customEnginePath);
      setEngineStatus(eng);

      const initialContent = await window.prismtex.fs.readFile(demoWs.mainFile);
      setWorkspace(demoWs);
      workspaceRef.current = demoWs;
      setOpenTabs([demoWs.mainFile]);
      setActiveFile(demoWs.mainFile);
      setFileContents({ [demoWs.mainFile]: initialContent });

      if (eng.activeEngine) {
        runCompile(demoWs, loadedSettings.engine, loadedSettings.customEnginePath);
      }
    })();

    return () => {
      unsubMax();
      unsubCompile();
      unsubInstall();
      unsubUpdater();
      if (autoCompileTimerRef.current) window.clearTimeout(autoCompileTimerRef.current);
      if (beamTimerRef.current) window.clearTimeout(beamTimerRef.current);
    };
  }, [runCompile]);

  const openWorkspaceFile = useCallback(async (filePath: string) => {
    const existing = fileContentsRef.current[filePath];
    if (existing === undefined) {
      try {
        const text = await window.prismtex.fs.readFile(filePath);
        setFileContents((prev) => ({ ...prev, [filePath]: text }));
      } catch {
        return;
      }
    }
    setOpenTabs((prev) =>
      prev.some((p) => p.toLowerCase() === filePath.toLowerCase()) ? prev : [...prev, filePath]
    );
    setActiveFile(filePath);
  }, []);

  const handleEditorChange = useCallback(
    (nextVal: string) => {
      const f = activeFileRef.current;
      if (!f) return;
      setFileContents((prev) => ({ ...prev, [f]: nextVal }));
      fileContentsRef.current = { ...fileContentsRef.current, [f]: nextVal };
      setDirtyFiles((prev) => {
        const copy = new Set(prev);
        copy.add(f);
        return copy;
      });

      if (settingsRef.current.autoCompile && engineStatus?.activeEngine) {
        if (autoCompileTimerRef.current) window.clearTimeout(autoCompileTimerRef.current);
        autoCompileTimerRef.current = window.setTimeout(() => {
          runCompile();
        }, settingsRef.current.autoCompileDelayMs);
      }
    },
    [engineStatus?.activeEngine, runCompile]
  );

  // Inverse sync: PDF -> Code
  const handleInverseSync = useCallback(
    async (page: number, xPt: number, yPt: number, clickCoords: { x: number; y: number }) => {
      const ws = workspaceRef.current;
      if (!ws) return;
      const res = await window.prismtex.synctex.inverse(ws.rootPath, page, xPt, yPt);
      if (!res) return;

      previewRef.current?.flashRect?.(res.rect);

      if (res.file.toLowerCase() !== activeFileRef.current.toLowerCase()) {
        await openWorkspaceFile(res.file);
        requestAnimationFrame(() => {
          setTimeout(() => {
            const target = editorRef.current?.jumpToLine(res.line, res.column) ?? null;
            fireBeam(clickCoords, target, 'pdf-to-code');
          }, 80);
        });
      } else {
        const target = editorRef.current?.jumpToLine(res.line, res.column) ?? null;
        fireBeam(clickCoords, target, 'pdf-to-code');
      }
    },
    [fireBeam, openWorkspaceFile]
  );

  // Forward sync: Code -> PDF
  const handleForwardSync = useCallback(
    async (lineArg?: number, fromCoordsArg?: { x: number; y: number } | null) => {
      const ws = workspaceRef.current;
      const f = activeFileRef.current;
      if (!ws || !f) return;

      const cursorInfo = editorRef.current?.getCursorLineAndCoords();
      const line = lineArg ?? cursorInfo?.line ?? 1;
      const fromCoords = fromCoordsArg ?? cursorInfo?.coords ?? null;

      if (layoutMode === 'editor') setLayoutMode('split');

      const res = await window.prismtex.synctex.forward(ws.rootPath, f, line);
      if (!res || res.rects.length === 0) return;

      const toCoords = previewRef.current?.scrollToRects(res.rects) ?? null;
      fireBeam(fromCoords, toCoords, 'code-to-pdf');
    },
    [fireBeam, layoutMode]
  );

  const handleJumpToDiagnostic = useCallback(
    async (d: DiagnosticItem) => {
      if (d.file && d.file.toLowerCase() !== activeFileRef.current.toLowerCase()) {
        await openWorkspaceFile(d.file);
        setTimeout(() => editorRef.current?.jumpToLine(d.line, 0), 80);
      } else {
        editorRef.current?.jumpToLine(d.line, 0);
      }
    },
    [openWorkspaceFile]
  );

  const handleOpenFolder = useCallback(async () => {
    const ws = await window.prismtex.fs.openFolder();
    if (!ws) return;
    resetCompileState();
    setWorkspace(ws);
    workspaceRef.current = ws;
    const text = await window.prismtex.fs.readFile(ws.mainFile);
    setFileContents({ [ws.mainFile]: text });
    setOpenTabs([ws.mainFile]);
    setActiveFile(ws.mainFile);
    setDirtyFiles(new Set());
    if (engineStatus?.activeEngine) runCompile(ws);
  }, [engineStatus?.activeEngine, resetCompileState, runCompile]);

  const handleOpenFile = useCallback(async () => {
    const res = await window.prismtex.fs.openFile();
    if (!res) return;
    resetCompileState();
    setWorkspace(res.workspace);
    workspaceRef.current = res.workspace;
    const text = await window.prismtex.fs.readFile(res.filePath);
    setFileContents({ [res.filePath]: text });
    setOpenTabs([res.filePath]);
    setActiveFile(res.filePath);
    setDirtyFiles(new Set());
    if (engineStatus?.activeEngine) runCompile(res.workspace);
  }, [engineStatus?.activeEngine, resetCompileState, runCompile]);

  const handleCreateFile = useCallback(
    async (name: string) => {
      const ws = workspaceRef.current;
      if (!ws) return;
      const created = await window.prismtex.fs.createFile(ws.rootPath, name, '');
      const files = await window.prismtex.fs.listTree(ws.rootPath);
      setWorkspace({ ...ws, files });
      await openWorkspaceFile(created);
    },
    [openWorkspaceFile]
  );

  const handleApplyTemplate = useCallback(
    async (id: TemplateId) => {
      const ws = await window.prismtex.fs.applyTemplate(id);
      const text = await window.prismtex.fs.readFile(ws.mainFile);
      resetCompileState();
      setWorkspace(ws);
      workspaceRef.current = ws;
      setFileContents({ [ws.mainFile]: text });
      setOpenTabs([ws.mainFile]);
      setActiveFile(ws.mainFile);
      setDirtyFiles(new Set());
      if (engineStatus?.activeEngine) runCompile(ws);
    },
    [engineStatus?.activeEngine, resetCompileState, runCompile]
  );

  const handleInstallTectonic = useCallback(async () => {
    setEngineModalOpen(true);
    const res = await window.prismtex.engine.installTectonic();
    const eng = await window.prismtex.engine.detect(settingsRef.current.customEnginePath);
    setEngineStatus(eng);
    if (res.success && workspaceRef.current) {
      runCompile(workspaceRef.current);
    }
  }, [runCompile]);

  const handleExportPdf = useCallback(async () => {
    if (!pdfPath) return;
    const name =
      workspace?.mainFile.split(/[\\/]/).pop()?.replace(/\.tex$/i, '.pdf') || 'document.pdf';
    await window.prismtex.fs.exportPdf(pdfPath, name);
  }, [pdfPath, workspace]);

  const handleToggleTheme = useCallback(() => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    const nextPresetId: BackgroundPresetId = nextTheme === 'dark' ? 'obsidian' : 'arctic';
    const nextPreset = BACKGROUND_PRESETS[nextPresetId];
    updateSettings({
      theme: nextTheme,
      editorTheme: nextTheme === 'dark' ? 'obsidian-glass' : 'glacier-light',
      backgroundPreset: nextPresetId,
      solidColor: nextPreset.solid,
      auroraColors: [...nextPreset.aurora],
    });
  }, [settings.theme, updateSettings]);

  // Split pane dragging
  const startSplitDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    const onMove = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const ratio = (ev.clientX - rect.left) / Math.max(rect.width, 1);
      setSplitRatio(Math.min(Math.max(ratio, 0.25), 0.75));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const rawWarningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const visibleWarningCount = settings.ignoreWarnings ? 0 : rawWarningCount;
  const effectiveCompilePhase: CompileUiPhase =
    compilePhase === 'warning' && visibleWarningCount === 0 && errorCount === 0
      ? 'success'
      : compilePhase === 'success' && visibleWarningCount > 0 && errorCount === 0
        ? 'warning'
        : compilePhase;

  return (
    <LiquidGlassProvider
      refraction={settings.glassRefraction}
      blur={settings.glassBlur}
      opacity={settings.glassOpacity}
    >
      <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-base)] text-[var(--text-primary)]">
        {/* Ambient / WebGL Aurora / Gradient / Solid Background */}
        <AuroraBackground
          theme={settings.theme}
          backgroundType={settings.backgroundType}
          preset={settings.backgroundPreset}
          solidColor={settings.solidColor}
          auroraColors={settings.auroraColors}
          auroraSpeed={settings.auroraSpeed}
          brightness={settings.backgroundBrightness}
          saturation={settings.backgroundSaturation}
          quietMode={settings.quietMode}
          focusDimmed={settings.displayMode === 'focus' || settings.displayMode === 'zen'}
        />

        {/* SyncTeX Cross-Pane Light Beam overlay */}
        <SyncBeamOverlay beam={syncBeam} />

        {/* Titlebar (smoothly hidden in Zen Mode) */}
        <AnimatePresence initial={false}>
          {!isZen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 48, opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={MOTION_TOKENS.layout}
              className="relative z-30 shrink-0"
            >
              <TitleBar
                workspaceName={workspace?.name || 'PrismTeX'}
                openTabs={openTabs}
                activeFile={activeFile}
                dirtyFiles={dirtyFiles}
                sidebarOpen={sidebarOpen}
                displaySettingsOpen={displayDrawerOpen}
                formulaModalOpen={formulaModalOpen || pickInsertMode}
                displayBtnRef={displayBtnRef}
                isMaximized={isMaximized}
                layoutMode={layoutMode}
                settings={settings}
                hasEngine={Boolean(engineStatus?.activeEngine)}
                engineId={engineStatus?.activeEngine ?? null}
                compilePhase={effectiveCompilePhase}
                isCompiling={isCompiling}
                compileMessage={compileMessage}
                lastDurationMs={lastDurationMs}
                errorCount={errorCount}
                warningCount={visibleWarningCount}
                installProgress={installProgress}
                updateState={updateState}
                onToggleSidebar={() => setSidebarOpen((v) => !v)}
                onSelectTab={setActiveFile}
                onCloseTab={(tab) => {
                  setOpenTabs((prev) => {
                    const next = prev.filter((t) => t !== tab);
                    if (activeFile === tab && next.length > 0) {
                      setActiveFile(next[next.length - 1]);
                    }
                    return next;
                  });
                }}
                onLayoutChange={setLayoutMode}
                onToggleSyncMode={() => updateSettings({ syncMode: !settings.syncMode })}
                onForwardSync={() => handleForwardSync()}
                onOpenFormulaEditor={handleOpenFormulaEditor}
                onToggleAutoCompile={() => updateSettings({ autoCompile: !settings.autoCompile })}
                onCompileNow={() => runCompile()}
                onToggleDisplaySettings={() => setDisplayDrawerOpen((v) => !v)}
                onToggleTheme={handleToggleTheme}
                onOpenEngineModal={() => setEngineModalOpen(true)}
                onOpenUpdateModal={() => setUpdateModalOpen(true)}
                onClickDiagnostics={() => setDiagnosticsOpen((v) => !v)}
                onMinimize={() => window.prismtex.window.minimize()}
                onMaximize={() => window.prismtex.window.maximize().then(setIsMaximized)}
                onClose={() => window.prismtex.window.close()}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Zen Mode Exit Pill */}
        {isZen && (
          <GlassButton
            variant="pill"
            size="sm"
            onClick={() => updateSettings({ displayMode: 'standard' })}
            className="fixed right-4 top-3 z-[70] opacity-70 hover:opacity-100"
          >
            <Minimize2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>退出极简</span>
          </GlassButton>
        )}

        {/* Main Content Shell */}
        <main className="relative z-10 flex min-h-0 flex-1 flex-col px-2.5 pb-2.5 pt-1">
          <div className="flex min-h-0 flex-1">
            <WorkspaceSidebar
              open={sidebarOpen && !isZen}
              workspace={workspace}
              activeFile={activeFile}
              onOpenFolder={handleOpenFolder}
              onOpenFile={handleOpenFile}
              onSelectFile={openWorkspaceFile}
              onSetMainFile={(p) => {
                if (!workspace) return;
                const nextWs = { ...workspace, mainFile: p };
                setWorkspace(nextWs);
                workspaceRef.current = nextWs;
                if (engineStatus?.activeEngine) runCompile(nextWs);
              }}
              onCreateFile={handleCreateFile}
              onApplyTemplate={handleApplyTemplate}
            />

            {/* Resizable Split Panes */}
            <div ref={splitContainerRef} className="flex min-w-0 flex-1">
              {/* Code Editor Pane (maximized space, Layer 2 content glass) */}
              {layoutMode !== 'preview' && (
                <div
                  className="glass-content-pane relative flex min-w-0 flex-col overflow-hidden rounded-[18px]"
                  style={{
                    width: layoutMode === 'editor' ? '100%' : `${splitRatio * 100}%`,
                    background: 'var(--glass-bg-editor)',
                  }}
                >
                  <div className="min-h-0 flex-1 overflow-hidden">
                    <LatexEditor
                      ref={editorRef}
                      value={fileContents[activeFile] ?? ''}
                      filePath={activeFile}
                      settings={settings}
                      diagnostics={diagnostics}
                      ignoreWarnings={settings.ignoreWarnings}
                      onChange={handleEditorChange}
                      onSave={() => runCompile()}
                      onForwardSync={handleForwardSync}
                      pickInsertMode={pickInsertMode}
                      onPickInsert={handlePickFormulaInsert}
                      onPickHover={setPickHoverPos}
                      onOpenFormulaEditor={handleOpenFormulaEditor}
                    />
                  </div>
                </div>
              )}

              {/* Split Handle */}
              {layoutMode === 'split' && (
                <div
                  onMouseDown={startSplitDrag}
                  onDoubleClick={() => setSplitRatio(0.5)}
                  title="拖拽调整分栏比例（双击重置）"
                  className="group relative flex w-2.5 shrink-0 cursor-col-resize items-center justify-center"
                >
                  <div className="h-12 w-[2.5px] rounded-full bg-[var(--glass-border-strong)] transition-all duration-200 group-hover:h-24 group-hover:bg-[var(--accent)]" />
                </div>
              )}

              {/* PDF Preview Pane */}
              {layoutMode !== 'editor' && (
                <div
                  className="min-w-0 flex-1"
                  style={{
                    width: layoutMode === 'preview' ? '100%' : `${(1 - splitRatio) * 100}%`,
                  }}
                >
                  <PdfPreview
                    ref={previewRef}
                    pdfData={pdfData}
                    compilePhase={effectiveCompilePhase}
                    pdfLoadError={pdfLoadError}
                    onPdfLoadStateChange={handlePdfLoadStateChange}
                    isCompiling={isCompiling}
                    hasEngine={Boolean(engineStatus?.activeEngine)}
                    syncMode={settings.syncMode}
                    darkInvert={settings.pdfDarkInvert}
                    onToggleDarkInvert={() =>
                      updateSettings({ pdfDarkInvert: !settings.pdfDarkInvert })
                    }
                    onInverseSync={handleInverseSync}
                    onExportPdf={handleExportPdf}
                    onInstallEngine={handleInstallTectonic}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Collapsible Bottom Diagnostics Drawer */}
          <DiagnosticsBar
            open={diagnosticsOpen && !isZen}
            diagnostics={diagnostics}
            log={compileLog}
            onJumpToDiagnostic={handleJumpToDiagnostic}
            onClose={() => setDiagnosticsOpen(false)}
          />
        </main>

        {/* Portal Floating Display Settings Popover */}
        <DisplaySettingsDrawer
          open={displayDrawerOpen}
          anchorRef={displayBtnRef}
          settings={settings}
          onUpdate={updateSettings}
          onClose={() => setDisplayDrawerOpen(false)}
        />

        {/* Portal Engine Setup Modal */}
        <EngineSetupModal
          open={engineModalOpen}
          status={engineStatus}
          configuredEngine={settings.engine}
          customPath={settings.customEnginePath}
          installProgress={installProgress}
          onRefresh={async () =>
            setEngineStatus(await window.prismtex.engine.detect(settings.customEnginePath))
          }
          onSelectEngine={async (eng) => {
            updateSettings({ engine: eng });
            const nextStatus = await window.prismtex.engine.detect(settings.customEnginePath);
            setEngineStatus({ ...nextStatus, configuredEngine: eng });
          }}
          onPickCustomPath={async () => {
            const picked = await window.prismtex.fs.pickExecutable();
            if (!picked) return;
            updateSettings({ customEnginePath: picked });
            setEngineStatus(await window.prismtex.engine.detect(picked));
          }}
          onClearCustomPath={async () => {
            updateSettings({ customEnginePath: '' });
            setEngineStatus(await window.prismtex.engine.detect(''));
          }}
          onInstallTectonic={handleInstallTectonic}
          onClose={() => setEngineModalOpen(false)}
        />

        {/* Portal Visual Formula Editor Modal & Targeted Position Pick Banner */}
        <FormulaEditorModal
          open={formulaModalOpen}
          initialLatex={formulaDraft.latex}
          initialFormat={formulaDraft.format}
          cursorPos={formulaCursorPos}
          existingFormula={existingFormula}
          onInsertAtCursor={handleInsertFormulaAtCursor}
          onReplaceExisting={handleReplaceExistingFormula}
          onStartPickPosition={handleStartPickFormulaPosition}
          onClose={() => setFormulaModalOpen(false)}
        />

        <FormulaPickBanner
          visible={pickInsertMode}
          latex={formulaDraft.latex}
          format={formulaDraft.format}
          hoverPos={pickHoverPos}
          onBackToEdit={() => {
            setPickInsertMode(false);
            setPickHoverPos(null);
            setFormulaModalOpen(true);
          }}
          onCancel={() => {
            setPickInsertMode(false);
            setPickHoverPos(null);
          }}
        />

        {/* Portal Software Update Modal */}
        <UpdateModal
          open={updateModalOpen}
          state={updateState}
          savedToken={settings.githubToken || ''}
          onCheckForUpdates={() => {
            window.prismtex?.updater.checkForUpdates();
          }}
          onDownloadUpdate={() => {
            window.prismtex?.updater.downloadUpdate();
          }}
          onInstallUpdate={() => {
            window.prismtex?.updater.installUpdate();
          }}
          onOpenReleasePage={() => {
            window.prismtex?.updater.openReleasePage();
          }}
          onSaveGithubToken={async (token, recheck) => {
            await window.prismtex?.updater.setGithubToken(token);
            setSettings((prev) => ({ ...prev, githubToken: token }));
            if (recheck) {
              await window.prismtex?.updater.checkForUpdates();
            }
          }}
          onClose={() => setUpdateModalOpen(false)}
        />
      </div>
    </LiquidGlassProvider>
  );
}

export default App;
