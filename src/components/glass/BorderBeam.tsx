interface BorderBeamProps {
  active: boolean;
  borderRadius?: number;
  thickness?: number;
}

/**
 * Restrained, thin optical perimeter shimmer gliding smoothly along a glass frame
 * during active LaTeX compilation (zero rainbow neon).
 */
export function BorderBeam({ active, borderRadius = 18, thickness = 1.25 }: BorderBeamProps) {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden transition-opacity duration-300"
      style={{
        borderRadius,
        padding: thickness,
        mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
        WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
        maskComposite: 'exclude',
        WebkitMaskComposite: 'xor',
      }}
    >
      <div
        className="prism-border-beam-spinner absolute left-1/2 top-1/2 h-[220%] w-[220%]"
        style={{
          background:
            'conic-gradient(from 0deg, transparent 0deg, transparent 245deg, rgba(148, 197, 255, 0.35) 285deg, rgba(255, 255, 255, 0.78) 318deg, rgba(148, 197, 255, 0.32) 342deg, transparent 360deg)',
        }}
      />
    </div>
  );
}
