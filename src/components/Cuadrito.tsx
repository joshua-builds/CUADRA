interface CuadritoProps {
  /** What Cuadrito is doing. Only changes the expression, never the layout. */
  mood?: 'idle' | 'listening' | 'speaking';
  size?: number;
}

/**
 * Cuadrito, the turtle. Drawn inline so it needs no image file and works offline.
 * The shell is the brand square: "cuadra" means to square things up.
 */
export default function Cuadrito({ mood = 'idle', size = 120 }: CuadritoProps) {
  const mouth = mood === 'speaking' ? 'M44 66 Q50 74 56 66' : 'M45 67 Q50 71 55 67';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="Cuadrito"
      className={mood === 'listening' ? 'motion-safe:animate-pulse' : undefined}
    >
      <ellipse cx="50" cy="90" rx="30" ry="4" fill="rgb(24 22 32 / 0.12)" />
      <rect x="14" y="62" width="14" height="18" rx="6" fill="rgb(22 128 85)" />
      <rect x="72" y="62" width="14" height="18" rx="6" fill="rgb(22 128 85)" />
      <rect x="26" y="26" width="48" height="48" rx="14" fill="rgb(91 46 155)" />
      <rect x="34" y="34" width="32" height="32" rx="8" fill="none" stroke="white" strokeOpacity="0.55" strokeWidth="3" />
      <circle cx="50" cy="24" r="14" fill="rgb(22 128 85)" />
      <circle cx="45" cy="21" r="2.6" fill="white" />
      <circle cx="55" cy="21" r="2.6" fill="white" />
      <circle cx="45" cy="21.4" r="1.2" fill="rgb(24 22 32)" />
      <circle cx="55" cy="21.4" r="1.2" fill="rgb(24 22 32)" />
      <path d={mouth} transform="translate(0 -40)" fill="none" stroke="rgb(24 22 32)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
