import { AnimatePresence, motion } from 'motion/react';

export interface SyncBeamEvent {
  id: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  direction: 'pdf-to-code' | 'code-to-pdf';
}

interface SyncBeamOverlayProps {
  beam: SyncBeamEvent | null;
}

const COMET_SAMPLES = 24;

function sampleCubicBezier(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  steps: number
): { xs: number[]; ys: number[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    const x = mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x;
    const y = mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y;
    xs.push(x);
    ys.push(y);
  }
  return { xs, ys };
}

/**
 * Vivid, optically refined Bezier light beam + traveling comet + dual-ring ripples
 * connecting bidirectional SyncTeX endpoints across both dark and light themes.
 */
export function SyncBeamOverlay({ beam }: SyncBeamOverlayProps) {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[80] overflow-hidden">
      <AnimatePresence>
        {beam &&
          (() => {
            const { from, to, direction, id } = beam;
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const curveLift = Math.min(Math.max(Math.abs(dx) * 0.2, 42), 128) * (dy >= 0 ? -1 : 1);
            const cp1 = { x: from.x + dx * 0.34, y: from.y + curveLift };
            const cp2 = { x: from.x + dx * 0.66, y: to.y + curveLift * 0.55 };
            const d = `M ${from.x} ${from.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${to.x} ${to.y}`;

            const { xs, ys } = sampleCubicBezier(from, cp1, cp2, to, COMET_SAMPLES);

            const gradId = `sync-beam-grad-${id}`;
            const outerBlurId = `sync-beam-outer-${id}`;
            const orbGlowId = `sync-beam-orb-${id}`;

            // High-contrast sapphire -> sky -> indigo spectrum readable on both dark & white surfaces
            const cStart = direction === 'pdf-to-code' ? '#0284c7' : '#38bdf8';
            const cEnd = direction === 'pdf-to-code' ? '#818cf8' : '#0284c7';
            const cAccent = '#38bdf8';

            return (
              <motion.svg
                key={id}
                className="h-full w-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
              >
                <defs>
                  <linearGradient
                    id={gradId}
                    gradientUnits="userSpaceOnUse"
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                  >
                    <stop offset="0%" stopColor={cStart} stopOpacity="0.96" />
                    <stop offset="28%" stopColor="#38bdf8" stopOpacity="0.98" />
                    <stop offset="50%" stopColor="#ffffff" stopOpacity="1" />
                    <stop offset="76%" stopColor="#818cf8" stopOpacity="0.98" />
                    <stop offset="100%" stopColor={cEnd} stopOpacity="0.96" />
                  </linearGradient>

                  <filter id={outerBlurId} x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="5.5" result="blur" />
                  </filter>

                  <filter id={orbGlowId} x="-60%" y="-60%" width="220%" height="220%">
                    <feGaussianBlur stdDeviation="4" result="glow" />
                    <feMerge>
                      <feMergeNode in="glow" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Layer 1: Wide luminous outer glow trail */}
                <motion.path
                  d={d}
                  fill="none"
                  stroke={`url(#${gradId})`}
                  strokeWidth={11}
                  strokeLinecap="round"
                  filter={`url(#${outerBlurId})`}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: [0, 1, 1], opacity: [0.18, 0.55, 0] }}
                  transition={{ duration: 0.96, times: [0, 0.42, 1], ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Layer 2: Crisp high-contrast core beam */}
                <motion.path
                  d={d}
                  fill="none"
                  stroke={`url(#${gradId})`}
                  strokeWidth={3.4}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, pathOffset: 0, opacity: 0.95 }}
                  animate={{
                    pathLength: [0, 0.84, 0.08],
                    pathOffset: [0, 0.16, 1],
                    opacity: [0.95, 1, 0],
                  }}
                  transition={{ duration: 0.94, times: [0, 0.46, 1], ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Traveling comet halo gliding along the Bezier curve */}
                <motion.circle
                  r={10}
                  fill={cAccent}
                  filter={`url(#${orbGlowId})`}
                  initial={{ cx: from.x, cy: from.y, opacity: 0 }}
                  animate={{ cx: xs, cy: ys, opacity: [0, 0.72, 0.78, 0] }}
                  transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Traveling bright white-hot comet core */}
                <motion.circle
                  r={4.8}
                  fill="#ffffff"
                  stroke="#0284c7"
                  strokeWidth={1.6}
                  filter={`url(#${orbGlowId})`}
                  initial={{ cx: from.x, cy: from.y, opacity: 0 }}
                  animate={{ cx: xs, cy: ys, opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Origin dual concentric ripples */}
                <motion.circle
                  cx={from.x}
                  cy={from.y}
                  fill="none"
                  stroke={cStart}
                  strokeWidth={2.6}
                  initial={{ r: 6, opacity: 0.9 }}
                  animate={{ r: 46, opacity: 0 }}
                  transition={{ duration: 0.76, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.circle
                  cx={from.x}
                  cy={from.y}
                  fill="none"
                  stroke={cAccent}
                  strokeWidth={2.2}
                  initial={{ r: 4, opacity: 0 }}
                  animate={{ r: [4, 32], opacity: [0, 0.85, 0] }}
                  transition={{ delay: 0.08, duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.circle
                  cx={from.x}
                  cy={from.y}
                  fill="#ffffff"
                  stroke={cStart}
                  strokeWidth={2}
                  initial={{ r: 5, opacity: 0.95 }}
                  animate={{ r: [5, 8, 0], opacity: [0.95, 0.85, 0] }}
                  transition={{ duration: 0.52, ease: 'easeOut' }}
                />

                {/* Destination dual concentric landing ripples */}
                <motion.circle
                  cx={to.x}
                  cy={to.y}
                  fill="none"
                  stroke={cEnd}
                  strokeWidth={2.6}
                  initial={{ r: 6, opacity: 0 }}
                  animate={{ r: [6, 46], opacity: [0, 0.94, 0] }}
                  transition={{ delay: 0.3, duration: 0.66, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.circle
                  cx={to.x}
                  cy={to.y}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={2.6}
                  initial={{ r: 4, opacity: 0 }}
                  animate={{ r: [4, 32], opacity: [0, 0.9, 0] }}
                  transition={{ delay: 0.4, duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Destination crisp central arrival burst dot */}
                <motion.circle
                  cx={to.x}
                  cy={to.y}
                  fill="#0284c7"
                  filter={`url(#${orbGlowId})`}
                  initial={{ r: 0, opacity: 0 }}
                  animate={{ r: [0, 9, 0], opacity: [0, 0.96, 0] }}
                  transition={{ delay: 0.28, duration: 0.6, ease: 'easeOut' }}
                />
                <motion.circle
                  cx={to.x}
                  cy={to.y}
                  fill="#ffffff"
                  initial={{ r: 0, opacity: 0 }}
                  animate={{ r: [0, 4.5, 0], opacity: [0, 1, 0] }}
                  transition={{ delay: 0.28, duration: 0.52, ease: 'easeOut' }}
                />
              </motion.svg>
            );
          })()}
      </AnimatePresence>
    </div>
  );
}
