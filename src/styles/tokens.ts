import type { AppTheme, BackgroundPresetId } from '../../shared/types';

export interface BackgroundPreset {
  id: BackgroundPresetId;
  name: string;
  labelZh: string;
  theme: AppTheme;
  solid: string;
  gradient: string;
  aurora: [string, string, string];
  swatch: string;
}

export const BACKGROUND_PRESETS: Record<BackgroundPresetId, BackgroundPreset> = {
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian',
    labelZh: '深邃黑曜石',
    theme: 'dark',
    solid: '#0a0d14',
    gradient:
      'radial-gradient(ellipse 75% 58% at 18% 14%, rgba(30, 58, 95, 0.34), transparent 62%), radial-gradient(ellipse 68% 60% at 84% 22%, rgba(45, 37, 84, 0.28), transparent 64%), radial-gradient(ellipse 65% 52% at 50% 92%, rgba(22, 66, 74, 0.26), transparent 60%), #0a0d14',
    aurora: ['#1e3a5f', '#2d2554', '#16424a'],
    swatch: 'linear-gradient(135deg, #0a0d14 0%, #1e3a5f 55%, #2d2554 100%)',
  },
  graphite: {
    id: 'graphite',
    name: 'Graphite',
    labelZh: '石墨灰',
    theme: 'dark',
    solid: '#14161a',
    gradient:
      'radial-gradient(ellipse 72% 58% at 20% 16%, rgba(56, 63, 76, 0.34), transparent 62%), radial-gradient(ellipse 66% 58% at 82% 24%, rgba(62, 64, 74, 0.26), transparent 64%), radial-gradient(ellipse 62% 50% at 48% 88%, rgba(42, 52, 58, 0.24), transparent 60%), #14161a',
    aurora: ['#2e3440', '#3a3d47', '#29353a'],
    swatch: 'linear-gradient(135deg, #14161a 0%, #2e3440 58%, #3f444f 100%)',
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    labelZh: '午夜蓝',
    theme: 'dark',
    solid: '#0a1222',
    gradient:
      'radial-gradient(ellipse 78% 60% at 16% 18%, rgba(24, 58, 112, 0.38), transparent 62%), radial-gradient(ellipse 70% 62% at 85% 26%, rgba(34, 48, 98, 0.30), transparent 64%), radial-gradient(ellipse 64% 52% at 52% 90%, rgba(18, 72, 92, 0.26), transparent 60%), #0a1222',
    aurora: ['#183a70', '#223062', '#12485c'],
    swatch: 'linear-gradient(135deg, #0a1222 0%, #183a70 55%, #223062 100%)',
  },
  ocean: {
    id: 'ocean',
    name: 'Ocean',
    labelZh: '深海青蓝',
    theme: 'dark',
    solid: '#081921',
    gradient:
      'radial-gradient(ellipse 76% 60% at 18% 15%, rgba(18, 78, 98, 0.38), transparent 62%), radial-gradient(ellipse 68% 58% at 82% 24%, rgba(26, 62, 94, 0.30), transparent 64%), radial-gradient(ellipse 66% 54% at 48% 90%, rgba(19, 86, 78, 0.28), transparent 60%), #081921',
    aurora: ['#124e62', '#1a3e5e', '#13564e'],
    swatch: 'linear-gradient(135deg, #081921 0%, #124e62 55%, #13564e 100%)',
  },
  arctic: {
    id: 'arctic',
    name: 'Arctic',
    labelZh: '冰川白',
    theme: 'light',
    solid: '#eff3f8',
    gradient:
      'radial-gradient(ellipse 76% 60% at 16% 14%, rgba(184, 212, 238, 0.48), transparent 62%), radial-gradient(ellipse 70% 60% at 84% 22%, rgba(205, 210, 238, 0.40), transparent 64%), radial-gradient(ellipse 64% 54% at 50% 90%, rgba(188, 226, 228, 0.36), transparent 60%), #eff3f8',
    aurora: ['#b8d4ee', '#cdd2ee', '#bce2e4'],
    swatch: 'linear-gradient(135deg, #eff3f8 0%, #cfe0f2 55%, #dce4f4 100%)',
  },
  ivory: {
    id: 'ivory',
    name: 'Ivory',
    labelZh: '暖白',
    theme: 'light',
    solid: '#f6f3ec',
    gradient:
      'radial-gradient(ellipse 76% 60% at 18% 15%, rgba(232, 220, 200, 0.50), transparent 62%), radial-gradient(ellipse 68% 58% at 84% 24%, rgba(227, 216, 230, 0.38), transparent 64%), radial-gradient(ellipse 64% 52% at 50% 90%, rgba(212, 226, 220, 0.34), transparent 60%), #f6f3ec',
    aurora: ['#e8dcc8', '#e3d8e6', '#d4e2dc'],
    swatch: 'linear-gradient(135deg, #f6f3ec 0%, #ece3d4 55%, #e6dfd8 100%)',
  },
  sage: {
    id: 'sage',
    name: 'Sage',
    labelZh: '鼠尾草绿',
    theme: 'light',
    solid: '#edf2ee',
    gradient:
      'radial-gradient(ellipse 76% 60% at 18% 16%, rgba(196, 217, 204, 0.48), transparent 62%), radial-gradient(ellipse 68% 58% at 82% 24%, rgba(204, 214, 223, 0.38), transparent 64%), radial-gradient(ellipse 64% 52% at 50% 90%, rgba(211, 223, 209, 0.38), transparent 60%), #edf2ee',
    aurora: ['#c4d9cc', '#ccd6df', '#d3dfd1'],
    swatch: 'linear-gradient(135deg, #edf2ee 0%, #d2e2d7 55%, #d9e4dc 100%)',
  },
  lavender: {
    id: 'lavender',
    name: 'Lavender',
    labelZh: '灰紫',
    theme: 'light',
    solid: '#f1eff7',
    gradient:
      'radial-gradient(ellipse 76% 60% at 18% 15%, rgba(213, 205, 232, 0.48), transparent 62%), radial-gradient(ellipse 68% 58% at 84% 24%, rgba(200, 214, 234, 0.40), transparent 64%), radial-gradient(ellipse 64% 52% at 50% 90%, rgba(223, 210, 230, 0.36), transparent 60%), #f1eff7',
    aurora: ['#d5cde8', '#c8d6ea', '#dfd2e6'],
    swatch: 'linear-gradient(135deg, #f1eff7 0%, #dcd5ec 55%, #d6dfee 100%)',
  },
};

export const BACKGROUND_PRESET_ORDER: BackgroundPresetId[] = [
  'obsidian',
  'graphite',
  'midnight',
  'ocean',
  'arctic',
  'ivory',
  'sage',
  'lavender',
];

export const MOTION_TOKENS = {
  buttonHover: { duration: 0.15, ease: [0.22, 1, 0.36, 1] as const },
  buttonPress: { duration: 0.1, scale: 0.98 },
  tabSwitch: { type: 'spring' as const, stiffness: 480, damping: 36, mass: 0.65 },
  segmented: { type: 'spring' as const, stiffness: 500, damping: 38, mass: 0.6 },
  popoverOpen: { duration: 0.21, ease: [0.2, 0.9, 0.25, 1] as const },
  popoverClose: { duration: 0.14, ease: [0.4, 0, 1, 1] as const },
  statusMorph: { type: 'spring' as const, stiffness: 460, damping: 36, mass: 0.7 },
  sidebar: { type: 'spring' as const, stiffness: 360, damping: 34, mass: 0.8 },
  layout: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
} as const;
