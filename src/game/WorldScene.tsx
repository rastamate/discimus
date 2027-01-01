import { memo, type ReactNode } from "react";
import { worldName } from "../../shared/game-levels";

/*
 * Hintergrund-Landschaften der Fructus-Welten: eigene SVG-Szenen in Ebenen (Himmel, Ferne, Mitte, Vordergrund).
 * Bewusst flach und poppig wie die Früchte. viewBox 800×300, „slice“ füllt jede Kachelgrösse.
 */

/** Deterministischer Zufall (gleiche Sterne bei jedem Aufbau). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const Sky = ({ id, top, bottom }: { id: string; top: string; bottom: string }) => (
  <>
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={top} />
        <stop offset="1" stopColor={bottom} />
      </linearGradient>
    </defs>
    <rect width="800" height="300" fill={`url(#${id})`} />
  </>
);

const Stars = ({ n, seed, maxY = 200, color = "#fff" }: { n: number; seed: number; maxY?: number; color?: string }) => {
  const r = rng(seed);
  return (
    <g fill={color}>
      {Array.from({ length: n }, (_, i) => {
        const x = r() * 800, y = r() * maxY, s = 0.6 + r() * 1.8;
        return <circle key={i} cx={x} cy={y} r={s} opacity={0.5 + r() * 0.5} />;
      })}
    </g>
  );
};

const Sun = ({ x, y, r, color, glow }: { x: number; y: number; r: number; color: string; glow: string }) => (
  <g>
    <circle cx={x} cy={y} r={r * 2.1} fill={glow} opacity="0.25" />
    <circle cx={x} cy={y} r={r * 1.45} fill={glow} opacity="0.35" />
    <circle cx={x} cy={y} r={r} fill={color} />
  </g>
);

const Cloud = ({ x, y, s = 1, o = 0.9 }: { x: number; y: number; s?: number; o?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill="#fff" opacity={o}>
    <ellipse cx="0" cy="10" rx="46" ry="14" />
    <circle cx="-18" cy="2" r="16" />
    <circle cx="6" cy="-4" r="21" />
    <circle cx="28" cy="4" r="14" />
  </g>
);

const Pine = ({ x, y, h, c }: { x: number; y: number; h: number; c: string }) => (
  <g fill={c}>
    <polygon points={`${x},${y - h} ${x - h * 0.32},${y - h * 0.45} ${x + h * 0.32},${y - h * 0.45}`} />
    <polygon points={`${x},${y - h * 0.75} ${x - h * 0.42},${y - h * 0.12} ${x + h * 0.42},${y - h * 0.12}`} />
    <rect x={x - h * 0.05} y={y - h * 0.14} width={h * 0.1} height={h * 0.14} fill="#3b2a1a" />
  </g>
);

const FruitTree = ({ x, y, s, fruit }: { x: number; y: number; s: number; fruit: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-4" y="-28" width="8" height="30" rx="3" fill="#7a4a24" />
    <circle cx="0" cy="-44" r="26" fill="#2f9e44" />
    <circle cx="-14" cy="-36" r="16" fill="#37b24d" />
    <circle cx="14" cy="-38" r="17" fill="#2b8a3e" />
    <circle cx="-8" cy="-52" r="4.5" fill={fruit} />
    <circle cx="10" cy="-46" r="4.5" fill={fruit} />
    <circle cx="-15" cy="-34" r="4" fill={fruit} />
    <circle cx="6" cy="-30" r="4" fill={fruit} />
  </g>
);

const Palm = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0 0 C 4 -30, 10 -55, 22 -78" stroke="#8a5a2b" strokeWidth="7" fill="none" strokeLinecap="round" />
    <g fill="#2b9348">
      <path d="M22 -78 C 0 -92, -26 -84, -36 -66 C -14 -76, 4 -76, 22 -78 Z" />
      <path d="M22 -78 C 40 -96, 66 -90, 74 -72 C 54 -82, 38 -80, 22 -78 Z" />
      <path d="M22 -78 C 14 -60, 2 -46, -10 -40 C 4 -56, 12 -66, 22 -78 Z" />
      <path d="M22 -78 C 38 -64, 48 -48, 52 -36 C 40 -52, 30 -64, 22 -78 Z" />
    </g>
    <circle cx="20" cy="-74" r="4" fill="#6b4226" />
    <circle cx="27" cy="-73" r="4" fill="#6b4226" />
  </g>
);

const Cactus = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill="#2f9e44" stroke="#237a35" strokeWidth="2">
    <rect x="-7" y="-60" width="14" height="60" rx="7" />
    <path d="M-7 -30 h-10 a6 6 0 0 1 -6 -6 v-14 a5 5 0 0 1 10 0 v10 h6" />
    <path d="M7 -38 h10 a6 6 0 0 0 6 -6 v-10 a5 5 0 0 0 -10 0 v6 h-6" />
  </g>
);

const SCENES: Record<string, () => ReactNode> = {
  Hortus: () => (
    <>
      <Sky id="sk-hortus" top="#7cc8ff" bottom="#fff1b8" />
      <Sun x={660} y={70} r={34} color="#ffd43b" glow="#fff3bf" />
      <Cloud x={170} y={60} s={1.1} />
      <Cloud x={430} y={40} s={0.7} o={0.75} />
      <path d="M0 190 Q 150 130 320 180 T 800 160 V300 H0 Z" fill="#8ce99a" />
      <path d="M0 230 Q 200 180 420 225 T 800 210 V300 H0 Z" fill="#51cf66" />
      {[80, 200, 330, 470, 600, 720].map((x, i) => <FruitTree key={x} x={x} y={i % 2 ? 222 : 232} s={0.85 + (i % 3) * 0.1} fruit={["#fa5252", "#fcc419", "#f76707"][i % 3]} />)}
      <path d="M0 265 Q 250 245 480 268 T 800 262 V300 H0 Z" fill="#2f9e44" />
      <g stroke="#f8f0e3" strokeWidth="4" opacity="0.9">
        {Array.from({ length: 21 }, (_, i) => <line key={i} x1={i * 40} y1={262} x2={i * 40} y2={286} />)}
        <line x1="0" y1="270" x2="800" y2="270" />
      </g>
    </>
  ),
  Silva: () => (
    <>
      <Sky id="sk-silva" top="#1d5c63" bottom="#a9e5bb" />
      <Sun x={580} y={90} r={26} color="#fff3bf" glow="#e6fcf5" />
      {Array.from({ length: 16 }, (_, i) => <Pine key={`a${i}`} x={i * 55 + 10} y={200} h={90 + (i % 3) * 18} c="#2b6e5a" />)}
      {Array.from({ length: 12 }, (_, i) => <Pine key={`b${i}`} x={i * 72 + 35} y={250} h={120 + (i % 4) * 16} c="#1b4d3e" />)}
      <path d="M0 250 Q 400 232 800 252 V300 H0 Z" fill="#143d2f" />
      {Array.from({ length: 9 }, (_, i) => <Pine key={`c${i}`} x={i * 100 + 5} y={300} h={150 + (i % 2) * 30} c="#0d2b21" />)}
      <g>
        <rect x="186" y="272" width="6" height="14" fill="#f8f0e3" />
        <ellipse cx="189" cy="272" rx="14" ry="8" fill="#e03131" />
        <circle cx="184" cy="270" r="2" fill="#fff" /><circle cx="194" cy="271" r="1.6" fill="#fff" />
      </g>
    </>
  ),
  Mare: () => (
    <>
      <Sky id="sk-mare" top="#4dabf7" bottom="#d0ebff" />
      <Sun x={150} y={80} r={30} color="#ffe066" glow="#fff9db" />
      <Cloud x={520} y={70} s={0.9} />
      <path d="M600 178 Q 650 140 700 178 Z" fill="#69db7c" />
      <rect x="0" y="176" width="800" height="124" fill="#1c7ed6" />
      <g fill="none" strokeLinecap="round">
        {[196, 222, 250, 280].map((y, k) => (
          <path key={y} d={`M-20 ${y} ${Array.from({ length: 12 }, (_, i) => `q 18 -10 36 0 t 36 0`).join(" ")}`} stroke={["#74c0fc", "#4dabf7", "#339af0", "#a5d8ff"][k]} strokeWidth={4 + k} opacity="0.8" transform={`translate(${(k * 23) % 40} 0)`} />
        ))}
      </g>
      <g transform="translate(330 186)">
        <path d="M-40 0 H40 L28 16 H-28 Z" fill="#e8590c" />
        <path d="M0 -4 V-70 L36 -8 Z" fill="#fff" />
        <path d="M-4 -8 V-56 L-30 -8 Z" fill="#ffe3e3" />
      </g>
    </>
  ),
  Mons: () => (
    <>
      <Sky id="sk-mons" top="#ff922b" bottom="#ffe8cc" />
      <Sun x={400} y={150} r={40} color="#fff4e6" glow="#ffd8a8" />
      <path d="M0 220 L120 110 L210 190 L330 70 L450 200 L560 100 L690 210 L800 130 V300 H0 Z" fill="#c2410c" opacity="0.55" />
      <path d="M-20 300 L150 120 L300 300 Z" fill="#7c2d12" />
      <path d="M150 120 L118 154 L138 150 L150 164 L164 148 L182 154 Z" fill="#fff" />
      <path d="M240 300 L470 80 L700 300 Z" fill="#9a3412" />
      <path d="M470 80 L424 124 L450 118 L470 136 L490 116 L516 124 Z" fill="#fff" />
      <path d="M600 300 L760 150 L900 300 Z" fill="#7c2d12" />
      <path d="M760 150 L734 176 L752 172 L764 184 L776 170 L790 176 Z" fill="#fff" />
      <path d="M0 280 Q 400 250 800 280 V300 H0 Z" fill="#431407" />
    </>
  ),
  Caelum: () => (
    <>
      <Sky id="sk-caelum" top="#5f3dc4" bottom="#e5dbff" />
      <Stars n={25} seed={5} maxY={90} />
      <Cloud x={120} y={230} s={2.2} o={0.85} />
      <Cloud x={420} y={250} s={2.6} o={0.9} />
      <Cloud x={700} y={225} s={2.1} o={0.85} />
      <Cloud x={280} y={130} s={0.9} o={0.6} />
      <Cloud x={600} y={110} s={0.7} o={0.55} />
      <g transform="translate(560 120)">
        <path d="M-30 0 A30 34 0 1 1 30 0 C 30 18, 10 28, 6 38 H-6 C -10 28, -30 18, -30 0 Z" fill="#f03e3e" />
        <path d="M-10 -32 C -18 -10, -18 14, -6 38 M10 -32 C 18 -10, 18 14, 6 38" stroke="#ffc9c9" strokeWidth="4" fill="none" />
        <line x1="-6" y1="38" x2="-7" y2="50" stroke="#5c3d2e" strokeWidth="2" /><line x1="6" y1="38" x2="7" y2="50" stroke="#5c3d2e" strokeWidth="2" />
        <rect x="-9" y="50" width="18" height="12" rx="2" fill="#a0522d" />
      </g>
    </>
  ),
  Insula: () => (
    <>
      <Sky id="sk-insula" top="#22b8cf" bottom="#e3fafc" />
      <Sun x={680} y={70} r={30} color="#ffe066" glow="#fff9db" />
      <Cloud x={200} y={60} s={0.8} o={0.8} />
      <rect x="0" y="190" width="800" height="110" fill="#15aabf" />
      <path d="M0 215 Q 400 200 800 215" stroke="#99e9f2" strokeWidth="5" fill="none" opacity="0.7" />
      <ellipse cx="400" cy="262" rx="260" ry="46" fill="#ffe8a3" />
      <ellipse cx="400" cy="270" rx="300" ry="30" fill="#3bc9db" opacity="0.5" />
      <Palm x={330} y={250} s={1.2} />
      <Palm x={470} y={252} s={0.95} />
      <g transform="translate(560 252)"><path d="M0 0 L10 -12 L20 0 Z" fill="#f76707" /><circle cx="10" cy="-4" r="2" fill="#fff" /></g>
    </>
  ),
  Vallis: () => (
    <>
      <Sky id="sk-vallis" top="#e64980" bottom="#ffdeeb" />
      <Sun x={400} y={120} r={32} color="#fff0f6" glow="#fcc2d7" />
      <path d="M0 150 Q 120 100 260 170 L 400 210 L 540 170 Q 680 100 800 150 V300 H0 Z" fill="#a61e4d" opacity="0.55" />
      <path d="M0 190 Q 160 150 330 230 L400 250 L470 230 Q 640 150 800 190 V300 H0 Z" fill="#5c940d" />
      <path d="M380 250 Q 400 240 420 250 Q 470 280 520 300 H280 Q 330 280 380 250 Z" fill="#74c0fc" />
      {Array.from({ length: 26 }, (_, i) => {
        const r = rng(80 + i);
        const x = r() * 800, y = 240 + r() * 55;
        if (x > 270 && x < 530) return null;
        return <g key={i}><circle cx={x} cy={y} r="4" fill={["#ffd43b", "#fff", "#f783ac"][i % 3]} /><circle cx={x} cy={y} r="1.6" fill="#e8590c" /></g>;
      })}
    </>
  ),
  Stella: () => (
    <>
      <Sky id="sk-stella" top="#0b1026" bottom="#3b2f80" />
      <Stars n={120} seed={7} maxY={300} />
      <circle cx="640" cy="80" r="34" fill="#fff9db" />
      <circle cx="654" cy="72" r="30" fill="#151a3d" />
      <g transform="translate(180 110) rotate(-18)">
        <circle r="26" fill="#ff8787" />
        <ellipse rx="48" ry="10" fill="none" stroke="#ffd8a8" strokeWidth="5" />
      </g>
      <path d="M520 40 l90 40" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path d="M0 270 Q 200 240 420 266 T 800 256 V300 H0 Z" fill="#0b1026" />
    </>
  ),
  Desertum: () => (
    <>
      <Sky id="sk-desertum" top="#f08c00" bottom="#fff3bf" />
      <Sun x={600} y={95} r={38} color="#fff9db" glow="#ffe066" />
      <path d="M0 200 Q 180 150 360 200 T 800 180 V300 H0 Z" fill="#f59f00" />
      <g transform="translate(250 178)" fill="#d9480f" opacity="0.75">
        <polygon points="-50,0 0,-60 50,0" /><polygon points="40,0 80,-44 120,0" />
      </g>
      <path d="M0 240 Q 220 196 460 246 T 800 230 V300 H0 Z" fill="#fab005" />
      <Cactus x={120} y={262} s={1.1} />
      <Cactus x={690} y={250} s={0.8} />
      <path d="M0 280 Q 300 258 560 284 T 800 280 V300 H0 Z" fill="#e67700" />
    </>
  ),
  Glacies: () => (
    <>
      <Sky id="sk-glacies" top="#1971c2" bottom="#e7f5ff" />
      <Stars n={40} seed={11} maxY={300} color="#e7f5ff" />
      <path d="M0 200 L90 120 L150 170 L230 90 L320 200 Z" fill="#d0ebff" />
      <path d="M230 90 L200 130 L240 150 L260 118 Z" fill="#fff" />
      <path d="M470 200 L560 110 L640 160 L720 100 L820 200 Z" fill="#a5d8ff" />
      <rect x="0" y="198" width="800" height="102" fill="#1864ab" />
      <path d="M120 250 L170 212 L250 220 L300 252 Z" fill="#e7f5ff" />
      <path d="M520 270 L560 236 L640 238 L690 270 Z" fill="#d0ebff" />
      <g transform="translate(590 236)"><ellipse cx="0" cy="0" rx="12" ry="14" fill="#212529" /><ellipse cx="0" cy="3" rx="7" ry="9" fill="#fff" /><circle cx="0" cy="-10" r="8" fill="#212529" /><path d="M-2 -9 L0 -6 L2 -9 Z" fill="#fd7e14" /></g>
    </>
  ),
  Vulcanus: () => (
    <>
      <Sky id="sk-vulcanus" top="#2b0a0a" bottom="#c92a2a" />
      <Stars n={20} seed={13} maxY={80} color="#ffc9c9" />
      <g fill="#495057" opacity="0.7">
        <circle cx="420" cy="70" r="30" /><circle cx="450" cy="50" r="24" /><circle cx="470" cy="80" r="20" />
      </g>
      <path d="M180 300 L360 120 L440 120 L620 300 Z" fill="#3b1f1f" />
      <path d="M360 120 Q 400 108 440 120 L 420 150 Q 400 140 380 150 Z" fill="#ff922b" />
      <path d="M392 130 C 380 180, 420 210, 400 300 H420 C 440 220, 404 180, 410 130 Z" fill="#fd7e14" />
      <path d="M0 300 L120 200 L220 300 Z M560 300 L700 190 L820 300 Z" fill="#250d0d" />
      {[[380, 100], [420, 84], [455, 104]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4" fill="#ffd43b" />)}
    </>
  ),
  Flumen: () => (
    <>
      <Sky id="sk-flumen" top="#4c6ef5" bottom="#dbe4ff" />
      <Cloud x={160} y={70} s={1} />
      <Cloud x={620} y={55} s={0.8} o={0.8} />
      <path d="M0 170 Q 200 130 400 170 T 800 160 V300 H0 Z" fill="#74b816" />
      <path d="M360 170 C 330 210, 470 220, 420 260 C 390 285, 470 295, 500 300 H250 C 300 280, 250 250, 300 225 C 340 205, 300 190, 360 170 Z" fill="#339af0" />
      <path d="M300 236 Q 380 220 460 236" stroke="#8d5524" strokeWidth="8" fill="none" />
      <path d="M300 236 Q 380 212 460 236" stroke="#a0522d" strokeWidth="4" fill="none" />
      {Array.from({ length: 14 }, (_, i) => {
        const x = i < 7 ? 40 + i * 30 : 540 + (i - 7) * 34;
        return <g key={i} stroke="#2b8a3e" strokeWidth="3"><line x1={x} y1={300} x2={x - 4} y2={250 + (i % 3) * 10} /><ellipse cx={x - 4} cy={252 + (i % 3) * 10} rx="3" ry="9" fill="#8d5524" stroke="none" /></g>;
      })}
    </>
  ),
  Aurora: () => (
    <>
      <Sky id="sk-aurora" top="#081c2b" bottom="#1b4d5c" />
      <Stars n={80} seed={17} maxY={220} />
      <defs>
        <linearGradient id="au-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#63e6be" stopOpacity="0" /><stop offset="0.5" stopColor="#63e6be" stopOpacity="0.8" /><stop offset="1" stopColor="#38d9a9" stopOpacity="0" /></linearGradient>
        <linearGradient id="au-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#da77f2" stopOpacity="0" /><stop offset="0.5" stopColor="#da77f2" stopOpacity="0.6" /><stop offset="1" stopColor="#9775fa" stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M-20 60 C 150 20, 250 140, 420 90 S 700 40, 820 100 L820 180 C 700 120, 560 180, 420 160 S 150 110, -20 150 Z" fill="url(#au-a)" />
      <path d="M-20 110 C 200 70, 300 170, 500 120 S 760 90, 820 140 L820 200 C 700 160, 540 210, 380 190 S 120 160, -20 190 Z" fill="url(#au-b)" />
      <path d="M0 240 Q 160 200 340 236 T 800 226 V300 H0 Z" fill="#e7f5ff" />
      {Array.from({ length: 8 }, (_, i) => <Pine key={i} x={60 + i * 100} y={280 + (i % 2) * 8} h={70 + (i % 3) * 14} c="#0b3040" />)}
      <path d="M0 280 Q 400 262 800 282 V300 H0 Z" fill="#f8f9fa" />
    </>
  ),
};

/** Landschaft einer Welt (Wiederholungen wie „Hortus II“ nutzen dieselbe Szene). */
export const WorldScene = memo(function WorldScene({ world }: { world: number }) {
  const key = worldName(world).split(" ")[0];
  const scene = SCENES[key];
  if (!scene) return null;
  return (
    <svg className="fr-scene" viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      {scene()}
    </svg>
  );
});
