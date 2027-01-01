import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { api, type BonusCard, type GameResult, type GameState } from "../api";
import { Ic } from "../icons";
import { Stars } from "../Celebration";
import { Fruit } from "../game/Fruit";
import { FructusPreview } from "../game/FructusPill";
import {
  N, adjacent, comboClear, findMove, findRuns, gravity, newBoard, resolveStep, shuffle, stepPoints, swap,
  type Board, type Pos, type Step,
} from "../game/engine";
import { BONUS_MOVES, FRUITS, POINTS_PER_MOVE_LEFT, goalText, levelById, rng, worldDesc, worldName, type Level } from "../../shared/game-levels";

const fmt = (n: number) => n.toLocaleString("de-CH");
const WORLD_HUE = [95, 150, 200, 30, 260, 180, 60, 300];
const hueOf = (world: number) => WORLD_HUE[(world - 1) % WORLD_HUE.length];

/** Fructus: Levelkarte (ohne Level) oder Spielfeld. */
export function Fructus({ level }: { level: number | null }) {
  const [state, setState] = useState<GameState | null>(null);
  const [err, setErr] = useState("");
  const [attempt, setAttempt] = useState(0);
  const load = () => api.game().then(setState).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [level]);
  if (err) return <p className="error">{err}</p>;
  if (!state) return <p className="muted">Lädt …</p>;
  if (state.stage < 1) return <Locked state={state} />;
  if (level) {
    const lv = levelById(level);
    const info = state.worlds.flatMap((w) => w.levels).find((l) => l.id === level);
    if (!lv || !info?.playable)
      return (
        <div className="card notice">
          <p>Dieses Level ist noch gesperrt.</p>
          <a className="btn" href="#/fructus"><Ic name="back" size={16} /> Zur Levelkarte</a>
        </div>
      );
    const next = state.worlds.flatMap((w) => w.levels).find((l) => l.id === level + 1);
    return (
      <Play
        key={`${level}-${attempt}`}
        lv={lv}
        best={info.stars}
        nextOpen={!!next && state.worlds.find((w) => w.world === levelById(level + 1)!.world)?.unlocked === true}
        onRetry={() => setAttempt((a) => a + 1)}
        onResult={load}
      />
    );
  }
  return <LevelMap state={state} />;
}

function Locked({ state }: { state: GameState }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <h1>Fructus</h1>
      <p className="muted">Das Früchte-Spiel wird ab {fmt(state.stageXp)} Lern-XP freigeschaltet.</p>
      <button className="btn primary" onClick={() => setOpen(true)}>Vorschau ansehen</button>
      {open && <FructusPreview game={state} onClose={() => setOpen(false)} />}
    </>
  );
}

function StarRow({ n, size = 14 }: { n: number; size?: number }) {
  return (
    <span className="fr-stars" aria-label={`${n} von 3 Sternen`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= n ? "on" : ""}><Ic name="star" size={size} stroke={2.2} /></span>
      ))}
    </span>
  );
}

function LevelMap({ state }: { state: GameState }) {
  return (
    <>
      <header className="page-head">
        <div className="title-row">
          <span className="cele-fruit small cherry-swing"><Fruit k={0} size={44} /></span>
          <div>
            <h1>Fructus</h1>
            <p className="muted">Tausche benachbarte Früchte: drei gleiche in einer Reihe verschwinden. Vier ergeben eine gestreifte Frucht, fünf eine Sternfrucht.</p>
          </div>
        </div>
      </header>
      <section className="fr-summary">
        <div className="card stat"><span className="stat-label">Frucht-XP</span><span className="stat-value">{fmt(state.fruitXp)}</span></div>
        <div className="card stat"><span className="stat-label">Heute</span><span className="stat-value">{state.fruitToday} / {state.dailyCap}</span></div>
        <div className="card stat"><span className="stat-label">Sterne</span><span className="stat-value">{state.stars}</span></div>
        <div className="card stat"><span className="stat-label">Levels geschafft</span><span className="stat-value">{state.levelsDone}</span></div>
      </section>
      {state.fruitToday >= state.dailyCap && <p className="card notice">Für heute hast du alle {state.dailyCap} Frucht-XP geholt. Du kannst weiterspielen und Sterne sammeln, XP gibt es morgen wieder.</p>}
      {state.preview && state.learnXp < state.stageXp && <p className="muted small">Vorschau (Eltern-Bereich): Welt 1 ist zum Ausprobieren offen.</p>}
      {state.worlds.map((w) => (
        <section key={w.world} className={"card fr-world" + (w.unlocked ? "" : " locked")} style={{ ["--h" as string]: hueOf(w.world) }}>
          <div className="row between">
            <h2>{w.name} <span className="muted small">· {worldDesc(w.world)}</span></h2>
            {w.unlocked ? <span className="muted small"><Ic name="star" size={14} /> {w.levels.reduce((n, l) => n + l.stars, 0)} / {w.levels.length * 3}</span> : <span className="muted small"><Ic name="lock" size={14} /> ab {fmt(w.needXp)} Lern-XP (noch {fmt(Math.max(0, w.needXp - state.learnXp))})</span>}
          </div>
          <div className="fr-levels">
            {w.levels.map((l) =>
              l.playable ? (
                <a key={l.id} className={"fr-level" + (l.stars ? " done" : "")} href={`#/fructus/${l.id}`}>
                  <b>{l.id - (w.world - 1) * 10}</b>
                  <StarRow n={l.stars} size={12} />
                </a>
              ) : (
                <span key={l.id} className="fr-level off"><Ic name="lock" size={16} /></span>
              ),
            )}
          </div>
        </section>
      ))}
    </>
  );
}

type Phase = "intro" | "play" | "busy" | "out" | "bonus" | "won" | "lost";
type G = {
  board: Board;
  score: number;
  moves: number;
  coll: number[];
  popping: Step["cleared"];
  from: Map<number, number>;
  phase: Phase;
  bonusUsed: boolean;
  sel: Pos | null;
  hint: [Pos, Pos] | null;
  combo: number;
  msg: string;
  bad: Pos[] | null;
};

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, reduced() ? ms * 0.35 : ms));
const same = (a: Pos | null, b: Pos | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

function Play({ lv, best, nextOpen, onRetry, onResult }: { lv: Level; best: number; nextOpen: boolean; onRetry: () => void; onResult: () => void }) {
  const rnd = useMemo(() => rng(lv.seed + Math.floor(Math.random() * 1e6)), [lv.seed]);
  const init = useMemo<G>(
    () => ({
      board: newBoard(lv.kinds, rnd), score: 0, moves: lv.moves, coll: Array(lv.kinds).fill(0), popping: [], from: new Map(),
      phase: "intro", bonusUsed: false, sel: null, hint: null, combo: 0, msg: "", bad: null,
    }),
    [lv, rnd],
  );
  const [st, setSt] = useState<G>(init);
  const g = useRef(st);
  const upd = (p: Partial<G>) => {
    g.current = { ...g.current, ...p };
    setSt(g.current);
  };
  const [result, setResult] = useState<GameResult | null>(null);
  const [card, setCard] = useState<BonusCard | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [noCards, setNoCards] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ p: Pos; x: number; y: number; done: boolean } | null>(null);

  const goalMet = () => (lv.goal.type === "score" ? g.current.score >= lv.goal.target : g.current.coll[lv.goal.fruit] >= lv.goal.count);

  // Nach 7 s ohne Zug einen möglichen Zug zeigen
  useEffect(() => {
    if (st.phase !== "play" || st.hint) return;
    const t = setTimeout(() => upd({ hint: findMove(g.current.board) }), 7000);
    return () => clearTimeout(t);
  }, [st.phase, st.board, st.hint]); // eslint-disable-line

  async function finish(win: boolean) {
    let score = g.current.score;
    if (win) score += g.current.moves * POINTS_PER_MOVE_LEFT;
    upd({ score, phase: win ? "won" : "lost" });
    if (!win) return;
    try {
      setResult(await api.gameResult({ level: lv.id, score, goalMet: true }));
      onResult();
    } catch (e) {
      upd({ msg: (e as Error).message });
    }
  }

  async function doMove(a: Pos, b: Pos) {
    if (g.current.phase !== "play" || !adjacent(a, b)) return;
    const start = g.current.board;
    upd({ phase: "busy", sel: null, hint: null, msg: "" });
    let bd = swap(start, a, b);
    upd({ board: bd });
    await sleep(170);
    const forced = comboClear(bd, b, a);
    if (!forced && !findRuns(bd).length) {
      upd({ board: start, bad: [a, b] });
      await sleep(260);
      upd({ phase: "play", bad: null });
      return;
    }
    upd({ moves: g.current.moves - 1 });
    let cascade = 1;
    let step = resolveStep(bd, forced, [b, a], lv.kinds, rnd);
    while (step) {
      const s = step;
      upd({
        board: s.board,
        popping: s.cleared,
        score: g.current.score + stepPoints(s, cascade),
        coll: g.current.coll.map((n, i) => n + (s.collected[i] ?? 0)),
        combo: cascade > 1 ? cascade : 0,
      });
      await sleep(230);
      const gr = gravity(s.board, lv.kinds, rnd);
      bd = gr.board;
      upd({ board: bd, from: gr.from, popping: [] });
      await sleep(300);
      cascade++;
      step = resolveStep(bd, null, [], lv.kinds, rnd);
    }
    if (!findMove(bd)) {
      bd = shuffle(bd, rnd);
      upd({ board: bd, from: new Map(), msg: "Keine Züge mehr möglich: neu gemischt" });
      await sleep(500);
    }
    upd({ combo: 0 });
    if (goalMet()) return finish(true);
    if (g.current.moves <= 0) return upd({ phase: "out" });
    upd({ phase: "play" });
  }

  const posAt = (e: RPointerEvent): Pos => {
    const r = boardRef.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.max(0, Math.min(N - 1, v));
    return [clamp(Math.floor(((e.clientY - r.top) / r.height) * N)), clamp(Math.floor(((e.clientX - r.left) / r.width) * N))];
  };
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (g.current.phase !== "play") return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { p: posAt(e), x: e.clientX, y: e.clientY, done: false };
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.done) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const th = boardRef.current!.getBoundingClientRect().width / N / 3;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < th) return;
    const t: Pos = Math.abs(dx) > Math.abs(dy) ? [d.p[0], d.p[1] + Math.sign(dx)] : [d.p[0] + Math.sign(dy), d.p[1]];
    d.done = true;
    if (t[0] >= 0 && t[0] < N && t[1] >= 0 && t[1] < N) doMove(d.p, t);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.done || g.current.phase !== "play") return;
    const sel = g.current.sel;
    if (sel && adjacent(sel, d.p)) doMove(sel, d.p);
    else upd({ sel: same(sel, d.p) ? null : d.p });
  };

  async function startBonus() {
    setPicked(null);
    try {
      setCard(await api.bonusCard());
      upd({ phase: "bonus" });
    } catch {
      setNoCards(true);
    }
  }
  async function answer(opt: string) {
    if (!card || picked) return;
    setPicked(opt);
    await sleep(opt === card.answer ? 900 : 1800);
    if (opt === card.answer) upd({ moves: BONUS_MOVES, bonusUsed: true, phase: "play" });
    else upd({ bonusUsed: true, phase: "out" });
    setCard(null);
  }

  const goalNow = lv.goal.type === "score" ? Math.min(st.score, lv.goal.target) : Math.min(st.coll[lv.goal.fruit], lv.goal.count);
  const goalMax = lv.goal.type === "score" ? lv.goal.target : lv.goal.count;
  const starMax = lv.stars[2] * 1.08;
  const cells: { r: number; c: number; cell: NonNullable<Board[0][0]> }[] = [];
  st.board.forEach((row, r) => row.forEach((cell, c) => cell && cells.push({ r, c, cell })));
  const isHint = (r: number, c: number) => !!st.hint && (same(st.hint[0], [r, c]) || same(st.hint[1], [r, c]));
  const isBad = (r: number, c: number) => !!st.bad && (same(st.bad[0], [r, c]) || same(st.bad[1], [r, c]));
  const earnedStars = result?.stars ?? 0;

  return (
    <div className="fr-play" style={{ ["--h" as string]: hueOf(lv.world) }}>
      <div className="row between fr-top">
        <a className="btn small-btn" href="#/fructus"><Ic name="back" size={16} /> Levelkarte</a>
        <span className="muted"><b>{worldName(lv.world)}</b> · Level {lv.index}</span>
        <StarRow n={best} />
      </div>

      <div className="fr-hud">
        <div className="fr-moves"><b>{st.moves}</b><span>Züge</span></div>
        <div className="fr-goal">
          <div className="row between">
            <span className="fr-goal-label">
              {lv.goal.type === "collect" && <Fruit k={lv.goal.fruit} size={22} />}
              Ziel: {goalText(lv.goal)}
            </span>
            <b>{goalNow} / {goalMax}</b>
          </div>
          <div className="bar goal-bar"><div style={{ width: `${(goalNow / goalMax) * 100}%` }} /></div>
          <div className="fr-score">
            <span>{fmt(st.score)} Punkte</span>
            <div className="fr-starbar">
              <div style={{ width: `${Math.min(100, (st.score / starMax) * 100)}%` }} />
              {lv.stars.map((s, i) => <i key={i} className={st.score >= s ? "on" : ""} style={{ left: `${(s / starMax) * 100}%` }} />)}
            </div>
          </div>
        </div>
      </div>

      <div className="fr-board-wrap">
        <div
          ref={boardRef}
          className={"fr-board" + (st.phase === "busy" ? " busy" : "")}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => (drag.current = null)}
        >
          {cells.map(({ r, c, cell }) => {
            const from = st.from.get(cell.id);
            return (
              <span
                key={cell.id}
                className={"fr-cell" + (from !== undefined ? " drop" : "") + (same(st.sel, [r, c]) ? " sel" : "") + (isHint(r, c) ? " hint" : "") + (isBad(r, c) ? " bad" : "") + (cell.s ? " special" : "")}
                style={{ top: `${r * 12.5}%`, left: `${c * 12.5}%`, ["--from" as string]: from ?? 0 }}
              >
                <Fruit k={cell.k} s={cell.s} size="100%" />
              </span>
            );
          })}
          {st.popping.map(({ r, c, cell }) => (
            <span key={`p${cell.id}`} className="fr-cell pop" style={{ top: `${r * 12.5}%`, left: `${c * 12.5}%` }}>
              <Fruit k={cell.k} s={cell.s} size="100%" />
            </span>
          ))}
          {st.combo > 1 && <span key={st.combo} className="fr-combo">Kette ×{st.combo}!</span>}
        </div>
        {st.msg && <p className="muted small center-text">{st.msg}</p>}

        {st.phase === "intro" && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <h2>{worldName(lv.world)} · Level {lv.index}</h2>
              {lv.goal.type === "collect" ? (
                <p className="fr-big-goal"><Fruit k={lv.goal.fruit} size={40} /> {lv.goal.count} × {FRUITS[lv.goal.fruit]} sammeln</p>
              ) : (
                <p className="fr-big-goal">{fmt(lv.goal.target)} Punkte</p>
              )}
              <p className="muted">in {lv.moves} Zügen · Sterne ab {lv.stars.map(fmt).join(" / ")} Punkten</p>
              <button className="btn primary" onClick={() => upd({ phase: "play" })}>Los geht’s</button>
            </div>
          </div>
        )}

        {st.phase === "out" && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <h2>Keine Züge mehr</h2>
              <p className="muted">Noch {goalMax - goalNow} bis zum Ziel.</p>
              {!st.bonusUsed && !noCards && (
                <button className="btn primary" onClick={startBonus}>
                  <Ic name="sparkles" size={16} /> Bonus-Frage: +{BONUS_MOVES} Züge
                </button>
              )}
              {noCards && <p className="muted small">Für die Bonus-Frage braucht es zuerst Karten in einem Fach.</p>}
              <div className="row gap center">
                <button className="btn" onClick={onRetry}><Ic name="refresh" size={16} /> Nochmal</button>
                <button className="btn" onClick={() => finish(false)}>Aufgeben</button>
              </div>
            </div>
          </div>
        )}

        {st.phase === "bonus" && card && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <span className="muted small">Bonus-Frage: Was bedeutet …</span>
              <h2 className="fr-question">{card.prompt}</h2>
              <div className="fr-options">
                {card.options.map((o) => (
                  <button
                    key={o}
                    className={"option" + (picked ? (o === card.answer ? " right" : o === picked ? " wrong" : "") : "")}
                    disabled={!!picked}
                    onClick={() => answer(o)}
                  >
                    {o}
                  </button>
                ))}
              </div>
              {picked && <p className={picked === card.answer ? "fr-ok" : "error"}>{picked === card.answer ? `Richtig! +${BONUS_MOVES} Züge` : "Leider falsch."}</p>}
            </div>
          </div>
        )}

        {st.phase === "won" && (
          <div className="fr-overlay">
            <div className="fr-panel won">
              {earnedStars > 0 && <Stars n={18} spread={170} />}
              <h2>Geschafft!</h2>
              <div className="fr-result-stars">
                {[1, 2, 3].map((i) => (
                  <span key={i} className={i <= earnedStars ? "on" : ""} style={{ animationDelay: `${0.25 * i}s` }}><Ic name="star" size={46} stroke={2} /></span>
                ))}
              </div>
              <p><b>{fmt(st.score)}</b> Punkte{st.moves > 0 ? ` (inkl. ${st.moves} × ${POINTS_PER_MOVE_LEFT} für übrige Züge)` : ""}</p>
              {result && (result.xp > 0 ? (
                <p className="cele-bonus">+{result.xp} Frucht-XP</p>
              ) : result.capped ? (
                <p className="muted small">Tageslimit von {result.dailyCap} Frucht-XP erreicht. Die Sterne bleiben dir, XP gibt es morgen wieder.</p>
              ) : (
                <p className="muted small">Keine neuen Sterne, deshalb keine Frucht-XP. Mehr Sterne geben mehr XP.</p>
              ))}
              <div className="row gap center">
                <button className="btn" onClick={onRetry}><Ic name="refresh" size={16} /> Nochmal</button>
                {nextOpen ? (
                  <a className="btn primary" href={`#/fructus/${lv.id + 1}`}>Nächstes Level</a>
                ) : (
                  <a className="btn primary" href="#/fructus">Levelkarte</a>
                )}
              </div>
            </div>
          </div>
        )}

        {st.phase === "lost" && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <h2>Knapp daneben</h2>
              <p className="muted">Versuch es nochmal, jedes Spiel mischt die Früchte neu.</p>
              <div className="row gap center">
                <a className="btn" href="#/fructus">Levelkarte</a>
                <button className="btn primary" onClick={onRetry}><Ic name="refresh" size={16} /> Nochmal</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="muted small center-text">Wischen oder zwei Früchte nacheinander antippen.</p>
    </div>
  );
}
