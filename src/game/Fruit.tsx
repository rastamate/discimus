import type { ReactNode } from "react";
import type { Special } from "./engine";

/**
 * Eigene Frucht-Grafiken (SVG, viewBox 40×40) im glänzenden Bonbon-Stil: Verlauf von hell nach satt,
 * dunkler Rand, grosses Glanzlicht. Reihenfolge wie FRUITS in shared/game-levels.ts.
 * Die Verläufe haben feste IDs; gleiche Definitionen in mehreren SVGs sind unproblematisch.
 */
const PAL: [light: string, mid: string, dark: string][] = [
  ["#ff9aa8", "#f0143c", "#8e0020"], // Kirsche
  ["#fff7b0", "#ffd000", "#b87a00"], // Zitrone
  ["#e2b6ff", "#8d2fe6", "#46108a"], // Traube
  ["#dcff96", "#5cc22e", "#276e0f"], // Birne
  ["#a8d6ff", "#2f6bff", "#102c8a"], // Heidelbeere
  ["#ffd596", "#ff8400", "#a84200"], // Orange
  ["#fff8b8", "#ffcf1a", "#c98200"], // Sternfrucht
];
const LEAF = ["#a6f06a", "#3fae2a", "#1f6a12"];

function Defs() {
  return (
    <defs>
      {PAL.map(([l, m, d], i) => (
        <radialGradient key={i} id={`frg${i}`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor={l} />
          <stop offset="0.45" stopColor={m} />
          <stop offset="1" stopColor={d} />
        </radialGradient>
      ))}
      <radialGradient id="frleaf" cx="30%" cy="30%" r="80%">
        <stop offset="0" stopColor={LEAF[0]} />
        <stop offset="0.6" stopColor={LEAF[1]} />
        <stop offset="1" stopColor={LEAF[2]} />
      </radialGradient>
      <linearGradient id="frshine" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
        <stop offset="1" stopColor="#fff" stopOpacity="0.1" />
      </linearGradient>
    </defs>
  );
}

const fill = (i: number) => `url(#frg${i})`;
const rim = (i: number) => PAL[i][2];
/** Glanzlicht: grosse Ellipse oben links, kleiner Punkt daneben. */
const shine = (x: number, y: number, rx: number, ry: number, rot = -30) => (
  <g>
    <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="url(#frshine)" transform={`rotate(${rot} ${x} ${y})`} />
    <circle cx={x + rx * 1.1} cy={y + ry * 1.6} r={Math.max(1, rx * 0.22)} fill="#fff" opacity="0.8" />
  </g>
);
const stem = (d: string) => <path d={d} stroke="#6b4a1f" strokeWidth="2.4" fill="none" strokeLinecap="round" />;
const leaf = (d: string) => <path d={d} fill="url(#frleaf)" stroke={LEAF[2]} strokeWidth="0.9" />;

const FRUIT: ReactNode[] = [
  // Kirsche
  <g key="0">
    {stem("M21 5c-2 6-5 11-9 17M21 5c1 6 3 10 7 15")}
    {leaf("M21 5c4-3.5 10-2.5 12 1-4.5 2.5-9 2.3-12-1z")}
    <circle cx="12" cy="27" r="9" fill={fill(0)} stroke={rim(0)} strokeWidth="1.3" />
    <circle cx="28.5" cy="25" r="9" fill={fill(0)} stroke={rim(0)} strokeWidth="1.3" />
    {shine(9, 23, 3.4, 2)}
    {shine(25.5, 21, 3.4, 2)}
  </g>,
  // Zitrone
  <g key="1">
    <path d="M4.5 24c0-8 7-15 15.5-15 2.5-3 7-3 8.5 0 5 2.5 8 7.5 8 12 0 8-7 15-15.5 15-2.5 3-7 3-8.5 0-5-2.5-8-7.5-8-12z" fill={fill(1)} stroke={rim(1)} strokeWidth="1.3" transform="rotate(-20 20 21)" />
    {shine(13, 15, 5, 2.6)}
  </g>,
  // Traube
  <g key="2">
    {stem("M20 3v7")}
    {leaf("M20 7c3.5-3.5 9-3.5 11 0-3.5 2.5-8 2.5-11 0z")}
    {[[13, 14], [20, 13.5], [27, 14], [16.5, 21], [23.5, 21], [13, 28], [27, 28], [20, 28], [20, 34.5]].map(([x, y], i) => (
      <g key={i}>
        <circle cx={x} cy={y} r="5.3" fill={fill(2)} stroke={rim(2)} strokeWidth="1" />
        <circle cx={x - 1.8} cy={y - 1.9} r="1.5" fill="#fff" opacity="0.75" />
      </g>
    ))}
  </g>,
  // Birne
  <g key="3">
    <path d="M20 8c3.2 0 4.8 4 4.8 7 0 3 8.2 6 8.2 14 0 6.3-5.8 9.5-13 9.5S7 35.3 7 29c0-8 8.2-11 8.2-14 0-3 1.6-7 4.8-7z" fill={fill(3)} stroke={rim(3)} strokeWidth="1.3" />
    {stem("M20 9V3")}
    {leaf("M21 6c3.5-2.5 8-1.5 9 1-3.5 2.5-7 1.5-9-1z")}
    {shine(13.5, 25, 3.2, 5, 10)}
  </g>,
  // Heidelbeere
  <g key="4">
    <circle cx="20" cy="21.5" r="14.5" fill={fill(4)} stroke={rim(4)} strokeWidth="1.3" />
    <path d="M15.5 10.5l4.5 3.2 4.5-3.2-1 4.6h-7z" fill={rim(4)} />
    {shine(12.5, 17, 4.6, 2.8)}
  </g>,
  // Orange
  <g key="5">
    <circle cx="20" cy="22" r="14.5" fill={fill(5)} stroke={rim(5)} strokeWidth="1.3" />
    {leaf("M20 8c2.2-3.5 8-4.5 10-2-2.2 3.5-7 3.5-10 2z")}
    {[[15, 27], [26, 29], [28, 20], [19, 33], [23, 24]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.9" fill={rim(5)} opacity="0.5" />)}
    {shine(12.5, 16.5, 4.6, 2.8)}
  </g>,
];

const STAR = (
  <g>
    <path d="M20 2.5l5 11 12 1.2-9 8 2.7 11.8L20 28.4l-10.7 6.1L12 22.7l-9-8 12-1.2z" fill={fill(6)} stroke={rim(6)} strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M20 8v18M9.5 15.5l10.5 10 10.5-10" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.2" fill="none" />
    {shine(15, 12, 3.6, 2.2)}
    <path className="fr-sparkle" d="M33 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#fff" />
  </g>
);

/** Gestreifte Sonderfrucht: leuchtender Ring und Doppelpfeil (↔ Reihe, ↕ Spalte). */
function StripedBadge({ dir }: { dir: "row" | "col" }) {
  return (
    <g>
      <circle cx="20" cy="21" r="18" fill="none" stroke="#fff" strokeWidth="2.2" strokeDasharray="4 3" opacity="0.95" />
      <g transform={dir === "col" ? "rotate(90 20 21)" : undefined}>
        <path d="M6 21h28M6 21l5-4.5M6 21l5 4.5M34 21l-5-4.5M34 21l-5 4.5" stroke="#2d2a36" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.55" />
        <path d="M6 21h28M6 21l5-4.5M6 21l5 4.5M34 21l-5-4.5M34 21l-5 4.5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </g>
    </g>
  );
}

export function Fruit({ k, s, size = 40 }: { k: number; s?: Special; size?: number | string }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" className={"fruit-svg" + (s ? ` sp-${s}` : "")}>
      <Defs />
      {s === "star" ? STAR : FRUIT[k] ?? FRUIT[0]}
      {(s === "row" || s === "col") && <StripedBadge dir={s} />}
    </svg>
  );
}
