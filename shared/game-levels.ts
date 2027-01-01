/**
 * Fructus – Belohnungsspiel (Früchte tauschen, drei gleiche in einer Reihe).
 * Gemeinsam für Server (Freischaltung, Sterne, XP) und Oberfläche.
 */

/** Alle so viele XP (wie oben angezeigt: Lernen + Serien-Boni, ohne Frucht-XP) gibt es neue Spielrunden. */
export const GAME_STAGE_XP = 5000;
/** Runden pro erreichter Stufe; 1 Runde = 1 Level. */
export const ROUNDS_PER_STAGE = 2;
/** Start-Guthaben für Profile, die beim Einführen schon über 5000 Lern-XP haben. */
export const WELCOME_ROUNDS = 2;
/** Versuche pro Runde: verbraucht bei Sieg oder nach dem letzten gescheiterten Versuch. */
export const ATTEMPTS_PER_ROUND = 3;
export const LEVELS_PER_WORLD = 10;
/** Frucht-XP je nach Sternen (0–3). Wiederholungen geben nur die Differenz zu den bisher besten Sternen. */
export const XP_FOR_STARS = [0, 5, 10, 15];
/** Bonus-Frage: so viele Züge zusätzlich. */
export const BONUS_MOVES = 3;
/** Punkte pro übrig gebliebenem Zug am Ende. */
export const POINTS_PER_MOVE_LEFT = 20;

export const FRUITS = ["Kirsche", "Zitrone", "Traube", "Birne", "Heidelbeere", "Orange"] as const;

const WORLD_NAMES = ["Hortus", "Silva", "Mare", "Mons", "Caelum", "Insula", "Vallis", "Stella", "Desertum", "Glacies", "Vulcanus", "Flumen", "Aurora"];
const ROMAN = ["", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
export function worldName(world: number): string {
  const base = WORLD_NAMES[(world - 1) % WORLD_NAMES.length];
  const round = Math.floor((world - 1) / WORLD_NAMES.length);
  return round ? `${base} ${ROMAN[round] ?? round + 1}` : base;
}
const WORLD_DESC: Record<string, string> = {
  Hortus: "Der Garten",
  Silva: "Der Wald",
  Mare: "Das Meer",
  Mons: "Der Berg",
  Caelum: "Der Himmel",
  Insula: "Die Insel",
  Vallis: "Das Tal",
  Stella: "Die Sterne",
  Desertum: "Die Wüste",
  Glacies: "Das Eis",
  Vulcanus: "Der Vulkan",
  Flumen: "Der Fluss",
  Aurora: "Das Polarlicht",
};
export const worldDesc = (world: number) => WORLD_DESC[worldName(world).split(" ")[0]] ?? "";

export type Goal = { type: "score"; target: number } | { type: "collect"; fruit: number; count: number };
export type Level = {
  id: number; // fortlaufend ab 1
  world: number;
  index: number; // 1–10 innerhalb der Welt
  moves: number;
  kinds: number; // Anzahl Fruchtsorten (4–6)
  goal: Goal;
  /** Punkte für 1, 2 und 3 Sterne. Bei Punkte-Zielen ist der erste Wert das Ziel. */
  stars: [number, number, number];
  seed: number;
};

/** Kleiner, reproduzierbarer Zufallsgenerator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Def = [moves: number, kinds: number, goal: Goal, stars: [number, number, number]];

/** Welt 1 (Hortus) von Hand: sanfter Einstieg. */
const WORLD1: Def[] = [
  [20, 4, { type: "score", target: 800 }, [800, 1400, 2000]],
  [20, 4, { type: "collect", fruit: 0, count: 15 }, [700, 1700, 2500]],
  [18, 5, { type: "score", target: 900 }, [900, 1500, 2100]],
  [20, 5, { type: "collect", fruit: 1, count: 18 }, [800, 1800, 2600]],
  [18, 5, { type: "score", target: 1100 }, [1100, 1700, 2300]],
  [20, 5, { type: "collect", fruit: 0, count: 22 }, [900, 1900, 2700]],
  [16, 5, { type: "score", target: 1100 }, [1100, 1600, 2200]],
  [18, 5, { type: "collect", fruit: 2, count: 22 }, [900, 1800, 2600]],
  [18, 5, { type: "score", target: 1400 }, [1400, 2000, 2600]],
  [20, 5, { type: "collect", fruit: 0, count: 30 }, [1200, 2200, 3000]],
];

/** Ab Welt 2: erzeugt aus einem festen Startwert, langsam schwieriger. */
function generated(world: number, index: number): Def {
  const r = rng(world * 1000 + index);
  const hard = Math.min(1, (world - 2) * 0.15 + index * 0.05); // 0 … 1
  const kinds = world >= 3 && index > 5 ? 6 : 5;
  const six = kinds === 6; // sechs Sorten: weniger Reihen, deshalb tiefere Ziele und mehr Züge
  const round50 = (n: number) => Math.round(n / 50) * 50;
  const moves = Math.round(20 - hard * 4 - r() * 2) + (six ? 2 : 0);
  const base = round50((1000 + hard * 900 + r() * 200) * (six ? 0.7 : 1));
  const step = six ? 400 : 600;
  if (index % 2 === 0) {
    const fruit = Math.floor(r() * kinds);
    const count = Math.round((16 + hard * 12 + r() * 4) * (six ? 0.6 : 1));
    return [moves + 2, kinds, { type: "collect", fruit, count }, [base - 200, base + step, base + 2 * step + 300]];
  }
  return [moves, kinds, { type: "score", target: base }, [base, base + step, base + 2 * step]];
}

export function levelById(id: number): Level | null {
  if (!Number.isInteger(id) || id < 1 || id > 10000) return null;
  const world = Math.ceil(id / LEVELS_PER_WORLD);
  const index = id - (world - 1) * LEVELS_PER_WORLD;
  const [moves, kinds, goal, stars] = world === 1 ? WORLD1[index - 1] : generated(world, index);
  return { id, world, index, moves, kinds, goal, stars, seed: id * 7919 };
}

export const levelsOfWorld = (world: number): Level[] =>
  Array.from({ length: LEVELS_PER_WORLD }, (_, i) => levelById((world - 1) * LEVELS_PER_WORLD + i + 1)!);

/** Sterne aus Punkten (nur wenn das Ziel erreicht ist). */
export function starsFor(level: Level, score: number, goalMet: boolean): number {
  if (!goalMet) return 0;
  return level.stars.filter((s) => score >= s).length || 1;
}

export const goalText = (g: Goal) => (g.type === "score" ? `${g.target} Punkte` : `${g.count} × ${FRUITS[g.fruit]}`);
