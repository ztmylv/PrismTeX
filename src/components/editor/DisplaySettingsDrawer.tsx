import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Moon, Sun, X } from 'lucide-react';
import type {
  AppSettings,
  BackgroundPresetId,
  BackgroundType,
  DisplayModePreset,
  EditorThemeId,
  MathPreviewMode,
} from '../../../shared/types';
import {
  BACKGROUND_PRESETS,
  BACKGROUND_PRESET_ORDER,
  MOTION_TOKENS,
} from '../../styles/tokens';
import { LiquidGlass } from '../glass/LiquidGlass';
import { EDITOR_THEME_META } from './editorThemes';

export interface DisplaySettingsDrawerProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}

type DrawerTab = 'appearance' | 'editor';

const DRAWER_MAX_WIDTH = 356;
const VIEWPORT_MARGIN = 12;

const BG_TYPES: { id: BackgroundType; label: string }[] = [
  { id: 'aurora', label: '动态极光' },
  { id: 'gradient', label: '静态渐变' },
  { id: 'solid', label: '纯色' },
];

const DISPLAY_MODES: { id: DisplayModePreset; label: string }[] = [
  { id: 'standard', label: '标准' },
  { id: 'focus', label: '专注' },
  { id: 'zen', label: '极简' },
];

const MATH_MODES: { id: MathPreviewMode; label: string }[] = [
  { id: 'source', label: '仅源码' },
  { id: 'hover', label: '悬停预览' },
  { id: 'inline', label: '行内预览' },
  { id: 'display', label: '行间预览' },
  { id: 'live', label: '实时预览' },
];

const PRESET_EDITOR_THEME: Record<BackgroundPresetId, EditorThemeId> = {
  obsidian: 'obsidian-glass',
  graphite: 'obsidian-glass',
  midnight: 'obsidian-glass',
  ocean: 'aurora-dusk',
  arctic: 'glacier-light',
  ivory: 'glacier-light',
  sage: 'nordic-mist',
  lavender: 'nordic-mist',
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function SliderRow({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11.5px] leading-tight">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        <span className="font-mono-jb font-medium tabular-nums text-[11px] text-[var(--text-primary)]">
          {valueLabel}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="block h-1 w-full cursor-pointer accent-[var(--accent)]"
      />
    </div>
  );
}

export function DisplaySettingsDrawer({
  open,
  anchorRef,
  settings,
  onUpdate,
  onClose,
}: DisplaySettingsDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('appearance');
  const [hexDraft, setHexDraft] = useState(settings.solidColor);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({
    top: 56,
    left: VIEWPORT_MARGIN,
    width: DRAWER_MAX_WIDTH,
    maxHeight: 620,
  });

  const panelRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    setHexDraft(settings.solidColor);
  }, [settings.solidColor]);

  const computePosition = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(DRAWER_MAX_WIDTH, Math.max(280, vw - VIEWPORT_MARGIN * 2));

    const anchorEl = anchorRef.current;
    if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      const rawLeft = rect.right - width;
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, rawLeft),
        Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN)
      );
      const top = Math.min(
        Math.max(VIEWPORT_MARGIN, rect.bottom + 8),
        Math.max(VIEWPORT_MARGIN, vh - 260)
      );
      const maxHeight = Math.max(240, vh - top - VIEWPORT_MARGIN);
      setPosition({ top, left, width, maxHeight });
    } else {
      const left = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
      const top = 56;
      const maxHeight = Math.max(240, vh - top - VIEWPORT_MARGIN);
      setPosition({ top, left, width, maxHeight });
    }
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    const handleReposition = () => computePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, computePosition]);

  const closeAndRestoreFocus = useCallback(() => {
    onClose();
    requestAnimationFrame(() => {
      anchorRef.current?.focus();
    });
  }, [anchorRef, onClose]);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const active = document.activeElement;
        if (!active || active === document.body || panelRef.current?.contains(active)) {
          anchorRef.current?.focus();
        }
      }
      return;
    }

    wasOpenRef.current = true;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAndRestoreFocus();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open, anchorRef, closeAndRestoreFocus, onClose]);

  const handleThemeSwitch = (nextTheme: 'dark' | 'light') => {
    if (nextTheme === settings.theme) return;
    const currentPreset = BACKGROUND_PRESETS[settings.backgroundPreset];
    const patch: Partial<AppSettings> = { theme: nextTheme };

    if (EDITOR_THEME_META[settings.editorTheme]?.base !== nextTheme) {
      patch.editorTheme = nextTheme === 'dark' ? 'obsidian-glass' : 'glacier-light';
    }
    if (!currentPreset || currentPreset.theme !== nextTheme) {
      const fallbackPresetId: BackgroundPresetId = nextTheme === 'dark' ? 'obsidian' : 'arctic';
      const fallbackPreset = BACKGROUND_PRESETS[fallbackPresetId];
      patch.backgroundPreset = fallbackPresetId;
      patch.solidColor = fallbackPreset.solid;
      patch.auroraColors = [...fallbackPreset.aurora];
    }
    onUpdate(patch);
  };

  const handleSelectPreset = (presetId: BackgroundPresetId) => {
    const preset = BACKGROUND_PRESETS[presetId];
    onUpdate({
      backgroundPreset: preset.id,
      theme: preset.theme,
      solidColor: preset.solid,
      auroraColors: [...preset.aurora],
      editorTheme: PRESET_EDITOR_THEME[preset.id],
    });
  };

  const handleSelectEditorTheme = (id: EditorThemeId) => {
    const meta = EDITOR_THEME_META[id];
    const patch: Partial<AppSettings> = {
      editorTheme: id,
      theme: meta.base,
    };
    const currentPreset = BACKGROUND_PRESETS[settings.backgroundPreset];
    if (!currentPreset || currentPreset.theme !== meta.base) {
      const nextPresetId: BackgroundPresetId = meta.base === 'dark' ? 'obsidian' : 'arctic';
      const nextPreset = BACKGROUND_PRESETS[nextPresetId];
      patch.backgroundPreset = nextPresetId;
      patch.solidColor = nextPreset.solid;
      patch.auroraColors = [...nextPreset.aurora];
    }
    onUpdate(patch);
  };

  const handleHexInput = (raw: string) => {
    const formatted = raw.startsWith('#') ? raw : `#${raw}`;
    setHexDraft(formatted.slice(0, 7));
    if (HEX_COLOR_RE.test(formatted)) {
      onUpdate({ solidColor: formatted.toLowerCase() });
    }
  };

  const handleAuroraColor = (index: 0 | 1 | 2, value: string) => {
    const next: [string, string, string] = [...settings.auroraColors] as [string, string, string];
    next[index] = value;
    onUpdate({ auroraColors: next });
  };

  const effectiveMathMode: MathPreviewMode =
    settings.mathPreviewMode ?? (settings.katexPreview ? 'live' : 'source');

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-label="显示设置"
          initial={{ opacity: 0, scale: 0.97, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0, transition: MOTION_TOKENS.popoverOpen }}
          exit={{ opacity: 0, scale: 0.97, y: -4, transition: MOTION_TOKENS.popoverClose }}
          style={{
            top: position.top,
            left: position.left,
            width: position.width,
            maxHeight: position.maxHeight,
            transformOrigin: 'top right',
          }}
          className="app-no-drag fixed z-[80] flex flex-col"
        >
          <LiquidGlass
            variant="elevated"
            refractive
            radius={16}
            className="flex max-h-full flex-col overflow-hidden rounded-2xl"
          >
            {/* Header + 2-Tab Segmented Control */}
            <div className="shrink-0 border-b border-[var(--divider)] px-3.5 pb-2.5 pt-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
                  显示设置
                </span>
                <button
                  type="button"
                  onClick={closeAndRestoreFocus}
                  aria-label="关闭显示设置"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-0.5">
                {(
                  [
                    ['appearance', '外观'],
                    ['editor', '编辑器'],
                  ] as [DrawerTab, string][]
                ).map(([tabId, label]) => {
                  const active = activeTab === tabId;
                  return (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setActiveTab(tabId)}
                      className={`relative cursor-pointer rounded-[10px] py-1 text-xs transition-colors duration-150 ${
                        active
                          ? 'font-semibold text-[var(--text-primary)]'
                          : 'font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="settings-tab-pill"
                          transition={MOTION_TOKENS.segmented}
                          className="absolute inset-0 rounded-[10px] border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[0_1px_2px_rgba(15,23,42,0.08),inset_0_1px_0_var(--glass-rim-top)]"
                        />
                      )}
                      <span className="relative z-10">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5">
              {activeTab === 'appearance' ? (
                <div className="space-y-2.5">
                  {/* Theme Polarity */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">主题</div>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-0.5">
                      {(
                        [
                          ['dark', '深色', Moon],
                          ['light', '浅色', Sun],
                        ] as const
                      ).map(([id, label, Icon]) => {
                        const active = settings.theme === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => handleThemeSwitch(id)}
                            className={`relative flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-1 text-xs transition-colors duration-150 ${
                              active
                                ? 'font-semibold text-[var(--text-primary)]'
                                : 'font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="theme-polarity-pill"
                                transition={MOTION_TOKENS.segmented}
                                className="absolute inset-0 rounded-[10px] border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[0_1px_2px_rgba(15,23,42,0.08),inset_0_1px_0_var(--glass-rim-top)]"
                              />
                            )}
                            <Icon className="relative z-10 h-3.5 w-3.5" />
                            <span className="relative z-10">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Background Type */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">背景模式</div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-0.5">
                      {BG_TYPES.map((item) => {
                        const active = settings.backgroundType === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              onUpdate({
                                backgroundType: item.id,
                                quietMode: item.id !== 'aurora',
                              })
                            }
                            className={`relative cursor-pointer rounded-[10px] py-1 text-[11.5px] transition-colors duration-150 ${
                              active
                                ? 'font-semibold text-[var(--text-primary)]'
                                : 'font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="bg-type-pill"
                                transition={MOTION_TOKENS.segmented}
                                className="absolute inset-0 rounded-[10px] border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[0_1px_2px_rgba(15,23,42,0.08),inset_0_1px_0_var(--glass-rim-top)]"
                              />
                            )}
                            <span className="relative z-10">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Curated Presets */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">背景预设</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {BACKGROUND_PRESET_ORDER.map((presetId) => {
                        const preset = BACKGROUND_PRESETS[presetId];
                        const active = settings.backgroundPreset === presetId;
                        return (
                          <button
                            key={presetId}
                            type="button"
                            onClick={() => handleSelectPreset(presetId)}
                            title={`${preset.name} · ${preset.labelZh}`}
                            className={`group flex cursor-pointer flex-col items-center gap-1 rounded-xl border p-1 transition-colors duration-150 ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] hover:border-[var(--glass-border-strong)]'
                            }`}
                          >
                            <span
                              className="h-5 w-full rounded-md border border-[var(--glass-border-strong)] shadow-inner"
                              style={{ background: preset.swatch }}
                            />
                            <span
                              className={`w-full truncate text-center text-[10px] leading-tight transition-colors ${
                                active
                                  ? 'font-semibold text-[var(--text-primary)]'
                                  : 'font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {preset.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Solid Color Picker */}
                  {settings.backgroundType === 'solid' && (
                    <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-2">
                      <div className="mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        纯色背景
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="relative flex h-7 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-[var(--glass-border-strong)]">
                          <span
                            className="h-full w-full"
                            style={{ backgroundColor: settings.solidColor }}
                          />
                          <input
                            type="color"
                            value={HEX_COLOR_RE.test(settings.solidColor) ? settings.solidColor : '#0a0d14'}
                            onChange={(e) => onUpdate({ solidColor: e.target.value })}
                            aria-label="选择纯色背景"
                            className="absolute inset-0 cursor-pointer opacity-0"
                          />
                        </label>
                        <input
                          type="text"
                          value={hexDraft}
                          onChange={(e) => handleHexInput(e.target.value)}
                          onBlur={() => {
                            if (!HEX_COLOR_RE.test(hexDraft)) {
                              setHexDraft(settings.solidColor);
                            }
                          }}
                          spellCheck={false}
                          placeholder="#0a0d14"
                          className="font-mono-jb h-7 flex-1 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-2.5 text-xs font-medium text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Aurora Palette & Speed */}
                  {settings.backgroundType === 'aurora' && (
                    <div className="space-y-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-2">
                      <div>
                        <div className="mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          极光色板
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {([0, 1, 2] as const).map((idx) => {
                            const col = settings.auroraColors[idx] || '#1e3a5f';
                            return (
                              <label
                                key={idx}
                                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-inset)] px-1.5 py-1 transition-colors hover:border-[var(--glass-border-strong)]"
                              >
                                <span className="relative h-3.5 w-3.5 shrink-0 overflow-hidden rounded-full border border-[var(--glass-border-strong)]">
                                  <span
                                    className="block h-full w-full"
                                    style={{ backgroundColor: col }}
                                  />
                                  <input
                                    type="color"
                                    value={HEX_COLOR_RE.test(col) ? col : '#1e3a5f'}
                                    onChange={(e) => handleAuroraColor(idx, e.target.value)}
                                    aria-label={`极光颜色 ${idx + 1}`}
                                    className="absolute inset-0 cursor-pointer opacity-0"
                                  />
                                </span>
                                <span className="font-mono-jb truncate text-[10px] font-medium text-[var(--text-primary)]">
                                  {col.toUpperCase()}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <SliderRow
                        label="动画速度"
                        valueLabel={`${settings.auroraSpeed.toFixed(2)}x`}
                        min={0.1}
                        max={2.0}
                        step={0.05}
                        value={settings.auroraSpeed}
                        onChange={(v) => onUpdate({ auroraSpeed: v })}
                      />
                    </div>
                  )}

                  {/* Ambient Controls */}
                  <div className="space-y-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-2">
                    <SliderRow
                      label="背景亮度"
                      valueLabel={`${Math.round(settings.backgroundBrightness * 100)}%`}
                      min={0.5}
                      max={1.5}
                      step={0.05}
                      value={settings.backgroundBrightness}
                      onChange={(v) => onUpdate({ backgroundBrightness: v })}
                    />
                    <SliderRow
                      label="背景饱和度"
                      valueLabel={`${Math.round(settings.backgroundSaturation * 100)}%`}
                      min={0.0}
                      max={1.6}
                      step={0.05}
                      value={settings.backgroundSaturation}
                      onChange={(v) => onUpdate({ backgroundSaturation: v })}
                    />
                  </div>

                  {/* Liquid Glass Optical Controls */}
                  <div className="space-y-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-2">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">液态玻璃光学</div>
                    <SliderRow
                      label="玻璃透明度"
                      valueLabel={`${Math.round(settings.glassOpacity * 100)}%`}
                      min={0.25}
                      max={0.92}
                      step={0.02}
                      value={settings.glassOpacity}
                      onChange={(v) => onUpdate({ glassOpacity: v })}
                    />
                    <SliderRow
                      label="模糊程度"
                      valueLabel={`${Math.round(settings.glassBlur)}px`}
                      min={6}
                      max={36}
                      step={1}
                      value={settings.glassBlur}
                      onChange={(v) => onUpdate({ glassBlur: v })}
                    />
                    <SliderRow
                      label="折射强度"
                      valueLabel={`${Math.round(settings.glassRefraction)}%`}
                      min={0}
                      max={100}
                      step={2}
                      value={settings.glassRefraction}
                      onChange={(v) => onUpdate({ glassRefraction: v })}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Display Mode Presets */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">显示模式</div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--segmented-track-bg)] p-0.5">
                      {DISPLAY_MODES.map((mode) => {
                        const active = settings.displayMode === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => onUpdate({ displayMode: mode.id })}
                            className={`relative cursor-pointer rounded-[10px] py-1 text-xs transition-colors duration-150 ${
                              active
                                ? 'font-semibold text-[var(--text-primary)]'
                                : 'font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="display-mode-pill"
                                transition={MOTION_TOKENS.segmented}
                                className="absolute inset-0 rounded-[10px] border border-[var(--glass-border-strong)] bg-[var(--segmented-thumb-bg)] shadow-[0_1px_2px_rgba(15,23,42,0.08),inset_0_1px_0_var(--glass-rim-top)]"
                              />
                            )}
                            <span className="relative z-10">{mode.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Editor Color Themes */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">编辑器配色</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(EDITOR_THEME_META) as EditorThemeId[]).map((id) => {
                        const meta = EDITOR_THEME_META[id];
                        const active = settings.editorTheme === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => handleSelectEditorTheme(id)}
                            className={`flex cursor-pointer items-center gap-2 rounded-xl border p-1.5 text-left transition-colors duration-150 ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] hover:border-[var(--glass-border-strong)]'
                            }`}
                          >
                            <span
                              className="h-6 w-6 shrink-0 rounded-md border border-[var(--glass-border-strong)] shadow-inner"
                              style={{ background: meta.swatch }}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
                                {meta.name}
                              </div>
                              <div className="truncate text-[10px] font-medium text-[var(--text-secondary)]">
                                {meta.base === 'dark' ? '深色' : '浅色'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Typography */}
                  <div className="space-y-2.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-2.5">
                    <SliderRow
                      label="字号"
                      valueLabel={`${settings.fontSize.toFixed(1)}px`}
                      min={12}
                      max={21}
                      step={0.5}
                      value={settings.fontSize}
                      onChange={(v) => onUpdate({ fontSize: v })}
                    />
                    <SliderRow
                      label="行高"
                      valueLabel={settings.lineHeight.toFixed(2)}
                      min={1.35}
                      max={2.0}
                      step={0.05}
                      value={settings.lineHeight}
                      onChange={(v) => onUpdate({ lineHeight: v })}
                    />

                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="font-medium text-[var(--text-secondary)]">行宽</span>
                        <span className="font-mono-jb font-medium text-[11px] text-[var(--text-primary)]">
                          {settings.maxWidth === 0 ? '全宽' : `${settings.maxWidth}ch`}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {[0, 68, 80, 96].map((w) => {
                          const active = settings.maxWidth === w;
                          return (
                            <button
                              key={w}
                              type="button"
                              onClick={() => onUpdate({ maxWidth: w })}
                              className={`cursor-pointer rounded-lg border py-1 text-[11px] font-medium transition-colors duration-150 ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                  : 'border-[var(--glass-border)] bg-[var(--glass-surface-inset)] text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {w === 0 ? '全宽' : `${w}ch`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Math Preview Modes */}
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">公式预览</div>
                    <div className="grid grid-cols-3 gap-1">
                      {MATH_MODES.map((m) => {
                        const active = effectiveMathMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              onUpdate({
                                mathPreviewMode: m.id,
                                katexPreview: m.id !== 'source',
                              })
                            }
                            className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Editor Switches */}
                  <div className="space-y-0.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] p-1.5">
                    {(
                      [
                        ['ligatures', '字体连字', undefined],
                        ['wordWrap', '自动换行', undefined],
                        ['lineNumbers', '显示行号', undefined],
                        ['indentGuides', '缩进参考线', undefined],
                        ['codeFolding', '代码折叠', undefined],
                        [
                          'ignoreWarnings',
                          '忽略黄色警告',
                          '隐藏编译警告提示与行内警告标记，仅保留错误提示',
                        ],
                      ] as const
                    ).map(([key, label, tooltip]) => {
                      const on = Boolean(settings[key]);
                      return (
                        <button
                          key={key}
                          type="button"
                          role="switch"
                          aria-checked={on}
                          title={tooltip}
                          onClick={() => onUpdate({ [key]: !on })}
                          className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--glass-bg-pill-hover)]"
                        >
                          <span>{label}</span>
                          <span
                            className={`flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors duration-150 ${
                              on ? 'bg-[var(--accent)]' : 'bg-[var(--glass-border-strong)]'
                            }`}
                          >
                            <motion.span
                              layout
                              transition={MOTION_TOKENS.segmented}
                              className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm ${
                                on ? 'ml-auto' : 'mr-auto'
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </LiquidGlass>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
