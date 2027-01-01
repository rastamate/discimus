import { useEffect, useState } from "react";
import { api } from "../api";
import { Stars } from "../Celebration";
import { Fruit } from "./Fruit";
import { ATTEMPTS_PER_ROUND, GAME_STAGE_XP } from "../../shared/game-levels";
import type { GameSummary } from "../../shared/types";

const fmt = (n: number) => n.toLocaleString("de-CH");
export const canPlay = (g: GameSummary) => g.enabled && (g.preview || g.rounds > 0 || !!g.activeLevel);

/** Pille oben rechts: Frucht-XP und Runden mit wippender Kirsche. Ohne Runden → Vorschau. Ausgeschaltet → nichts. */
export function FructusPill({ game }: { game: GameSummary }) {
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const xp = Number((e as CustomEvent<number>).detail) || 0;
      if (xp <= 0) return;
      setBump(xp);
      clearTimeout(t);
      t = setTimeout(() => setBump(0), 1800);
    };
    window.addEventListener("adjuvo:fruit", on);
    return () => {
      window.removeEventListener("adjuvo:fruit", on);
      clearTimeout(t);
    };
  }, []);
  if (!game.enabled) return null;
  const play = canPlay(game);
  const rounds = game.rounds + (game.activeLevel ? 1 : 0);
  return (
    <>
      <a
        className={"pill fruit" + (play ? " ready" : " locked") + (bump ? " bump" : "")}
        href="#/fructus"
        onClick={(e) => {
          if (play) return;
          e.preventDefault();
          setOpen(true);
        }}
        title={game.preview ? "Fructus-Vorschau (Elternprofil)" : play ? `Fructus: ${rounds} ${rounds === 1 ? "Runde" : "Runden"} bereit` : `Nächste Spielrunden bei ${fmt(game.nextAt)} Lern-XP`}
      >
        <span className="cherry-swing"><Fruit k={0} size={20} /></span>
        <b>{fmt(game.fruitXp)}</b>
        {game.preview ? <span className="pill-rounds">Vorschau</span> : play ? <span className="pill-rounds">{rounds} {rounds === 1 ? "Runde" : "Runden"}</span> : <span className="pill-unit">Frucht-XP</span>}
        {bump > 0 && <span className="fruit-plus">+{bump}</span>}
      </a>
      {open && <FructusPreview game={game} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Kleine Szene: Kirsche tauschen, drei in einer Reihe verschwinden, neue fallen nach. */
export function MiniBoard() {
  const grid = [
    [4, 5, 3, 2],
    [5, 2, 0, 3],
    [0, 0, 1, 2],
    [3, 4, 5, 1],
  ];
  const cls = (r: number, c: number) => (r === 2 && c < 2 ? " mini-a" : r === 1 && c === 2 ? " mini-c" : r === 2 && c === 2 ? " mini-l" : "");
  return (
    <div className="mini-board" aria-hidden="true">
      {grid.map((row, r) =>
        row.map((k, c) => (
          <span key={`${r}-${c}`} className={"mini-cell" + cls(r, c)} style={{ top: `${r * 25}%`, left: `${c * 25}%` }}>
            <Fruit k={k} size="100%" />
          </span>
        )),
      )}
      <span className="mini-points">+30</span>
    </div>
  );
}

export function FructusPreview({ game, onClose }: { game: GameSummary; onClose: () => void }) {
  const pct = Math.min(100, Math.round(((game.learnXp % game.stageXp) / game.stageXp) * 100));
  const played = game.levelsDone > 0 || game.fruitXp > 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="cele-backdrop" onClick={onClose} role="dialog" aria-label="Fructus">
      <div className="cele-card fructus-card fr-pop" onClick={(e) => e.stopPropagation()}>
        <MiniBoard />
        <h1 className="fr-title">Fructus</h1>
        <p className="muted">
          {played
            ? "Deine Spielrunden sind aufgebraucht. Lerne weiter, dann gibt es neue."
            : "Das Früchte-Spiel als Belohnung: Früchte tauschen, drei gleiche in eine Reihe bringen, Levels schaffen und Frucht-XP sammeln."}
        </p>
        <div className="fructus-progress">
          <div className="bar goal-bar"><div style={{ width: `${pct}%` }} /></div>
          <p>
            <b>{fmt(game.learnXp)}</b> / {fmt(game.nextAt)} Lern-XP · noch <b>{fmt(Math.max(0, game.nextAt - game.learnXp))}</b>
          </p>
        </div>
        <p className="muted small">
          Alle {fmt(game.stageXp)} Lern-XP gibt es <b>{game.roundsPerStage} Spielrunden</b>. Eine Runde ist ein Level mit bis zu {ATTEMPTS_PER_ROUND} Versuchen. Serien-Boni zählen nicht.
        </p>
        <div className="row gap center">
          {played && <a className="btn" href="#/fructus" onClick={onClose}>Levelkarte</a>}
          <button className="btn primary" onClick={onClose}>Weiterlernen</button>
        </div>
      </div>
    </div>
  );
}

/** Grosses Popup, wenn eine neue 5000er-Stufe erreicht ist (neue Runden). Einmal pro Stufe. */
export function GameUnlock({ game, onDone, demo }: { game: GameSummary; onDone: () => void; demo?: boolean }) {
  const close = (play: boolean) => {
    if (!demo) api.gameSeen().catch(() => {});
    onDone();
    if (play) location.hash = "#/fructus";
  };
  const first = game.first;
  const title = first ? "Fructus ist frei!" : "Neue Spielrunden!";
  const text = first
    ? `Du hast ${fmt(Math.max(GAME_STAGE_XP, game.stage * GAME_STAGE_XP))} Lern-XP gesammelt. Als Belohnung wartet ein Früchte-Spiel.`
    : `${fmt(game.stage * GAME_STAGE_XP)} Lern-XP geschafft. Zeit für eine Spielpause!`;
  const rounds = game.rounds + (game.activeLevel ? 1 : 0);
  return (
    <div className="cele-backdrop" role="dialog" aria-label={title}>
      <div className="cele-card fructus-card fr-pop">
        <Stars n={30} spread={260} />
        <span className="cele-fruit cherry-swing"><Fruit k={0} size={72} /></span>
        <h1 className="fr-title">{title}</h1>
        <p className="cele-bonus">{rounds} {rounds === 1 ? "Runde" : "Runden"} bereit</p>
        <p className="muted">{text} Eine Runde ist ein Level mit bis zu {ATTEMPTS_PER_ROUND} Versuchen.</p>
        <div className="row gap center">
          <button className="btn" onClick={() => close(false)}>Später</button>
          <button className="btn primary" onClick={() => close(true)}>Jetzt spielen</button>
        </div>
      </div>
    </div>
  );
}
