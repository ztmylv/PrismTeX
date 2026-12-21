interface PrismLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Restrained monochrome geometric optical prism mark (16x16) + Inter wordmark.
 * Zero gradient box, zero glow, balanced precision typography.
 */
export function PrismLogo({ compact = false, className = '' }: PrismLogoProps) {
  return (
    <div className={`flex shrink-0 select-none items-center gap-2 text-[var(--text-primary)] ${className}`.trim()}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 opacity-90"
      >
        {/* Outer faceted prism silhouette */}
        <path
          d="M8 1.75L14 12.75H2L8 1.75Z"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        {/* Internal optical refraction axis */}
        <path
          d="M8 1.75L9.9 12.75"
          stroke="currentColor"
          strokeWidth="1"
          strokeOpacity="0.48"
          strokeLinecap="round"
        />
        {/* Incident light ray entering left facet */}
        <path
          d="M1.25 8.5L5.25 7.4L9.2 8.75L14.5 7.5"
          stroke="currentColor"
          strokeWidth="1"
          strokeOpacity="0.72"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {!compact && (
        <span className="text-[13px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
          PrismTeX
        </span>
      )}
    </div>
  );
}
