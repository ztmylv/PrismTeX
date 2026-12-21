import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLiquidGlassConfig } from './LiquidGlassFilters';

export type LiquidGlassVariant =
  | 'content'
  | 'control'
  | 'floating'
  | 'pill'
  | 'island'
  // Backward-compatible aliases
  | 'panel'
  | 'elevated'
  | 'subtle';

export interface LiquidGlassProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: LiquidGlassVariant;
  refractive?: boolean;
  radius?: number;
  bevel?: number;
  interactive?: boolean;
  sheen?: boolean;
  blur?: number;
  opacity?: number;
  children?: React.ReactNode;
}

const POSITION_CLASS_RE = /\b(fixed|absolute|sticky|relative|static)\b/;

function defaultRadiusForVariant(variant: LiquidGlassVariant): number {
  switch (variant) {
    case 'pill':
    case 'island':
      return 999;
    case 'control':
    case 'subtle':
      return 12;
    case 'floating':
    case 'elevated':
      return 18;
    case 'content':
    case 'panel':
    default:
      return 16;
  }
}

function variantClassName(variant: LiquidGlassVariant): string {
  switch (variant) {
    case 'content':
      return 'glass-content-pane';
    case 'control':
      return 'liquid-glass-control liquid-glass-rim';
    case 'floating':
    case 'elevated':
      return 'liquid-glass-elevated liquid-glass-rim';
    case 'pill':
      return 'liquid-glass-pill liquid-glass-rim';
    case 'island':
      return 'liquid-glass-island liquid-glass-rim';
    case 'subtle':
      return 'liquid-glass-control';
    case 'panel':
    default:
      return 'liquid-glass liquid-glass-rim';
  }
}

/**
 * Layer 2 & Layer 3 Liquid Glass Surface primitive.
 *
 * - Never declares `position: relative` in CSS; only adds Tailwind `relative` if the caller
 *   did not supply a positioning utility (`fixed`, `absolute`, `sticky`, `relative`, `static`).
 * - Applies genuine Chromium SVG `backdrop-filter: url(#lg-...) blur(...) saturate(...)`
 *   via React inline style so Tailwind v4 / Lightning CSS minification never strips it.
 * - Never distorts `variant="content"` panes (code editor / PDF canvas stay pixel-sharp).
 */
export const LiquidGlass = React.forwardRef<HTMLDivElement, LiquidGlassProps>(
  (
    {
      variant = 'floating',
      refractive = false,
      radius,
      bevel,
      interactive = false,
      sheen,
      blur: blurOverride,
      opacity: opacityOverride,
      className = '',
      style,
      onMouseMove,
      children,
      ...rest
    },
    forwardedRef
  ) => {
    const config = useLiquidGlassConfig();
    const internalRef = useRef<HTMLDivElement | null>(null);
    const [filterId, setFilterId] = useState<string | null>(null);

    const isContentLayer = variant === 'content';
    const enableRefraction = Boolean(refractive && !isContentLayer && config.refraction > 0);
    const enableSheen = sheen ?? !isContentLayer;
    const effectiveRadius = radius ?? defaultRadiusForVariant(variant);
    const effectiveBlur = blurOverride ?? config.blur;

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        internalRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef]
    );

    // Measure element bounds and request a quantized cached SVG displacement filter
    const updateFilter = useCallback(
      (width: number, height: number) => {
        if (!enableRefraction) {
          setFilterId(null);
          return;
        }
        if (width < 8 || height < 8) return;
        const nextId = config.requestFilter({
          width,
          height,
          radius: effectiveRadius,
          bevel,
          refraction: config.refraction,
        });
        setFilterId((prev) => (prev === nextId ? prev : nextId));
      },
      [enableRefraction, config, effectiveRadius, bevel]
    );

    useLayoutEffect(() => {
      const el = internalRef.current;
      if (!el || !enableRefraction) {
        setFilterId(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      updateFilter(rect.width, rect.height);
    }, [enableRefraction, updateFilter]);

    useEffect(() => {
      const el = internalRef.current;
      if (!el || !enableRefraction || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const { width, height } = entry.contentRect;
        updateFilter(width, height);
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, [enableRefraction, updateFilter]);

    const handleMouseMove = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        if (enableSheen) {
          const el = e.currentTarget;
          const rect = el.getBoundingClientRect();
          el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
          el.style.setProperty('--my', `${e.clientY - rect.top}px`);
        }
        onMouseMove?.(e);
      },
      [enableSheen, onMouseMove]
    );

    // Drive backdropFilter inline so Chromium 136 ALWAYS receives real SVG refraction + blur
    const computedBackdropFilter = isContentLayer
      ? `blur(${Math.max(4, Math.round(effectiveBlur * 0.72))}px) saturate(128%)`
      : enableRefraction && filterId
        ? `url(#${filterId}) blur(${effectiveBlur}px) saturate(160%)`
        : `blur(${effectiveBlur}px) saturate(150%)`;

    const inlineStyle: React.CSSProperties = {
      backdropFilter: computedBackdropFilter,
      ...(opacityOverride !== undefined ? ({ '--glass-opacity': opacityOverride } as React.CSSProperties) : null),
      ...style,
    };

    const needsRelative = !POSITION_CLASS_RE.test(className);
    const interactiveCls = interactive
      ? 'transition-transform duration-100 ease-out active:scale-[0.985]'
      : '';

    return (
      <div
        ref={setRefs}
        onMouseMove={handleMouseMove}
        style={inlineStyle}
        className={`${needsRelative ? 'relative' : ''} ${variantClassName(variant)} ${
          enableSheen ? 'liquid-sheen' : ''
        } ${interactiveCls} ${className}`.trim()}
        {...rest}
      >
        {children}
      </div>
    );
  }
);

LiquidGlass.displayName = 'LiquidGlass';
