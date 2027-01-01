import { useEffect, useState } from "react";
import { api } from "../api";
import { Ic } from "../icons";
import { Stars } from "../Celebration";
import { Fruit } from "./Fruit";
import { GAME_STAGE_XP, LEVELS_PER_WORLD, worldDesc, worldName } from "../../shared/game-levels";
import type { GameSummary } from "../../shared/types";

const fmt = (n: number) => n.toLocaleString("de-CH");

/** Pille oben rechts: Frucht-XP mit wippender Kirsche. Gesperrt → Klick öffnet die Vorschau. */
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
  const locked = game.stage < 1;
  return (
    <>
      <a
        className={"pill fruit" + (locked ? " locked" : "") + (bump ? " bump" : "")}
        href="#/fructus"
        onClick={(e) => {
          if (!locked) return;
          e.preventDefault();
          setOpen(true);
        }}
        title={locked ? `Fructus: ab ${fmt(GAME_STAGE_XP)} Lern-XP` : "Frucht-XP aus Fructus"}
      >
        <span className="cherry-swing"><Fruit k={0} size={20} /></span>
        {locked ? (
          <>
            <span className="pill-unit">Fructus</span>
            <Ic name="lock" size={13} stroke={2.4} />
          </>
        ) : (
          <>
            <b>{fmt(game.fruitXp)}</b> <span className="pill-unit">Frucht-XP</span>
          </>
        )}
        {bump > 0 && <span className="fruit-plus">+{bump}</span>}
      </a>
      {open && <FructusPreview game={game} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Kleine Szene: Kirsche tauschen, drei in einer Reihe verschwinden, neue fallen nach. */
export function MiniBoard() {
  // 4×4; Reihe 2: Kirsche, Kirsche, Zitrone, Traube. Die Kirsche darüber tauscht mit der Zitrone.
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
  const pct = Math.min(100, Math.round((game.learnXp / game.nextAt) * 100));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="cele-backdrop" onClick={onClose} role="dialog" aria-label="Fructus Vorschau">
      <div className="cele-card fructus-card" onClick={(e) => e.stopPropagation()}>
        <MiniBoard />
        <h1>Fructus</h1>
        <p className="muted">Das Früchte-Spiel als Belohnung: Früchte tauschen, drei gleiche in eine Reihe bringen, Levels schaffen und Frucht-XP sammeln.</p>
        <div className="fructus-progress">
          <div className="bar goal-bar"><div style={{ width: `${pct}%` }} /></div>
          <p>
            <b>{fmt(game.learnXp)}</b> / {fmt(game.nextAt)} Lern-XP · noch <b>{fmt(Math.max(0, game.nextAt - game.learnXp))}</b>
          </p>
        </div>
        <p className="muted small">
          Welt 1: <b>{worldName(1)}</b> ({worldDesc(1).replace(/^D/, "d")}) mit {LEVELS_PER_WORLD} Levels. Alle {fmt(game.stageXp)} Lern-XP kommt eine neue Welt dazu. Serien-Boni zählen nicht.
        </p>
        <button className="btn primary" onClick={onClose}>Weiterlernen</button>
      </div>
    </div>
  );
}

/** Grosses Popup, wenn eine neue Stufe (Welt) erreicht ist. Einmal pro Stufe. */
export function GameUnlock({ game, onDone }: { game: GameSummary; onDone: () => void }) {
  const stage = game.unseen;
  const first = game.levelsDone === 0 && game.fruitXp === 0;
  const close = (play: boolean) => {
    api.gameSeen().catch(() => {});
    onDone();
    if (play) location.hash = "#/fructus";
  };
  const title = first ? "Fructus ist frei!" : "Neue Welt freigeschaltet!";
  const text = first
    ? stage > 1
      ? `Du hast schon ${fmt(game.learnXp)} Lern-XP gesammelt. Als Belohnung warten ${stage} Welten mit je ${LEVELS_PER_WORLD} Levels.`
      : game.learnXp >= GAME_STAGE_XP
        ? `Du hast ${fmt(GAME_STAGE_XP)} Lern-XP gesammelt. Als Belohnung wartet ein Früchte-Spiel mit ${LEVELS_PER_WORLD} Levels.`
        : "Vorschau: Das Früchte-Spiel ist zum Ausprobieren freigeschaltet."
    : `${fmt(stage * GAME_STAGE_XP)} Lern-XP! ${LEVELS_PER_WORLD} neue Levels warten auf dich.`;
  return (
    <div className="cele-backdrop" role="dialog" aria-label={title}>
      <div className="cele-card fructus-card">
        <Stars n={30} spread={260} />
        <span className="cele-fruit cherry-swing"><Fruit k={0} size={72} /></span>
        <h1>{title}</h1>
        <p className="cele-bonus">{worldName(stage)} · {worldDesc(stage)}</p>
        <p className="muted">{text}</p>
        <div className="row gap center">
          <button className="btn" onClick={() => close(false)}>Später</button>
          <button className="btn primary" onClick={() => close(true)}>Jetzt spielen</button>
        </div>
      </div>
    </div>
  );
}
