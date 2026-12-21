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

/**
 * Animated SyncTeX Cross-Pane Light Beam traveling along a smooth Bezier arc
 * between the clicked PDF element and target LaTeX line (or vice versa),
 * accented by liquid ripple pulses at both endpoints.
 */
export function SyncBeamOverlay({ beam }: SyncBeamOverlayProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden">
      <AnimatePresence>
        {beam && (() => {
          const { from, to, direction, id } = beam;
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const curveLift = Math.min(Math.max(Math.abs(dx) * 0.22, 42), 140) * (dy >= 0 ? -1 : 1);
          const cp1x = from.x + dx * 0.32;
          const cp1y = from.y + curveLift;
          const cp2x = from.x + dx * 0.68;
          const cp2y = to.y + curveLift * 0.6;
          const d = `M ${from.x} ${from.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${to.x} ${to.y}`;
          const gradId = `sync-beam-grad-${id}`;
          const glowId = `sync-beam-glow-${id}`;
          const cStart = direction === 'pdf-to-code' ? '#a78bfa' : '#38bdf8';
          const cEnd = direction === 'pdf-to-code' ? '#38bdf8' : '#34d399';

          return (
            <motion.svg
              key={id}
              className="h-full w-full"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28 }}
            >
              <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={cStart} stopOpacity="0.95" />
                  <stop offset="50%" stopColor="#ffffff" stopOpacity="1" />
                  <stop offset="100%" stopColor={cEnd} stopOpacity="0.95" />
                </linearGradient>
                <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Soft glow trail */}
              <motion.path
                d={d}
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth={6}
                strokeLinecap="round"
                opacity={0.45}
                filter={`url(#${glowId})`}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: [0, 1, 1], opacity: [0.2, 0.55, 0] }}
                transition={{ duration: 0.85, times: [0, 0.45, 1], ease: [0.22, 1, 0.36, 1] }}
              />

              {/* Crisp luminous core beam */}
              <motion.path
                d={d}
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth={2.4}
                strokeLinecap="round"
                initial={{ pathLength: 0, pathOffset: 0, opacity: 1 }}
                animate={{ pathLength: [0, 0.85, 0.05], pathOffset: [0, 0.15, 1], opacity: [0.95, 1, 0] }}
                transition={{ duration: 0.82, times: [0, 0.5, 1], ease: [0.22, 1, 0.36, 1] }}
              />

              {/* Source ripple */}
              <motion.circle
                cx={from.x}
                cy={from.y}
                fill="none"
                stroke={cStart}
                strokeWidth={2}
                initial={{ r: 4, opacity: 0.95 }}
                animate={{ r: 30, opacity: 0 }}
                transition={{ duration: 0.65, ease: 'easeOut' }}
              />
              <motion.circle
                cx={from.x}
                cy={from.y}
                r={4}
                fill={cStart}
                initial={{ scale: 1, opacity: 1 }}
                animate={{ scale: 0.2, opacity: 0 }}
                transition={{ duration: 0.6 }}
              />

              {/* Target landing ripple (delayed to match beam arrival) */}
              <motion.circle
                cx={to.x}
                cy={to.y}
                fill="none"
                stroke={cEnd}
                strokeWidth={2.2}
                initial={{ r: 3, opacity: 0 }}
                animate={{ r: [3, 38], opacity: [0, 0.95, 0] }}
                transition={{ delay: 0.28, duration: 0.65, ease: 'easeOut' }}
              />
              <motion.circle
                cx={to.x}
                cy={to.y}
                fill={cEnd}
                initial={{ r: 0, opacity: 0 }}
                animate={{ r: [0, 7, 0], opacity: [0, 1, 0] }}
                transition={{ delay: 0.25, duration: 0.58 }}
              />
            </motion.svg>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
