import React, { useRef } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

interface MagneticButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onDrag'> {
  strength?: number;
  active?: boolean;
  children: React.ReactNode;
}

/**
 * React Bits-inspired magnetic spring button with gentle cursor attraction
 * and crisp tactile glass press physics.
 */
export function MagneticButton({
  strength = 0.22,
  active = false,
  className = '',
  children,
  onMouseMove,
  onMouseLeave,
  ...rest
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 360, damping: 24, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 360, damping: 24, mass: 0.4 });

  return (
    <motion.button
      ref={ref}
      style={{ x: sx, y: sy }}
      whileTap={{ scale: 0.94 }}
      onMouseMove={(e) => {
        const el = ref.current;
        if (el) {
          const r = el.getBoundingClientRect();
          const dx = e.clientX - (r.left + r.width / 2);
          const dy = e.clientY - (r.top + r.height / 2);
          x.set(dx * strength);
          y.set(dy * strength);
          el.style.setProperty('--mx', `${e.clientX - r.left}px`);
          el.style.setProperty('--my', `${e.clientY - r.top}px`);
        }
        onMouseMove?.(e);
      }}
      onMouseLeave={(e) => {
        x.set(0);
        y.set(0);
        onMouseLeave?.(e);
      }}
      className={`app-no-drag liquid-sheen relative inline-flex cursor-pointer items-center justify-center overflow-hidden rounded-full transition-colors ${
        active
          ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)] shadow-[0_0_20px_var(--accent-glow)]'
          : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]'
      } ${className}`}
      {...(rest as any)}
    >
      {children}
    </motion.button>
  );
}
