import { cn } from "./cn";

/*
 * Eigene, leichte Blumen-/Blatt-Ornamente (SVG) im Stil der Einladungskarte:
 * zartrosa Blüten mit Salbeiblättern. Farben kommen aus den Tokens
 * (fill-blush, fill-sage …) – ein Farbwechsel in globals.css wirkt hier mit.
 * Alle Ornamente sind dekorativ (aria-hidden).
 */

/** Eine fünfblättrige Blüte, zentriert auf (x, y). */
function Blossom({ x, y, r = 1, rotate = 0 }: { x: number; y: number; r?: number; rotate?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${r})`}>
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          cx="0"
          cy="-5.6"
          rx="3.5"
          ry="5.6"
          transform={`rotate(${angle})`}
          className="fill-blush stroke-blush-deep"
          fillOpacity="0.9"
          strokeWidth="0.45"
        />
      ))}
      {[36, 108, 180, 252, 324].map((angle) => (
        <path key={angle} d="M0 -1.5 L0 -7" transform={`rotate(${angle - 36})`} className="stroke-blush-deep" strokeWidth="0.4" />
      ))}
      <circle r="1.7" className="fill-blush-deep" />
      {[0, 120, 240].map((angle) => (
        <circle key={angle} cx="0" cy="-1.1" r="0.45" transform={`rotate(${angle})`} className="fill-accent/80" />
      ))}
    </g>
  );
}

/** Spitzes Blatt; Basis bei (0,0), zeigt nach rechts, Länge ≈ 12. */
function Leaf({ x, y, rotate, s = 1, light = false }: { x: number; y: number; rotate: number; s?: number; light?: boolean }) {
  return (
    <path
      d="M0 0C3 -3.4 8 -3.6 12 0C8 3.6 3 3.4 0 0Z"
      transform={`translate(${x} ${y}) rotate(${rotate}) scale(${s})`}
      className={light ? "fill-sage-light" : "fill-sage"}
    />
  );
}

/** Schmaler Zweig mit Blüte in der Mitte – z. B. als Abschnittstrenner. */
export function FloralSprig({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 36"
      width="160"
      height="36"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("shrink-0 overflow-visible", className)}
    >
      <path d="M70 19C52 22 34 22 10 16" className="stroke-sage" strokeWidth="0.9" strokeLinecap="round" />
      <path d="M90 19C108 22 126 22 150 16" className="stroke-sage" strokeWidth="0.9" strokeLinecap="round" />
      <Leaf x={58} y={20.5} rotate={-160} />
      <Leaf x={46} y={21.5} rotate={165} light />
      <Leaf x={34} y={20.5} rotate={-150} s={0.9} />
      <Leaf x={23} y={19} rotate={170} s={0.8} light />
      <Leaf x={102} y={20.5} rotate={-20} />
      <Leaf x={114} y={21.5} rotate={15} light />
      <Leaf x={126} y={20.5} rotate={-30} s={0.9} />
      <Leaf x={137} y={19} rotate={10} s={0.8} light />
      <Blossom x={80} y={18} r={1.15} />
      <Blossom x={66} y={14} r={0.55} rotate={20} />
      <Blossom x={94} y={14} r={0.55} rotate={-15} />
    </svg>
  );
}

/** Kleines Bouquet – z. B. am unteren Rand des Torbogen-Fotos (ArchFrame). */
export function FloralBouquet({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 80"
      width="240"
      height="80"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("overflow-visible", className)}
    >
      <path d="M110 46C80 50 46 46 6 34" className="stroke-sage" strokeWidth="1" strokeLinecap="round" />
      <path d="M130 46C160 50 194 46 234 34" className="stroke-sage" strokeWidth="1" strokeLinecap="round" />
      <path d="M118 50C112 60 104 68 94 74M122 50C128 60 136 68 146 74" className="stroke-sage" strokeWidth="0.9" strokeLinecap="round" />
      <Leaf x={92} y={48} rotate={-165} s={1.5} />
      <Leaf x={70} y={47} rotate={160} s={1.4} light />
      <Leaf x={50} y={43} rotate={-155} s={1.3} />
      <Leaf x={30} y={38.5} rotate={165} s={1.1} light />
      <Leaf x={14} y={35} rotate={-150} s={0.9} />
      <Leaf x={148} y={48} rotate={-15} s={1.5} />
      <Leaf x={170} y={47} rotate={20} s={1.4} light />
      <Leaf x={190} y={43} rotate={-25} s={1.3} />
      <Leaf x={210} y={38.5} rotate={15} s={1.1} light />
      <Leaf x={226} y={35} rotate={-30} s={0.9} />
      <Leaf x={104} y={66} rotate={130} s={1.2} light />
      <Leaf x={136} y={66} rotate={50} s={1.2} light />
      <Blossom x={96} y={38} r={1.55} rotate={-12} />
      <Blossom x={144} y={38} r={1.55} rotate={14} />
      <Blossom x={120} y={44} r={2} />
      <Blossom x={76} y={36} r={0.9} rotate={30} />
      <Blossom x={164} y={36} r={0.9} rotate={-25} />
      <Blossom x={108} y={60} r={0.75} rotate={10} />
      <Blossom x={132} y={60} r={0.75} rotate={-10} />
    </svg>
  );
}
