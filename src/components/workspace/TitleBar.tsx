import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownToLine,
  ArrowRightToLine,
  Columns2,
  Cpu,
  Crosshair,
  Eye,
  FileCode2,
  Layers,
  Minus,
  Moon,
  PanelLeft,
  Play,
  Sigma,
  SlidersHorizontal,
  Square,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppSettings,
  CompileUiPhase,
  ConcreteEngineId,
  InstallProgress,
  LayoutMode,
  UpdateState,
} from '../../../shared/types';
import { MOTION_TOKENS } from '../../styles/tokens';
import { DynamicStatusIsland } from '../glass/DynamicStatusIsland';
import { GlassButton } from '../glass/GlassButton';
import { PrismLogo } from '../glass/PrismLogo';

export interface TitleBarProps {
  workspaceName: string;
  openTabs: string[];
  activeFile: string;
  dirtyFiles: Set<string>;
  sidebarOpen: boolean;
  projectManagerOpen?: boolean;
  projectCount?: number;
  displaySettingsOpen: boolean;
  formulaModalOpen?: boolean;
  displayBtnRef: React.RefObject<HTMLButtonElement | null>;
  isMaximized: boolean;
  layoutMode: LayoutMode;
  settings: AppSettings;
  hasEngine: boolean;
  engineId: ConcreteEngineId | null;
  compilePhase: CompileUiPhase;
  isCompiling: boolean;
  compileMessage: string;
  lastDurationMs: number | null;
  errorCount: number;
  warningCount: number;
  installProgress: InstallProgress | null;
  updateState?: UpdateState | null;
  onToggleSidebar: () => void;
  onOpenProjectManager: () => void;
  onSelectTab: (filePath: string) => void;
  onCloseTab: (filePath: string) => void;
  onLayoutChange: (mode: LayoutMode) => void;
  onToggleSyncMode: () => void;
  onForwardSync: () => void;
  onOpenFormulaEditor: () => void;
  onToggleAutoCompile: () => void;
  onCompileNow: () => void;
  onToggleDisplaySettings: () => void;
  onToggleTheme: () => void;
  onOpenEngineModal: () => void;
  onOpenUpdateModal: () => void;
  onClickDiagnostics: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  onClose: () => void;
}

function baseName(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

const LAYOUT_ITEMS: { mode: LayoutMode; icon: React.ComponentType<{ className?: string }>; label: string }[] = [
  { mode: 'editor', icon: FileCode2, label: '仅代码' },
  { mode: 'split', icon: Columns2, label: '分栏' },
  { mode: 'preview', icon: Eye, label: '仅预览' },
];

export function TitleBar(props: TitleBarProps) {
  const { settings } = props;

  return (
    <header className="app-drag relative z-30 grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3">
      {/* Left: Sidebar Toggle + Brand + Borderless File Tabs */}
      <div className="flex min-w-0 items-center gap-2">
        <GlassButton
          active={props.sidebarOpen}
          size="icon"
          onClick={props.onToggleSidebar}
          title={props.sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          aria-label="切换工作区侧边栏"
          className="h-8 w-8 shrink-0"
        >
          <PanelLeft className="h-4 w-4" />
        </GlassButton>

        <PrismLogo className="pr-1" />

        <GlassButton
          active={props.projectManagerOpen}
          size="sm"
          onClick={props.onOpenProjectManager}
          title={`项目管理中心 (Ctrl+Shift+P)${props.projectCount ? ` · ${props.projectCount} 个项目` : ''}`}
          aria-label="打开项目管理中心"
          aria-expanded={props.projectManagerOpen}
          className="h-7 max-w-[168px] shrink-0 gap-1.5 px-2"
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]"
          />
          <span className="hidden truncate text-[11.5px] font-medium lg:inline">
            {props.workspaceName}
          </span>
        </GlassButton>

        <div className="h-3.5 w-px shrink-0 bg-[var(--divider)]" />

        {/* Borderless File Tabs */}
        <div
          role="tablist"
          aria-label="打开的文件"
          className="app-no-drag flex min-w-0 items-center gap-0.5 overflow-x-auto py-1"
        >
          {props.openTabs.map((tab) => {
            const active = tab.toLowerCase() === props.activeFile.toLowerCase();
            const dirty = props.dirtyFiles.has(tab);
            const canClose = props.openTabs.length > 1;

            return (
              <div
                key={tab}
                role="tab"
                aria-selected={active}
                onClick={() => props.onSelectTab(tab)}
                title={tab}
                className={`group relative flex h-7 max-w-[172px] shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium transition-colors duration-150 ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span className="truncate">{baseName(tab)}</span>

                {dirty && (
                  <span
                    aria-label="未保存"
                    className="h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--accent)]"
                  />
                )}

                {/* Fixed-width close slot so hovering never shifts tab width */}
                {canClose && (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        props.onCloseTab(tab);
                      }}
                      aria-label={`关闭 ${baseName(tab)}`}
                      className={`flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition-opacity duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)] ${
                        active ? 'opacity-55 group-hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                )}

                {active && (
                  <motion.span
                    layoutId="active-file-tab"
                    transition={MOTION_TOKENS.tabSwitch}
                    className="pointer-events-none absolute bottom-0 left-2 right-2 h-[1.5px] rounded-full bg-[var(--accent)]"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Center: Mathematically Centered Dynamic Status Island */}
      <div className="flex shrink-0 items-center justify-center px-1">
        <DynamicStatusIsland
          phase={props.compilePhase}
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

      {/* Right: Sync / Compile / Layout / Appearance / Window Controls */}
      <div className="flex min-w-0 items-center justify-end gap-1.5">
        {/* Single Sync Mode Toggle + Forward Sync */}
        <GlassButton
          active={settings.syncMode}
          size="sm"
          onClick={props.onToggleSyncMode}
          title={settings.syncMode ? '点击定位已开启（单击 PDF 跳转代码）' : '点击定位已关闭（按住 Ctrl 单击 PDF 跳转代码）'}
          className="shrink-0"
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">点击定位</span>
        </GlassButton>

        <GlassButton
          size="icon"
          onClick={props.onForwardSync}
          title="正向定位：从当前代码行跳至 PDF (Ctrl+Shift+J / Alt+Click)"
          aria-label="正向定位到 PDF"
          className="shrink-0"
        >
          <ArrowRightToLine className="h-3.5 w-3.5" />
        </GlassButton>

        {/* Visual Formula Editor Trigger */}
        <GlassButton
          active={props.formulaModalOpen}
          size="icon"
          onClick={props.onOpenFormulaEditor}
          title="插入公式 (Ctrl+Shift+M)"
          aria-label="插入公式"
          className="shrink-0"
        >
          <Sigma className="h-3.5 w-3.5" />
        </GlassButton>

        {/* Compact Compile Group */}
        <div className="app-no-drag liquid-glass-control flex h-7 shrink-0 items-center rounded-full p-0.5">
          <button
            type="button"
            onClick={props.onToggleAutoCompile}
            title={settings.autoCompile ? '自动编译已开启' : '自动编译已关闭'}
            className={`flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors duration-150 ${
              settings.autoCompile
                ? 'bg-[var(--glass-bg-active)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Zap className="h-3 w-3" />
            <span className="hidden xl:inline">自动编译</span>
          </button>
          <button
            type="button"
            onClick={props.onCompileNow}
            title="立即保存并编译 (Ctrl+S)"
            aria-label="立即编译"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
          >
            <Play className="h-3 w-3 fill-current text-[var(--success)]" />
          </button>
        </div>

        {/* Segmented Layout Switcher */}
        <div className="app-no-drag liquid-glass-control hidden h-7 shrink-0 items-center rounded-full p-0.5 lg:flex">
          {LAYOUT_ITEMS.map(({ mode, icon: Icon, label }) => {
            const active = props.layoutMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => props.onLayoutChange(mode)}
                title={label}
                aria-label={label}
                className={`relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="layout-mode-pill"
                    transition={MOTION_TOKENS.segmented}
                    className="absolute inset-0 rounded-full border border-[var(--glass-border-strong)] bg-[var(--glass-bg-active)] shadow-[inset_0_1px_0_var(--glass-rim-top)]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
              </button>
            );
          })}
        </div>

        {/* Display Settings Trigger */}
        <GlassButton
          ref={props.displayBtnRef}
          active={props.displaySettingsOpen}
          size="icon"
          onClick={props.onToggleDisplaySettings}
          title="显示设置"
          aria-label="显示设置"
          aria-expanded={props.displaySettingsOpen}
          className="shrink-0"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </GlassButton>

        {/* Theme Toggle */}
        <GlassButton
          size="icon"
          onClick={props.onToggleTheme}
          title={settings.theme === 'dark' ? '切换为浅色' : '切换为深色'}
          aria-label={settings.theme === 'dark' ? '切换为浅色' : '切换为深色'}
          className="shrink-0"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={settings.theme}
              initial={{ opacity: 0, rotate: -20, scale: 0.85 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 20, scale: 0.85 }}
              transition={{ duration: 0.14 }}
              className="flex items-center justify-center"
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </motion.span>
          </AnimatePresence>
        </GlassButton>

        {/* Engine Setup */}
        <GlassButton
          size="icon"
          onClick={props.onOpenEngineModal}
          title="编译引擎"
          aria-label="编译引擎"
          className="shrink-0"
        >
          <Cpu className="h-3.5 w-3.5" />
        </GlassButton>

        {/* Check for Updates */}
        <GlassButton
          size="icon"
          onClick={props.onOpenUpdateModal}
          title={
            props.updateState?.status === 'downloaded'
              ? `新版本 v${props.updateState.latestVersion || ''} 已就绪，点击重启安装`
              : props.updateState?.status === 'available'
                ? `发现新版本 v${props.updateState.latestVersion || ''}`
                : '检查更新'
          }
          aria-label="检查更新"
          className="relative shrink-0"
        >
          <ArrowDownToLine className="h-3.5 w-3.5" />
          {(props.updateState?.status === 'available' ||
            props.updateState?.status === 'downloaded') && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute right-1 top-1 h-[6px] w-[6px] rounded-full ${
                props.updateState.status === 'downloaded'
                  ? 'bg-[var(--success)]'
                  : 'bg-[var(--accent)]'
              }`}
            />
          )}
        </GlassButton>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-[var(--divider)]" />

        {/* Frameless Window Controls */}
        <div className="app-no-drag flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={props.onMinimize}
            title="最小化"
            aria-label="最小化"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onMaximize}
            title={props.isMaximized ? '还原' : '最大化'}
            aria-label={props.isMaximized ? '还原窗口' : '最大化窗口'}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={props.onClose}
            title="关闭"
            aria-label="关闭窗口"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-rose-500/85 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
