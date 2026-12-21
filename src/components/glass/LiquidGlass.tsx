import React, { useCallback } from 'react';

interface LiquidGlassProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'panel' | 'elevated' | 'pill' | 'subtle';
  refractive?: boolean;
  sheen?: boolean;
  children: React.ReactNode;
}

export const LiquidGlass = React.forwardRef<HTMLDivElement, LiquidGlassProps>(
  ({ variant = 'panel', refractive = false, sheen = true, className = '', onMouseMove, children, ...rest }, ref) => {
    const handleMove = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        if (sheen) {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          e.currentTarget.style.setProperty('--mx', `${x}px`);
          e.currentTarget.style.setProperty('--my', `${y}px`);
        }
        onMouseMove?.(e);
      },
      [sheen, onMouseMove]
    );

    const variantCls =
      variant === 'elevated'
        ? 'liquid-glass-elevated'
        : variant === 'pill'
          ? 'liquid-glass-pill'
          : variant === 'subtle'
            ? 'bg-[var(--glass-bg-pill)] border border-[var(--glass-border)] backdrop-blur-xl'
            : 'liquid-glass';

    return (
      <div
        ref={ref}
        onMouseMove={handleMove}
        className={`${variantCls} ${refractive ? 'liquid-glass-refractive' : ''} ${sheen ? 'liquid-sheen' : ''} ${className}`}
        {...rest}
      >
        {children}
      </div>
    );
  }
);

LiquidGlass.displayName = 'LiquidGlass';
