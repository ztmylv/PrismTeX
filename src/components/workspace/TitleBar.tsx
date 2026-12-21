import {
  Columns2,
  Cpu,
  Crosshair,
  Eye,
  Minus,
  Moon,
  PanelLeft,
  Play,
  SlidersHorizontal,
  Square,
  Sun,
  X,
  Zap,
  ArrowRightToLine,
  FileCode2,
} from 'lucide-react';
import type {
  AppSettings,
  ConcreteEngineId,
  InstallProgress,
  LayoutMode,
} from '../../../shared/types';
import { DynamicStatusIsland } from '../glass/DynamicStatusIsland';
import { MagneticButton } from '../glass/MagneticButton';

interface TitleBarProps {
  workspaceName: string;
  openTabs: string[];
  activeFile: string;
  dirtyFiles: Set<string>;
  sidebarOpen: boolean;
  isMaximized: boolean;
  layoutMode: LayoutMode;
  settings: AppSettings;
  hasEngine: boolean;
  engineId: ConcreteEngineId | null;
  isCompiling: boolean;
  compileMessage: string;
  lastDurationMs: number | null;
  errorCount: number;
  warningCount: number;
  installProgress: InstallProgress | null;
  onToggleSidebar: () => void;
  onSelectTab: (filePath: string) => void;
  onCloseTab: (filePath: string) => void;
  onLayoutChange: (mode: LayoutMode) => void;
  onToggleSyncMode: () => void;
  onForwardSync: () => void;
  onToggleAutoCompile: () => void;
  onCompileNow: () => void;
  onToggleDisplaySettings: () => void;
  onToggleTheme: () => void;
  onOpenEngineModal: () => void;
  onClickDiagnostics: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  onClose: () => void;
}

function baseName(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

export function TitleBar(props: TitleBarProps) {
  const { settings } = props;

  return (
    <header className="app-drag relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 px-3">
      {/* Left: Sidebar Toggle + Logo + Open Tabs */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <MagneticButton
          active={props.sidebarOpen}
          onClick={props.onToggleSidebar}
          className="h-8 w-8"
          title="展开/收起工作区侧边栏"
        >
          <PanelLeft className="h-4 w-4" />
        </MagneticButton>

        <div className="flex shrink-0 items-center gap-1.5 pr-1">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 via-cyan-400 to-violet-500 text-[11px] font-bold text-white shadow-[0_0_16px_rgba(56,189,248,0.45)]">
            P
          </div>
          <span className="text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
            Prism<span className="text-[var(--accent)]">TeX</span>
          </span>
        </div>

        {/* Floating Tab Pills */}
        <div className="app-no-drag flex min-w-0 items-center gap-1 overflow-x-auto">
          {props.openTabs.map((tab) => {
            const active = tab.toLowerCase() === props.activeFile.toLowerCase();
            const dirty = props.dirtyFiles.has(tab);
            return (
              <div
                key={tab}
                onClick={() => props.onSelectTab(tab)}
                className={`group flex h-7 max-w-[160px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition ${
                  active
                    ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)]'
                }`}
              >
                <span className="truncate">{baseName(tab)}</span>
                {dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />}
                {props.openTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onCloseTab(tab);
                    }}
                    className="hidden h-3.5 w-3.5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-white/15 hover:text-[var(--text-primary)] group-hover:flex"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Center: Dynamic Status Island */}
      <div className="flex shrink-0 items-center justify-center">
        <DynamicStatusIsland
          hasEngine={props.hasEngine}
          engineId={props.engineId}
          isCompiling={props.isCompiling}
          compileMessage={props.compileMessage}
          lastDurationMs={props.lastDurationMs}
          errorCount={props.errorCount}
          warningCount={props.warningCount}
          installProgress={props.installProgress}
          onClickErrors={props.onClickDiagnostics}
          onClickInstall={props.onOpenEngineModal}
        />
      </div>

      {/* Right: Sync / Compile / Display / Window Controls */}
      <div className="flex flex-1 items-center justify-end gap-1.5">
        {/* Sync Mode Toggle Pill */}
        <MagneticButton
          active={settings.syncMode}
          onClick={props.onToggleSyncMode}
          className="h-7 gap-1 px-2.5 text-[11px] font-medium"
          title="双向定位模式（点击 PDF 元素直达代码行）"
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">双向定位</span>
        </MagneticButton>

        <MagneticButton
          onClick={props.onForwardSync}
          className="h-7 w-7"
          title="正向定位：从当前代码行跳至 PDF (Ctrl+Shift+J / Alt+Click)"
        >
          <ArrowRightToLine className="h-3.5 w-3.5" />
        </MagneticButton>

        {/* Auto-Compile + Run */}
        <div className="app-no-drag liquid-glass-pill flex h-7 items-center overflow-hidden rounded-full p-0.5">
          <button
            type="button"
            onClick={props.onToggleAutoCompile}
            title={settings.autoCompile ? '实时自动编译已开启' : '实时自动编译已关闭'}
            className={`flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-medium transition ${
              settings.autoCompile
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Zap className="h-3 w-3" />
            <span className="hidden xl:inline">实时</span>
          </button>
          <button
            type="button"
            onClick={props.onCompileNow}
            title="立即保存并编译 (Ctrl+S)"
            className="flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--glass-bg-pill-hover)]"
          >
            <Play className="h-3 w-3 fill-current text-[var(--success)]" />
          </button>
        </div>

        {/* Layout Switcher */}
        <div className="app-no-drag liquid-glass-pill hidden h-7 items-center rounded-full p-0.5 lg:flex">
          {(
            [
              ['editor', FileCode2, '仅代码'],
              ['split', Columns2, '左右分栏'],
              ['preview', Eye, '仅预览'],
            ] as [LayoutMode, any, string][]
          ).map(([mode, Icon, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => props.onLayoutChange(mode)}
              title={label}
              className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition ${
                props.layoutMode === mode
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>

        <MagneticButton
          onClick={props.onToggleDisplaySettings}
          className="h-7 w-7"
          title="代码显示模式与主题设置"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </MagneticButton>

        <MagneticButton
          onClick={props.onToggleTheme}
          className="h-7 w-7"
          title={settings.theme === 'dark' ? '切换为浅色冰川玻璃' : '切换为深邃夜空玻璃'}
        >
          {settings.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </MagneticButton>

        <MagneticButton onClick={props.onOpenEngineModal} className="h-7 w-7" title="TeX 编译引擎管理">
          <Cpu className="h-3.5 w-3.5" />
        </MagneticButton>

        <div className="mx-0.5 h-4 w-px bg-[var(--divider)]" />

        {/* Frameless Window Controls */}
        <div className="app-no-drag flex items-center gap-0.5">
          <button
            type="button"
            onClick={props.onMinimize}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onMaximize}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={props.onClose}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-rose-500/80 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
