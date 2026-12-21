interface BorderBeamProps {
  active: boolean;
  borderRadius?: number;
  thickness?: number;
}

/**
 * Magic UI-inspired iridescent BorderBeam light sweep that glides smoothly
 * around a Liquid Glass frame during active LaTeX compilation.
 */
export function BorderBeam({ active, borderRadius = 18, thickness = 2 }: BorderBeamProps) {
  if (!active) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden transition-opacity duration-300"
      style={{
        borderRadius,
        padding: thickness,
        WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
        WebkitMaskComposite: 'xor',
        maskComposite: 'exclude',
      }}
    >
      <div
        className="prism-border-beam-spinner absolute left-1/2 top-1/2 h-[220%] w-[220%]"
        style={{
          background:
            'conic-gradient(from 0deg, transparent 0deg, transparent 220deg, rgba(56,189,248,0.95) 280deg, rgba(167,139,250,0.95) 320deg, rgba(52,211,153,0.9) 345deg, transparent 360deg)',
        }}
      />
    </div>
  );
}
