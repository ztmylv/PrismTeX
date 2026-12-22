import { useEffect, useRef, useState } from 'react';
import type { AppTheme } from '../../../shared/types';

export interface GlassArchiveWebGLProps {
  theme: AppTheme;
  active: boolean;
  /** Normalized preview folder horizontal screen offset in -1..1 */
  focusOffset: number;
  /** Subtle ambient mode when folio is open */
  expanded?: boolean;
}

/**
 * Clean precision studio backdrop inspired by Rhine Lab archive retrieval:
 * Deep calm obsidian (#06090c) in dark mode and soft studio alabaster (#eef2f6)
 * in light mode, with a restrained soft radial contact pool beneath the active drawer rail.
 * Zero looping particle/scanline distraction and zero idle RAF loop.
 */
export function GlassArchiveWebGL({
  theme,
  active,
  focusOffset,
  expanded = false,
}: GlassArchiveWebGLProps) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (!active) return null;

  const glowX = Math.max(12, Math.min(88, 50 + (expanded ? 0 : focusOffset * 34)));
  const isDark = theme === 'dark';

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? `radial-gradient(ellipse 38% 28% at ${glowX}% 42%, rgba(88, 224, 142, ${
                expanded ? 0.09 : 0.07
              }), transparent 72%), radial-gradient(ellipse 56% 32% at 50% 38%, rgba(44, 58, 68, 0.24), transparent 72%), #070a0d`
            : `radial-gradient(ellipse 40% 30% at ${glowX}% 42%, rgba(16, 185, 129, ${
                expanded ? 0.14 : 0.10
              }), transparent 72%), radial-gradient(ellipse 58% 36% at 50% 36%, rgba(255, 255, 255, 0.72), transparent 74%), #edf2f6`,
          transition: reducedMotion ? 'none' : 'background 260ms ease-out',
        }}
      />
      {/* Ultra-quiet studio micro-dot matrix */}
      <div className="ga-dot-matrix absolute inset-0" />
    </div>
  );
}
