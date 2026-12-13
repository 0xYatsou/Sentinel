interface RadarMarkProps {
  size?: number;
  className?: string;
}

/**
 * Symbole SENTINEL : radar minimaliste (cercle, balayage, écho).
 * Tracés épais et peu nombreux pour rester lisible à 16 px.
 */
export function RadarMark({ size = 24, className }: RadarMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path d="M16 16 L16 5 A11 11 0 0 1 25.5 10.5 Z" fill="currentColor" fillOpacity="0.35" />
      <line
        x1="16"
        y1="16"
        x2="25.5"
        y2="10.5"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.4" fill="currentColor" />
      <circle cx="11" cy="21" r="1.8" className="fill-text" />
    </svg>
  );
}
