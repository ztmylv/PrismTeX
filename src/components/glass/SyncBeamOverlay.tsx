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
 * Refined optical Bezier light arc connecting bidirectional SyncTeX endpoints
 * with restrained silver-sapphire luminescence and clean dissipation.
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
            const curveLift = Math.min(Math.max(Math.abs(dx) * 0.18, 36), 116) * (dy >= 0 ? -1 : 1);
            const cp1x = from.x + dx * 0.34;
            const cp1y = from.y + curveLift;
            const cp2x = from.x + dx * 0.66;
            const cp2y = to.y + curveLift * 0.55;
            const d = `M ${from.x} ${from.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${to.x} ${to.y}`;
            const gradId = `sync-beam-grad-${id}`;
            const blurId = `sync-beam-soft-${id}`;

            // Restrained optical spectrum (cool sapphire & silver-ice, zero neon clash)
            const cStart = direction === 'pdf-to-code' ? '#93c5fd' : '#60a5fa';
            const cEnd = direction === 'pdf-to-code' ? '#60a5fa' : '#93c5fd';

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
                  <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor={cStart} stopOpacity="0.82" />
                    <stop offset="50%" stopColor="#f8fafc" stopOpacity="0.95" />
                    <stop offset="100%" stopColor={cEnd} stopOpacity="0.82" />
                  </linearGradient>
                  <filter id={blurId} x="-15%" y="-15%" width="130%" height="130%">
                    <feGaussianBlur stdDeviation="2.5" result="soft" />
                    <feMerge>
                      <feMergeNode in="soft" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Subtle diffused optical aura */}
                <motion.path
                  d={d}
                  fill="none"
                  stroke={`url(#${gradId})`}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  filter={`url(#${blurId})`}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: [0, 1, 1], opacity: [0.12, 0.34, 0] }}
                  transition={{ duration: 0.72, times: [0, 0.44, 1], ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Crisp hairline traveling filament */}
                <motion.path
                  d={d}
                  fill="none"
                  stroke={`url(#${gradId})`}
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, pathOffset: 0, opacity: 0.9 }}
                  animate={{
                    pathLength: [0, 0.72, 0.04],
                    pathOffset: [0, 0.24, 1],
                    opacity: [0.85, 0.95, 0],
                  }}
                  transition={{ duration: 0.7, times: [0, 0.48, 1], ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Origin soft ripple */}
                <motion.circle
                  cx={from.x}
                  cy={from.y}
                  fill="none"
                  stroke={cStart}
                  strokeWidth={1.25}
                  initial={{ r: 3, opacity: 0.7 }}
                  animate={{ r: 22, opacity: 0 }}
                  transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.circle
                  cx={from.x}
                  cy={from.y}
                  r={2.5}
                  fill={cStart}
                  initial={{ scale: 1, opacity: 0.85 }}
                  animate={{ scale: 0.3, opacity: 0 }}
                  transition={{ duration: 0.48, ease: 'easeOut' }}
                />

                {/* Destination landing ripple */}
                <motion.circle
                  cx={to.x}
                  cy={to.y}
                  fill="none"
                  stroke={cEnd}
                  strokeWidth={1.4}
                  initial={{ r: 3, opacity: 0 }}
                  animate={{ r: [3, 28], opacity: [0, 0.72, 0] }}
                  transition={{ delay: 0.24, duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.circle
                  cx={to.x}
                  cy={to.y}
                  fill={cEnd}
                  initial={{ r: 0, opacity: 0 }}
                  animate={{ r: [0, 4.5, 0], opacity: [0, 0.85, 0] }}
                  transition={{ delay: 0.22, duration: 0.5, ease: 'easeOut' }}
                />
              </motion.svg>
            );
          })()}
      </AnimatePresence>
    </div>
  );
}
