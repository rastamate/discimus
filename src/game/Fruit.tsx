import type { ReactNode } from "react";
import type { Special } from "./engine";

/** Eigene Frucht-Grafiken (SVG, viewBox 40×40). Reihenfolge wie FRUITS in shared/game-levels.ts. */
const SHINE = <ellipse cx="0" cy="0" rx="2.6" ry="1.6" fill="#fff" opacity="0.75" />;
const at = (x: number, y: number, r = -30) => <g transform={`translate(${x} ${y}) rotate(${r})`}>{SHINE}</g>;

const FRUIT: ReactNode[] = [
  // Kirsche
  <g key="0">
    <path d="M21 5c-2 6-5 11-9 17M21 5c1 6 3 10 7 15" stroke="#5a7d2a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    <path d="M21 5c4-3 9-2 11 1-4 2-8 2-11-1z" fill="#6cc04a" />
    <circle cx="12" cy="27" r="8.5" fill="#e0284a" />
    <circle cx="28" cy="25" r="8.5" fill="#f03a58" />
    {at(9, 23)}
    {at(25, 21)}
  </g>,
  // Zitrone
  <g key="1">
    <g transform="rotate(-25 20 21)">
      <ellipse cx="20" cy="21" rx="14.5" ry="11" fill="#ffd23f" />
      <ellipse cx="5.5" cy="21" rx="2.6" ry="2" fill="#ffc21a" />
      <ellipse cx="34.5" cy="21" rx="2.6" ry="2" fill="#ffc21a" />
    </g>
    {at(14, 15)}
  </g>,
  // Traube
  <g key="2">
    <path d="M20 4v6" stroke="#5a7d2a" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M20 7c3-3 8-3 10 0-3 2-7 2-10 0z" fill="#6cc04a" />
    {[[13, 14], [20, 14], [27, 14], [16.5, 21], [23.5, 21], [13, 28], [27, 28], [20, 28], [20, 34.5]].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r="5" fill={i % 2 ? "#7a3fc9" : "#8f52dd"} />
    ))}
    {at(11.5, 12)}
  </g>,
  // Birne
  <g key="3">
    <path d="M20 8c3 0 4.5 4 4.5 7 0 3 8 6 8 14 0 6-5.5 9-12.5 9S7.5 35 7.5 29c0-8 8-11 8-14 0-3 1.5-7 4.5-7z" fill="#6cc04a" />
    <path d="M20 9V3" stroke="#7a5a2a" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M21 6c3-2 7-1 8 1-3 2-6 1-8-1z" fill="#3f9a3a" />
    {at(14, 24)}
  </g>,
  // Heidelbeere
  <g key="4">
    <circle cx="20" cy="21" r="14" fill="#3f6fe0" />
    <path d="M16 11l4 3 4-3-1 4h-6z" fill="#27418f" />
    {at(13, 16)}
  </g>,
  // Orange
  <g key="5">
    <circle cx="20" cy="22" r="14" fill="#ff8a1f" />
    <path d="M20 8c2-3 7-4 9-2-2 3-6 3-9 2z" fill="#3f9a3a" />
    {[[14, 26], [25, 28], [27, 19], [18, 32]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.9" fill="#e06d0a" />)}
    {at(13, 16)}
  </g>,
];

/** Sternfrucht (Sonderfrucht). */
const STAR = (
  <g>
    <path d="M20 3l4.6 10.6 11.4 1-8.6 7.6 2.6 11.3L20 27.6l-10 5.9 2.6-11.3L4 14.6l11.4-1z" fill="#ffd23f" stroke="#e0a100" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M20 8v17M9 15.5l11 9.5 11-9.5" stroke="#f0b400" strokeWidth="1.2" fill="none" />
    {at(15, 14)}
  </g>
);

export function Fruit({ k, s, size = 40 }: { k: number; s?: Special; size?: number | string }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" className="fruit-svg">
      {s === "star" ? STAR : FRUIT[k] ?? FRUIT[0]}
      {(s === "row" || s === "col") && (
        <g transform={s === "col" ? "rotate(90 20 21)" : undefined} stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.9">
          <path d="M7 16h26M5 21h30M7 26h26" />
        </g>
      )}
    </svg>
  );
}
