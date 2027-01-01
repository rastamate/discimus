/**
 * Spiellogik von Fructus, ohne React: Feld erzeugen, tauschen, Reihen finden, abräumen, nachrutschen.
 * Sonderfrüchte: 4 in einer Reihe → gestreifte Frucht (räumt Reihe bzw. Spalte ab),
 * 5 in einer Reihe → Sternfrucht (räumt beim Tauschen alle Früchte einer Sorte ab).
 */

export const N = 8;
export type Special = "row" | "col" | "star";
export type Cell = { id: number; k: number; s?: Special }; // Sternfrucht: k = -1
export type Board = (Cell | null)[][];
export type Pos = [r: number, c: number];

let nextId = 1;
const cell = (k: number, s?: Special): Cell => ({ id: nextId++, k, ...(s ? { s } : {}) });
const key = (r: number, c: number) => r * N + c;
const clone = (b: Board): Board => b.map((row) => row.slice());
export const adjacent = (a: Pos, b: Pos) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;

/** Neues Feld ohne fertige Reihen, mit mindestens einem möglichen Zug. */
export function newBoard(kinds: number, rnd: () => number): Board {
  for (;;) {
    const b: Board = [];
    for (let r = 0; r < N; r++) {
      b.push([]);
      for (let c = 0; c < N; c++) {
        let k: number;
        do k = Math.floor(rnd() * kinds);
        while ((c >= 2 && b[r][c - 1]!.k === k && b[r][c - 2]!.k === k) || (r >= 2 && b[r - 1][c]!.k === k && b[r - 2][c]!.k === k));
        b[r].push(cell(k));
      }
    }
    if (findMove(b)) return b;
  }
}

export type Run = { cells: Pos[]; dir: "h" | "v" };

/** Alle Reihen ab drei gleichen Früchten (Sternfrüchte zählen nicht). */
export function findRuns(b: Board): Run[] {
  const runs: Run[] = [];
  const same = (x: Cell | null, y: Cell | null) => !!x && !!y && x.k >= 0 && x.k === y.k;
  for (let r = 0; r < N; r++) {
    let c = 0;
    while (c < N) {
      let e = c + 1;
      while (e < N && same(b[r][c], b[r][e])) e++;
      if (e - c >= 3 && b[r][c] && b[r][c]!.k >= 0) runs.push({ dir: "h", cells: Array.from({ length: e - c }, (_, i) => [r, c + i] as Pos) });
      c = e;
    }
  }
  for (let c = 0; c < N; c++) {
    let r = 0;
    while (r < N) {
      let e = r + 1;
      while (e < N && same(b[r][c], b[e][c])) e++;
      if (e - r >= 3 && b[r][c] && b[r][c]!.k >= 0) runs.push({ dir: "v", cells: Array.from({ length: e - r }, (_, i) => [r + i, c] as Pos) });
      r = e;
    }
  }
  return runs;
}

export function swap(b: Board, a: Pos, c: Pos): Board {
  const n = clone(b);
  [n[a[0]][a[1]], n[c[0]][c[1]]] = [n[c[0]][c[1]], n[a[0]][a[1]]];
  return n;
}

/** Sonderkombination nach dem Tausch (Sternfrucht oder zwei gestreifte): Felder, die sofort abgeräumt werden. Sonst null. */
export function comboClear(b: Board, a: Pos, c: Pos): Set<number> | null {
  const x = b[a[0]][a[1]];
  const y = b[c[0]][c[1]];
  if (!x || !y) return null;
  const out = new Set<number>();
  if (x.s === "star" || y.s === "star") {
    const other = x.s === "star" ? y : x;
    for (let r = 0; r < N; r++)
      for (let cc = 0; cc < N; cc++) {
        const z = b[r][cc];
        // zwei Sternfrüchte: alles; sonst alle Früchte der getauschten Sorte
        if (z && (other.s === "star" || z.k === other.k || z === x || z === y)) out.add(key(r, cc));
      }
    return out;
  }
  const striped = (z: Cell) => z.s === "row" || z.s === "col";
  if (striped(x) && striped(y)) {
    for (let i = 0; i < N; i++) {
      out.add(key(c[0], i));
      out.add(key(i, c[1]));
    }
    return out;
  }
  return null;
}

export type Step = {
  board: Board; // nach dem Abräumen (Lücken = null), neue Sonderfrüchte schon gesetzt
  cleared: { r: number; c: number; cell: Cell }[];
  created: number;
  specials: Special[]; // neu entstandene Sonderfrüchte
  collected: number[]; // je Fruchtsorte
};

/** Einen Abräum-Schritt berechnen. `hints` = bevorzugte Orte für neue Sonderfrüchte (z. B. getauschte Felder). */
export function resolveStep(b: Board, forced: Set<number> | null, hints: Pos[], kinds: number, rnd: () => number): Step | null {
  const runs = findRuns(b);
  if (!runs.length && !forced?.size) return null;
  const clear = new Set<number>(forced ?? []);
  const create = new Map<number, Cell>();
  const hintKeys = hints.map(([r, c]) => key(r, c));
  for (const run of runs) {
    const keys = run.cells.map(([r, c]) => key(r, c));
    keys.forEach((k) => clear.add(k));
    if (run.cells.length < 4) continue;
    const pivot = keys.find((k) => hintKeys.includes(k) && !create.has(k)) ?? keys.find((k) => !create.has(k) && !b[Math.floor(k / N)][k % N]!.s) ?? keys[Math.floor(keys.length / 2)];
    const src = b[Math.floor(pivot / N)][pivot % N]!;
    create.set(pivot, run.cells.length >= 5 ? cell(-1, "star") : cell(src.k, run.dir === "h" ? "row" : "col"));
  }
  // Sonderfrüchte, die mit abgeräumt werden, lösen aus (auch in Ketten)
  const queue = [...clear];
  const done = new Set<number>();
  while (queue.length) {
    const k = queue.pop()!;
    if (done.has(k)) continue;
    done.add(k);
    const z = b[Math.floor(k / N)][k % N];
    if (!z?.s || forced?.has(k) && z.s === "star") continue;
    const r = Math.floor(k / N);
    const c = k % N;
    const add = (kk: number) => {
      if (!clear.has(kk)) {
        clear.add(kk);
        queue.push(kk);
      }
    };
    if (z.s === "row") for (let i = 0; i < N; i++) add(key(r, i));
    else if (z.s === "col") for (let i = 0; i < N; i++) add(key(i, c));
    else if (z.s === "star") {
      // von einer anderen Sonderfrucht getroffen: häufigste Sorte abräumen
      const count = Array(kinds).fill(0);
      b.flat().forEach((x) => x && x.k >= 0 && count[x.k]++);
      const max = Math.max(...count);
      const kind = max > 0 ? count.indexOf(max) : Math.floor(rnd() * kinds);
      for (let rr = 0; rr < N; rr++) for (let cc = 0; cc < N; cc++) if (b[rr][cc]?.k === kind) add(key(rr, cc));
    }
  }
  const n = clone(b);
  const cleared: Step["cleared"] = [];
  const collected = Array(kinds).fill(0);
  for (const k of clear) {
    const r = Math.floor(k / N);
    const c = k % N;
    const z = b[r][c];
    if (!z) continue;
    cleared.push({ r, c, cell: z });
    if (z.k >= 0) collected[z.k]++;
    n[r][c] = null;
  }
  for (const [k, z] of create) n[Math.floor(k / N)][k % N] = z;
  return { board: n, cleared, created: create.size, specials: [...create.values()].map((z) => z.s!), collected };
}

/** Punkte eines Schritts: 10 je Frucht, mal Kettenstufe, +30 je neue Sonderfrucht. */
export const stepPoints = (s: Step, cascade: number) => s.cleared.length * 10 * cascade + s.created * 30;

/** Früchte rutschen nach unten, oben kommen neue dazu. `from` = für neue Früchte: Startreihe über dem Feld (negativ). */
export function gravity(b: Board, kinds: number, rnd: () => number): { board: Board; from: Map<number, number> } {
  const n: Board = Array.from({ length: N }, () => Array(N).fill(null));
  const from = new Map<number, number>();
  for (let c = 0; c < N; c++) {
    let w = N - 1;
    for (let r = N - 1; r >= 0; r--) if (b[r][c]) n[w--][c] = b[r][c];
    const missing = w + 1;
    for (let r = w; r >= 0; r--) {
      const z = cell(Math.floor(rnd() * kinds));
      n[r][c] = z;
      from.set(z.id, -missing);
    }
  }
  return { board: n, from };
}

/** Ein möglicher Zug oder null. */
export function findMove(b: Board): [Pos, Pos] | null {
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const o: Pos = [r + dr, c + dc];
        if (o[0] >= N || o[1] >= N) continue;
        const a: Pos = [r, c];
        if (b[r][c]?.s === "star" || b[o[0]][o[1]]?.s === "star") return [a, o];
        const s = swap(b, a, o);
        if (comboClear(s, o, a) || findRuns(s).length) return [a, o];
      }
    }
  return null;
}

/** Früchte neu mischen (Sonderfrüchte bleiben), bis es keine fertigen Reihen, aber einen Zug gibt. */
export function shuffle(b: Board, rnd: () => number): Board {
  const cells = b.flat().filter(Boolean) as Cell[];
  for (let i = 0; i < 200; i++) {
    for (let j = cells.length - 1; j > 0; j--) {
      const x = Math.floor(rnd() * (j + 1));
      [cells[j], cells[x]] = [cells[x], cells[j]];
    }
    const n: Board = Array.from({ length: N }, (_, r) => cells.slice(r * N, r * N + N));
    if (!findRuns(n).length && findMove(n)) return n;
  }
  return newBoard(Math.max(...cells.map((x) => x.k)) + 1, rnd);
}
