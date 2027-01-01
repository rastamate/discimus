import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { api, type BonusCard, type GameResult, type GameState } from "../api";
import { Ic } from "../icons";
import { Stars } from "../Celebration";
import { Fruit } from "../game/Fruit";
import { FructusPreview, GameUnlock } from "../game/FructusPill";
import { WorldScene } from "../game/WorldScene";
import {
  N, adjacent, comboClear, findMove, findRuns, gravity, newBoard, resolveStep, shuffle, stepPoints, swap,
  type Board, type Pos, type Special, type Step,
} from "../game/engine";
import { ATTEMPTS_PER_ROUND, BONUS_MOVES, FRUITS, POINTS_PER_MOVE_LEFT, goalText, levelById, rng, worldDesc, worldName, type Level } from "../../shared/game-levels";

const fmt = (n: number) => n.toLocaleString("de-CH");
const WORLD_HUE = [140, 95, 205, 30, 265, 175, 330, 235, 40, 200, 8, 220, 165];
const hueOf = (world: number) => WORLD_HUE[(world - 1) % WORLD_HUE.length];
const roundsText = (n: number) => `${n} ${n === 1 ? "Runde" : "Runden"}`;

/** Fructus: Levelkarte (ohne Level) oder Spielfeld. */
export function Fructus({ level }: { level: number | null }) {
  const [state, setState] = useState<GameState | null>(null);
  const [err, setErr] = useState("");
  const [attempt, setAttempt] = useState(0);
  const entered = useRef<number | null>(null); // einmal gestartet: Spielfeld bleibt, auch wenn danach keine Runde mehr frei ist
  const load = () => api.game().then(setState).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [level]);
  if (err) return <p className="error">{err}</p>;
  if (!state) return <p className="muted">Lädt …</p>;
  if (!state.enabled)
    return (
      <div className="card notice">
        <Ic name="lock" size={18} /> Fructus ist für dieses Profil ausgeschaltet.
      </div>
    );
  const everPlayed = state.levelsDone > 0 || state.fruitXp > 0;
  if (!state.preview && !state.rounds && !state.activeLevel && !everPlayed) return <Locked state={state} />;
  if (level) {
    const lv = levelById(level);
    const info = state.worlds.flatMap((w) => w.levels).find((l) => l.id === level);
    const startable = !!info?.reached && (state.preview || (state.activeLevel ? state.activeLevel === level : state.rounds > 0));
    if (startable) entered.current = level;
    if (!lv || !info || entered.current !== level)
      return (
        <div className="card notice fr-notice">
          <p>{!info?.reached ? "Dieses Level ist noch gesperrt." : state.activeLevel ? `Zuerst Level ${state.activeLevel} fertig spielen.` : "Keine Spielrunden mehr. Lerne weiter, dann gibt es neue."}</p>
          <a className="btn" href="#/fructus"><Ic name="back" size={16} /> Zur Levelkarte</a>
        </div>
      );
    return (
      <Play
        key={`${level}-${attempt}`}
        lv={lv}
        best={info.stars}
        state={state}
        onRetry={() => setAttempt((a) => a + 1)}
        onResult={load}
      />
    );
  }
  return <LevelMap state={state} onState={setState} />;
}

function Locked({ state }: { state: GameState }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <h1 className="fr-title">Fructus</h1>
      <p className="muted">Das Früchte-Spiel gibt es ab {fmt(state.stageXp)} Lern-XP: dann {state.roundsPerStage} Spielrunden, und alle weiteren {fmt(state.stageXp)} Lern-XP wieder.</p>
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

function LevelMap({ state, onState }: { state: GameState; onState: (s: GameState) => void }) {
  const left = Math.max(0, state.nextAt - state.learnXp);
  const [demo, setDemo] = useState(false);
  const [modeErr, setModeErr] = useState("");
  const setMode = (live: boolean) =>
    api.gameMode(live).then(() => api.game()).then((s) => (onState(s), window.dispatchEvent(new Event("adjuvo:fruit")))).catch((e) => setModeErr(e.message));
  return (
    <div className="fr-map">
      <header className="fr-map-head">
        <span className="cele-fruit small cherry-swing"><Fruit k={0} size={44} /></span>
        <div>
          <h1 className="fr-title">Fructus</h1>
          <p className="muted">Tausche benachbarte Früchte: drei gleiche in einer Reihe verschwinden. Vier ergeben eine Pfeil-Frucht, fünf eine Sternfrucht.</p>
        </div>
      </header>
      <section className="fr-summary">
        <div className="fr-chip"><span>Runden</span><b>{state.preview ? "∞" : state.rounds + (state.activeLevel ? 1 : 0)}</b></div>
        <div className="fr-chip"><span>Frucht-XP</span><b>{fmt(state.fruitXp)}</b></div>
        <div className="fr-chip"><span>Sterne</span><b>{state.stars}</b></div>
        <div className="fr-chip"><span>Levels</span><b>{state.levelsDone}</b></div>
      </section>
      {state.parent && (
        <div className="fr-mode">
          <div className="role-seg" role="radiogroup" aria-label="Spielmodus">
            <button type="button" role="radio" aria-checked={state.preview} className={state.preview ? "on" : ""} onClick={() => !state.preview && setMode(false)}>Vorschau</button>
            <button type="button" role="radio" aria-checked={!state.preview} className={!state.preview ? "on" : ""} onClick={() => state.preview && setMode(true)}>Live</button>
          </div>
          <span className="muted small">{state.preview ? "Vorschau: alles offen, ohne Runden, eigener Spielstand." : "Live: du spielst wie ein Kind, mit Runden und Frucht-XP."}</span>
          {modeErr && <span className="error">{modeErr}</span>}
        </div>
      )}
      {state.preview ? (
        <div className="card fr-banner">
          <b>Vorschau (Elternprofil)</b>
          <span>Alle Levels der ersten Welten sind offen, es braucht keine Runden und es gibt keine Frucht-XP. Die Kinder spielen mit Runden: {state.roundsPerStage} pro {fmt(state.stageXp)} Lern-XP.</span>
          <button className="btn small-btn" style={{ alignSelf: "flex-start", marginTop: "0.4rem" }} onClick={() => setDemo(true)}><Ic name="sparkles" size={15} /> Freischalt-Popup ansehen</button>
          {demo && <GameUnlock game={{ ...state, stage: Math.max(1, state.stage), rounds: state.roundsPerStage, activeLevel: null, first: true, unseen: 1 }} onDone={() => setDemo(false)} demo />}
        </div>
      ) : state.activeLevel ? (
        <a className="card fr-banner" href={`#/fructus/${state.activeLevel}`}>
          <b>Level {state.activeLevel - (Math.ceil(state.activeLevel / 10) - 1) * 10} in {worldName(Math.ceil(state.activeLevel / 10))} läuft</b>
          <span>noch {state.attemptsLeft} {state.attemptsLeft === 1 ? "Versuch" : "Versuche"} · weiterspielen</span>
        </a>
      ) : state.rounds === 0 ? (
        <div className="card fr-banner off">
          <b>Keine Spielrunden mehr</b>
          <span>Die nächsten {state.roundsPerStage} Runden gibt es bei {fmt(state.nextAt)} Lern-XP (noch {fmt(left)}).</span>
        </div>
      ) : (
        <p className="muted small">Jedes Level kostet eine Runde (bis zu {ATTEMPTS_PER_ROUND} Versuche). Nächste Runden bei {fmt(state.nextAt)} Lern-XP.</p>
      )}
      {state.worlds.map((w) => {
        const open = w.levels.some((l) => l.reached);
        return (
          <section key={w.world} className={"fr-world" + (open ? "" : " locked")} style={{ ["--h" as string]: hueOf(w.world) }}>
            <WorldScene world={w.world} />
            <div className="fr-world-head">
              <h2>{w.name} <span>{worldDesc(w.world)}</span></h2>
              {open ? <span className="fr-world-stars"><Ic name="star" size={14} /> {w.levels.reduce((n, l) => n + l.stars, 0)} / {w.levels.length * 3}</span> : <span className="fr-world-stars"><Ic name="lock" size={14} /> nach {worldName(w.world - 1)}</span>}
            </div>
            <div className="fr-levels">
              {w.levels.map((l) => {
                const startable = l.reached && (state.preview || (state.activeLevel ? state.activeLevel === l.id : state.rounds > 0));
                const label = <><b>{l.id - (w.world - 1) * 10}</b><StarRow n={l.stars} size={12} /></>;
                if (!l.reached) return <span key={l.id} className="fr-level off"><Ic name="lock" size={16} /></span>;
                return startable ? (
                  <a key={l.id} className={"fr-level" + (l.stars ? " done" : "") + (state.activeLevel === l.id ? " active" : "")} href={`#/fructus/${l.id}`}>{label}</a>
                ) : (
                  <span key={l.id} className={"fr-level dim" + (l.stars ? " done" : "")} title="Keine Runde frei">{label}</span>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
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
  tip: Special | null;
  bad: Pos[] | null;
};

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, reduced() ? ms * 0.35 : ms));
const same = (a: Pos | null, b: Pos | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

/** Hinweis beim ersten Entstehen einer Sonderfrucht (pro Gerät gemerkt). */
const TIP_KEY = (s: Special) => `fructus.tip.${s === "star" ? "star" : "arrow"}`;
const TIPS: Record<"arrow" | "star", { title: string; text: string }> = {
  arrow: { title: "Pfeil-Frucht!", text: "Aus vier gleichen entsteht eine Frucht mit Pfeil. Wird sie abgeräumt, verschwindet die ganze Reihe (↔) oder Spalte (↕)." },
  star: { title: "Sternfrucht!", text: "Aus fünf gleichen entsteht eine Sternfrucht. Tausche sie mit einer Frucht: Alle Früchte dieser Sorte verschwinden." },
};

function Legend() {
  return (
    <div className="fr-legend">
      <span><Fruit k={0} s="row" size={30} /> 4 gleiche: räumt Reihe oder Spalte ab</span>
      <span><Fruit k={0} s="star" size={30} /> 5 gleiche: räumt eine ganze Sorte ab</span>
    </div>
  );
}

function Play({ lv, best, state, onRetry, onResult }: { lv: Level; best: number; state: GameState; onRetry: () => void; onResult: () => void }) {
  const rnd = useMemo(() => rng(lv.seed + Math.floor(Math.random() * 1e6)), [lv.seed]);
  const init = useMemo<G>(
    () => ({
      board: newBoard(lv.kinds, rnd), score: 0, moves: lv.moves, coll: Array(lv.kinds).fill(0), popping: [], from: new Map(),
      phase: "intro", bonusUsed: false, sel: null, hint: null, combo: 0, msg: "", tip: null, bad: null,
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
  const [startErr, setStartErr] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ p: Pos; x: number; y: number; done: boolean } | null>(null);
  const running = state.activeLevel === lv.id;
  const attemptNo = running ? ATTEMPTS_PER_ROUND - state.attemptsLeft + 1 : 1;

  const goalMet = () => (lv.goal.type === "score" ? g.current.score >= lv.goal.target : g.current.coll[lv.goal.fruit] >= lv.goal.count);

  // Nach 7 s ohne Zug einen möglichen Zug zeigen
  useEffect(() => {
    if (st.phase !== "play" || st.hint) return;
    const t = setTimeout(() => upd({ hint: findMove(g.current.board) }), 7000);
    return () => clearTimeout(t);
  }, [st.phase, st.board, st.hint]); // eslint-disable-line

  async function begin() {
    setStartErr("");
    try {
      await api.gameStart(lv.id);
      upd({ phase: "play" });
      if (state.preview) return;
      onResult(); // Runden oben rechts und im Zustand nachführen
      window.dispatchEvent(new CustomEvent("adjuvo:fruit", { detail: 0 }));
    } catch (e) {
      setStartErr((e as Error).message);
    }
  }

  async function finish(win: boolean) {
    let score = g.current.score;
    if (win) score += g.current.moves * POINTS_PER_MOVE_LEFT;
    upd({ score, phase: win ? "won" : "lost" });
    try {
      setResult(await api.gameResult({ level: lv.id, score, goalMet: win }));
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
    let tip: Special | null = null;
    let step = resolveStep(bd, forced, [b, a], lv.kinds, rnd);
    while (step) {
      const s = step;
      for (const sp of s.specials) if (!tip && !localStorage.getItem(TIP_KEY(sp))) tip = sp;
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
    if (tip) {
      localStorage.setItem(TIP_KEY(tip), "1");
      return upd({ tip, phase: "busy" });
    }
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
  const nextLv = levelById(lv.id + 1);
  const roundsLeft = result ? result.rounds : state.rounds;

  return (
    <div className="fr-play" style={{ ["--h" as string]: hueOf(lv.world) }}>
      <WorldScene world={lv.world} />
      <div className="fr-top">
        <a className="btn small-btn" href="#/fructus"><Ic name="back" size={16} /> Levelkarte</a>
        <span className="fr-where"><b>{worldName(lv.world)}</b> · Level {lv.index}</span>
        <StarRow n={best} />
      </div>

      <div className="fr-hud">
        <div className="fr-moves"><b>{st.moves}</b><span>Züge</span></div>
        <div className="fr-goal">
          <div className="fr-goal-row">
            <span className="fr-goal-label">
              {lv.goal.type === "collect" && <Fruit k={lv.goal.fruit} size={24} />}
              {goalText(lv.goal)}
            </span>
            <b>{goalNow} / {goalMax}</b>
          </div>
          <div className="fr-goalbar"><div style={{ width: `${(goalNow / goalMax) * 100}%` }} /></div>
          <div className="fr-score">
            <span>{fmt(st.score)}</span>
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
        {st.msg && <p className="fr-msg">{st.msg}</p>}

        {st.phase === "intro" && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <h2 className="fr-title">{worldName(lv.world)} · Level {lv.index}</h2>
              {lv.goal.type === "collect" ? (
                <p className="fr-big-goal"><Fruit k={lv.goal.fruit} size={44} /> {lv.goal.count} × {FRUITS[lv.goal.fruit]}</p>
              ) : (
                <p className="fr-big-goal">{fmt(lv.goal.target)} Punkte</p>
              )}
              <p className="muted">in {lv.moves} Zügen · Sterne ab {lv.stars.map(fmt).join(" / ")} Punkten</p>
              <Legend />
              <p className="fr-cost">{state.preview ? "Vorschau: keine Runde nötig" : running ? `Versuch ${attemptNo} von ${ATTEMPTS_PER_ROUND}` : `Kostet 1 Runde · du hast ${roundsText(state.rounds)}`}</p>
              {startErr && <p className="error">{startErr}</p>}
              <button className="btn primary fr-go" onClick={begin}>Los geht’s</button>
            </div>
          </div>
        )}

        {st.tip && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <Fruit k={0} s={st.tip} size={64} />
              <h2 className="fr-title">{TIPS[st.tip === "star" ? "star" : "arrow"].title}</h2>
              <p>{TIPS[st.tip === "star" ? "star" : "arrow"].text}</p>
              <button className="btn primary fr-go" onClick={() => upd({ tip: null, phase: "play" })}>Verstanden</button>
            </div>
          </div>
        )}

        {st.phase === "out" && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <h2 className="fr-title">Keine Züge mehr</h2>
              <p className="muted">Noch {goalMax - goalNow} bis zum Ziel.</p>
              {!st.bonusUsed && !noCards && (
                <button className="btn primary fr-go" onClick={startBonus}>
                  <Ic name="sparkles" size={16} /> Bonus-Frage: +{BONUS_MOVES} Züge
                </button>
              )}
              {noCards && <p className="muted small">Für die Bonus-Frage braucht es zuerst Karten in einem Fach.</p>}
              <button className="btn" onClick={() => finish(false)}>Versuch beenden</button>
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
              <h2 className="fr-title big">Geschafft!</h2>
              <div className="fr-result-stars">
                {[1, 2, 3].map((i) => (
                  <span key={i} className={i <= earnedStars ? "on" : ""} style={{ animationDelay: `${0.25 * i}s` }}><Ic name="star" size={50} stroke={2} /></span>
                ))}
              </div>
              <p><b>{fmt(st.score)}</b> Punkte{st.moves > 0 ? ` (inkl. ${st.moves} × ${POINTS_PER_MOVE_LEFT} für übrige Züge)` : ""}</p>
              {result && (result.preview ? <p className="muted small">Vorschau: Frucht-XP gibt es nur in Kinder-Profilen.</p> : result.xp > 0 ? <p className="cele-bonus">+{result.xp} Frucht-XP</p> : <p className="muted small">Keine neuen Sterne, deshalb keine Frucht-XP.</p>)}
              {result && !result.preview && <p className="fr-cost">{roundsLeft > 0 ? `Noch ${roundsText(roundsLeft)}` : "Das war deine letzte Runde. Weiterlernen bringt neue!"}</p>}
              <div className="row gap center">
                <a className="btn" href="#/fructus">Levelkarte</a>
                {result && (result.preview || roundsLeft > 0) && nextLv && <a className="btn primary" href={`#/fructus/${lv.id + 1}`}>Nächstes Level</a>}
              </div>
            </div>
          </div>
        )}

        {st.phase === "lost" && (
          <div className="fr-overlay">
            <div className="fr-panel">
              <h2 className="fr-title">Knapp daneben</h2>
              {result && !result.roundOver ? (
                <>
                  <p className="muted">{result.preview ? "Vorschau: beliebig viele Versuche." : `Du hast noch ${result.attemptsLeft} ${result.attemptsLeft === 1 ? "Versuch" : "Versuche"} in dieser Runde.`}</p>
                  <div className="row gap center">
                    <a className="btn" href="#/fructus">Später</a>
                    <button className="btn primary" onClick={onRetry}><Ic name="refresh" size={16} /> Nochmal</button>
                  </div>
                </>
              ) : result ? (
                <>
                  <p className="muted">Die Runde ist vorbei. {roundsLeft > 0 ? `Du hast noch ${roundsText(roundsLeft)}.` : "Weiterlernen bringt neue Runden!"}</p>
                  <a className="btn primary" href="#/fructus">Levelkarte</a>
                </>
              ) : (
                <p className="muted">Speichert …</p>
              )}
            </div>
          </div>
        )}
      </div>
      <p className="fr-help">Wischen oder zwei Früchte nacheinander antippen.</p>
    </div>
  );
}
