import React from 'react';
import { GlassButton, type GlassButtonProps } from './GlassButton';

export interface MagneticButtonProps extends GlassButtonProps {
  /** @deprecated Cursor attraction drift has been removed for stable hit targets. */
  strength?: number;
}

/**
 * Transitional compatibility re-export of `GlassButton`.
 * All callers get stable, drift-free tactile glass interactions immediately.
 */
export const MagneticButton = React.forwardRef<HTMLButtonElement, MagneticButtonProps>(
  ({ strength: _ignored, ...props }, ref) => <GlassButton ref={ref} {...props} />
);

MagneticButton.displayName = 'MagneticButton';
