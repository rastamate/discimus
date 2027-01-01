// Kalibrierung Fructus: spielt Levels mit einem Bot (zufällig bzw. gierig) und zählt Erfolge und Sterne.
// Aufruf: npx tsx scripts/fructus-sim.ts
import { newBoard, findRuns, swap, comboClear, resolveStep, gravity, findMove, shuffle, stepPoints, N, type Board, type Pos } from "../src/game/engine";
import { levelById, rng, starsFor, POINTS_PER_MOVE_LEFT, type Level } from "../shared/game-levels";

function validMoves(b: Board): [Pos, Pos][] {
  const out: [Pos, Pos][] = [];
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const a: Pos = [r, c];
        const o: Pos = [r + dr, c + dc];
        if (o[0] >= N || o[1] >= N) continue;
        const s = swap(b, a, o);
        if (comboClear(s, o, a) || findRuns(s).length) out.push([a, o]);
      }
  return out;
}

function play(lv: Level, seed: number, greedy: boolean) {
  const rnd = rng(seed);
  let b = newBoard(lv.kinds, rnd);
  let score = 0;
  let moves = lv.moves;
  const coll = Array(lv.kinds).fill(0);
  const met = () => (lv.goal.type === "score" ? score >= lv.goal.target : coll[lv.goal.fruit] >= lv.goal.count);
  // sanity: keine fertigen Reihen am Start
  if (findRuns(b).length) throw new Error("Startfeld hat Reihen");
  while (moves > 0 && !met()) {
    const ms = validMoves(b);
    if (!ms.length) throw new Error("kein Zug, obwohl gemischt");
    let pick = ms[Math.floor(rnd() * ms.length)];
    if (greedy) {
      let best = -1;
      for (const m of ms) {
        const s = swap(b, m[0], m[1]);
        const st = resolveStep(s, comboClear(s, m[1], m[0]), [m[1], m[0]], lv.kinds, () => 0.5);
        const v = st ? st.cleared.length + (lv.goal.type === "collect" ? st.collected[lv.goal.fruit] * 2 : 0) : 0;
        if (v > best) { best = v; pick = m; }
      }
    }
    const [a, o] = pick;
    b = swap(b, a, o);
    const forced = comboClear(b, o, a);
    moves--;
    let cascade = 1;
    let st = resolveStep(b, forced, [o, a], lv.kinds, rnd);
    if (!st) throw new Error("gültiger Zug ohne Abräumen");
    while (st) {
      score += stepPoints(st, cascade);
      st.collected.forEach((n, i) => (coll[i] += n));
      b = gravity(st.board, lv.kinds, rnd).board;
      if (b.flat().some((x) => !x)) throw new Error("Lücke nach gravity");
      cascade++;
      st = resolveStep(b, null, [], lv.kinds, rnd);
    }
    if (!findMove(b)) b = shuffle(b, rnd);
  }
  const ok = met();
  if (ok) score += moves * POINTS_PER_MOVE_LEFT;
  return starsFor(lv, score, ok);
}

const RUNS = 60;
for (const id of [2, 4, 6, 8, 10, 26, 27, 29, 30, 37, 39, 40, 50, 59, 60, 90]) {
  const lv = levelById(id)!;
  for (const greedy of [false, true]) {
    const st = [0, 0, 0, 0];
    for (let i = 0; i < RUNS; i++) st[play(lv, i * 31 + id, greedy)]++;
    const win = Math.round(((RUNS - st[0]) / RUNS) * 100);
    console.log(`L${id} W${lv.world} ${greedy ? "gierig " : "zufall "} ${lv.goal.type.padEnd(7)} moves ${lv.moves} kinds ${lv.kinds}  win ${win}%  stars ${st.join("/")}`);
  }
}
