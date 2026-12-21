import React, { useCallback } from 'react';
import { motion } from 'motion/react';
import { MOTION_TOKENS } from '../../styles/tokens';

export interface GlassButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onDrag'> {
  active?: boolean;
  variant?: 'ghost' | 'pill' | 'primary' | 'subtle';
  size?: 'xs' | 'sm' | 'md' | 'icon';
  sheen?: boolean;
  children: React.ReactNode;
}

/**
 * Tactile Liquid Glass button with a 100% stable hit area (zero cursor-chasing drift).
 * Provides whisper-soft pointer specular sheen, restrained 140ms hover transitions,
 * and crisp 0.98 press feedback.
 */
export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  (
    {
      active = false,
      variant = 'ghost',
      size,
      sheen = true,
      className = '',
      children,
      onMouseMove,
      disabled,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const handleMouseMove = useCallback(
      (e: React.MouseEvent<HTMLButtonElement>) => {
        if (sheen && !disabled) {
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
          e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
        }
        onMouseMove?.(e);
      },
      [sheen, disabled, onMouseMove]
    );

    const sizeCls =
      size === 'xs'
        ? 'h-6 px-2 text-[11px] gap-1'
        : size === 'sm'
          ? 'h-7 px-2.5 text-[11px] gap-1.5'
          : size === 'md'
            ? 'h-8 px-3 text-xs gap-1.5'
            : size === 'icon'
              ? 'h-7 w-7'
              : '';

    let stateCls = '';
    if (variant === 'primary') {
      stateCls =
        'border border-[var(--glass-border-strong)] bg-[var(--accent)] text-white shadow-[0_1px_2px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-105';
    } else if (active) {
      stateCls =
        'border border-[var(--glass-border-strong)] bg-[var(--glass-bg-active)] text-[var(--text-primary)] shadow-[inset_0_1px_0_var(--glass-rim-top)]';
    } else if (variant === 'pill') {
      stateCls =
        'liquid-glass-control text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]';
    } else if (variant === 'subtle') {
      stateCls =
        'border border-[var(--glass-border)] bg-[var(--glass-bg-pill)] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]';
    } else {
      stateCls =
        'border border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[var(--glass-bg-pill-hover)] hover:text-[var(--text-primary)]';
    }

    return (
      <motion.button
        ref={ref}
        type={type}
        disabled={disabled}
        whileTap={disabled ? undefined : { scale: MOTION_TOKENS.buttonPress.scale }}
        transition={{ duration: MOTION_TOKENS.buttonPress.duration, ease: [0.22, 1, 0.36, 1] }}
        onMouseMove={handleMouseMove}
        className={`app-no-drag relative inline-flex cursor-pointer select-none items-center justify-center overflow-hidden rounded-full font-medium transition-[background-color,border-color,color,opacity] duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-45 ${
          sheen ? 'liquid-sheen' : ''
        } ${sizeCls} ${stateCls} ${className}`.trim()}
        {...(rest as any)}
      >
        {children}
      </motion.button>
    );
  }
);

GlassButton.displayName = 'GlassButton';
