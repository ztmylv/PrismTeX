import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export interface LiquidGlassFilterSpec {
  width: number;
  height: number;
  radius?: number;
  bevel?: number; // 0.12 .. 0.24 ratio of min dimension (clamped in logical px)
  refraction?: number; // 0 .. 100
}

interface FilterEntry {
  id: string;
  mapUrl: string;
  scaleR: number;
  scaleG: number;
  scaleB: number;
  lastUsed: number;
}

export interface LiquidGlassConfig {
  refraction: number;
  blur: number;
  opacity: number;
  requestFilter: (spec: LiquidGlassFilterSpec) => string | null;
}

const MAX_CACHE_ENTRIES = 32;
const DEFAULT_CONFIG: Omit<LiquidGlassConfig, 'requestFilter'> = {
  refraction: 68,
  blur: 20,
  opacity: 0.62,
};

// Module-level quantized filter cache shared across all LiquidGlass surfaces
const filterCache = new Map<string, FilterEntry>();
const listeners = new Set<() => void>();
const mountedHosts = new Set<symbol>();
const hostListeners = new Set<() => void>();

function notifyRegistry() {
  for (const listener of listeners) {
    listener();
  }
}

function notifyHosts() {
  for (const listener of hostListeners) {
    listener();
  }
}

function getPrimaryHost(): symbol | null {
  for (const id of mountedHosts) {
    return id;
  }
  return null;
}

function quantize(value: number, step: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  return Math.max(min, Math.round(clamped / step) * step);
}

/**
 * Generates a procedural convex rounded-rectangle bevel RG displacement map.
 *
 * Optical design:
 * - Interior stays strictly neutral (128, 128) -> 0px displacement, razor-sharp text & icons.
 * - Outer curved bezel (capped to 6..22 logical px) applies a smooth C1 Snell-inspired
 *   radial lens gradient so light bends cleanly along the physical glass rim.
 */
function buildRoundedBevelMapUrl(qw: number, qh: number, qr: number, bevelRatio: number): string {
  if (typeof document === 'undefined') return '';

  // Keep canvas compact (max 256px on longest edge) while preserving exact aspect ratio
  const maxDim = Math.max(qw, qh);
  const scale = maxDim > 256 ? 256 / maxDim : 1;
  const cw = Math.max(24, Math.round(qw * scale));
  const ch = Math.max(16, Math.round(qh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(cw, ch);
  const data = img.data;

  const halfW = cw * 0.5;
  const halfH = ch * 0.5;
  const rCorner = Math.min(Math.min(halfW, halfH) * 0.98, Math.max(2, qr * scale));

  // Bevel width in logical CSS px capped to 22px so large popovers keep a wide flat interior
  const logicalBevelPx = Math.min(Math.min(qw, qh) * bevelRatio, 22);
  const bevelPx = Math.max(3, logicalBevelPx * scale);

  for (let y = 0; y < ch; y++) {
    const py = y + 0.5 - halfH;
    const ay = Math.abs(py);
    const qy = ay - (halfH - rCorner);
    const oy = Math.max(qy, 0);

    for (let x = 0; x < cw; x++) {
      const px = x + 0.5 - halfW;
      const ax = Math.abs(px);
      const qx = ax - (halfW - rCorner);
      const ox = Math.max(qx, 0);

      const distOut = Math.hypot(ox, oy);
      const distIn = Math.min(Math.max(qx, qy), 0);
      const sdf = distOut + distIn - rCorner; // negative inside shape

      let nx = 0;
      let ny = 0;

      if (sdf < 0 && sdf > -bevelPx) {
        // t = 0 at inner bevel boundary (flat interior), t = 1 at outer glass edge
        const t = Math.min(1, Math.max(0, 1 + sdf / bevelPx));
        // Smooth C1 convex lens profile: zero slope at interior boundary, steep rim bend
        const slope = Math.pow(t, 1.85) * Math.sin(t * Math.PI * 0.5);

        let gx = 0;
        let gy = 0;
        if (qx > 0 && qy > 0) {
          const len = Math.max(distOut, 0.0001);
          gx = (ox / len) * Math.sign(px);
          gy = (oy / len) * Math.sign(py);
        } else if (qx > qy) {
          gx = Math.sign(px);
        } else {
          gy = Math.sign(py);
        }

        nx = gx * slope;
        ny = gy * slope;
      }

      const idx = (y * cw + x) * 4;
      data[idx] = Math.round(128 + nx * 122);
      data[idx + 1] = Math.round(128 + ny * 122);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

function evictIfNeeded() {
  if (filterCache.size <= MAX_CACHE_ENTRIES) return;
  let oldestKey: string | null = null;
  let oldestTs = Infinity;
  for (const [key, entry] of filterCache.entries()) {
    if (key === 'liquid-glass-refract') continue;
    if (entry.lastUsed < oldestTs) {
      oldestTs = entry.lastUsed;
      oldestKey = key;
    }
  }
  if (oldestKey) {
    filterCache.delete(oldestKey);
  }
}

export function requestLiquidGlassFilter(spec: LiquidGlassFilterSpec): string | null {
  const refraction = Math.min(100, Math.max(0, spec.refraction ?? DEFAULT_CONFIG.refraction));
  if (refraction <= 0 || spec.width <= 0 || spec.height <= 0) return null;

  const qw = quantize(spec.width, 16, 32, 1024);
  const qh = quantize(spec.height, 16, 24, 768);
  const rawRadius = spec.radius ?? Math.min(qw, qh) * 0.5;
  const maxRadius = Math.floor(Math.min(qw, qh) * 0.5);
  const qr = Math.min(maxRadius, quantize(rawRadius, 4, 6, maxRadius));
  const bevelRatio = Math.min(0.24, Math.max(0.12, spec.bevel ?? 0.18));
  const qb = Math.round(bevelRatio * 100);
  const qRef = quantize(refraction, 10, 10, 100);

  const id = `lg-${qw}x${qh}-r${qr}-b${qb}-s${qRef}`;
  const existing = filterCache.get(id);
  if (existing) {
    existing.lastUsed = performance.now();
    return existing.id;
  }

  const mapUrl = buildRoundedBevelMapUrl(qw, qh, qr, bevelRatio);
  if (!mapUrl) return null;

  // Restrained physical refraction scale + subtle rim-only RGB chromatic dispersion
  const scaleG = Number(((qRef / 100) * 13.5).toFixed(2));
  const chromaDelta = Number(Math.max(0.45, scaleG * 0.14).toFixed(2));
  const scaleR = Number((scaleG + chromaDelta).toFixed(2));
  const scaleB = Number(Math.max(0.35, scaleG - chromaDelta).toFixed(2));

  filterCache.set(id, {
    id,
    mapUrl,
    scaleR,
    scaleG,
    scaleB,
    lastUsed: performance.now(),
  });
  evictIfNeeded();
  notifyRegistry();
  return id;
}

function ensureDefaultFilter() {
  if (filterCache.has('liquid-glass-refract')) return;
  const mapUrl = buildRoundedBevelMapUrl(224, 48, 24, 0.2);
  if (!mapUrl) return;
  filterCache.set('liquid-glass-refract', {
    id: 'liquid-glass-refract',
    mapUrl,
    scaleR: 10.6,
    scaleG: 9.2,
    scaleB: 7.8,
    lastUsed: performance.now(),
  });
}

const LiquidGlassContext = createContext<LiquidGlassConfig>({
  ...DEFAULT_CONFIG,
  requestFilter: requestLiquidGlassFilter,
});

export function useLiquidGlassConfig(): LiquidGlassConfig {
  return useContext(LiquidGlassContext);
}

/**
 * Renders the hidden SVG <defs> registry of active quantized Liquid Glass optical filters.
 * NEVER uses `display: none` — Chromium disables SVG filters inside `display: none` subtrees.
 */
function LiquidGlassSvgHost() {
  const hostIdRef = useRef<symbol | null>(null);
  if (hostIdRef.current === null) {
    hostIdRef.current = Symbol('lg-svg-host');
  }
  const [entries, setEntries] = useState<FilterEntry[]>(() => {
    ensureDefaultFilter();
    return Array.from(filterCache.values());
  });
  const [isPrimary, setIsPrimary] = useState(false);

  useEffect(() => {
    const myId = hostIdRef.current!;
    mountedHosts.add(myId);

    const syncPrimary = () => setIsPrimary(getPrimaryHost() === myId);
    hostListeners.add(syncPrimary);
    notifyHosts();

    ensureDefaultFilter();
    const syncEntries = () => setEntries(Array.from(filterCache.values()));
    listeners.add(syncEntries);
    syncEntries();

    return () => {
      listeners.delete(syncEntries);
      hostListeners.delete(syncPrimary);
      mountedHosts.delete(myId);
      notifyHosts();
    };
  }, []);

  if (!isPrimary || entries.length === 0) return null;

  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      style={{
        position: 'absolute',
        width: 0,
        height: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <defs>
        {entries.map((entry) => (
          <filter
            key={entry.id}
            id={entry.id}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={entry.mapUrl}
              x="0"
              y="0"
              width="100%"
              height="100%"
              preserveAspectRatio="none"
              result="dispMap"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="dispMap"
              scale={entry.scaleR}
              xChannelSelector="R"
              yChannelSelector="G"
              result="dispR"
            />
            <feColorMatrix
              in="dispR"
              type="matrix"
              values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="onlyR"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="dispMap"
              scale={entry.scaleG}
              xChannelSelector="R"
              yChannelSelector="G"
              result="dispG"
            />
            <feColorMatrix
              in="dispG"
              type="matrix"
              values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="onlyG"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="dispMap"
              scale={entry.scaleB}
              xChannelSelector="R"
              yChannelSelector="G"
              result="dispB"
            />
            <feColorMatrix
              in="dispB"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
              result="onlyB"
            />
            <feBlend in="onlyR" in2="onlyG" mode="screen" result="rg" />
            <feBlend in="rg" in2="onlyB" mode="screen" result="refracted" />
          </filter>
        ))}
      </defs>
    </svg>
  );
}

export interface LiquidGlassProviderProps {
  refraction?: number;
  blur?: number;
  opacity?: number;
  children: React.ReactNode;
}

export function LiquidGlassProvider({
  refraction = DEFAULT_CONFIG.refraction,
  blur = DEFAULT_CONFIG.blur,
  opacity = DEFAULT_CONFIG.opacity,
  children,
}: LiquidGlassProviderProps) {
  // Sync global CSS variables so non-refractive glass & content panes stay in lockstep
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--glass-refraction', String(refraction));
    root.style.setProperty('--glass-blur', `${blur}px`);
    root.style.setProperty('--glass-opacity', String(opacity));
  }, [refraction, blur, opacity]);

  const requestFilter = useCallback(
    (spec: LiquidGlassFilterSpec) =>
      requestLiquidGlassFilter({
        ...spec,
        refraction: spec.refraction ?? refraction,
      }),
    [refraction]
  );

  const value = useMemo<LiquidGlassConfig>(
    () => ({ refraction, blur, opacity, requestFilter }),
    [refraction, blur, opacity, requestFilter]
  );

  return (
    <LiquidGlassContext.Provider value={value}>
      <LiquidGlassSvgHost />
      {children}
    </LiquidGlassContext.Provider>
  );
}

/**
 * Standalone mount point for apps that do not wrap in <LiquidGlassProvider>.
 * Automatically deduplicates SVG filter definitions if <LiquidGlassProvider> is also active.
 */
export function LiquidGlassFilters() {
  return <LiquidGlassSvgHost />;
}
