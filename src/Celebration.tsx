import { useEffect, useMemo, useState } from "react";
import { Ic } from "./icons";
import type { StreakEvent } from "../shared/types";

const STAR = "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8l-6.2 3.2L7 14.2 2 9.3l6.9-1z";

/** Streut Sterne aus der Mitte (CSS-Animation; bei „Bewegung reduzieren“ ausgeblendet). */
export function Stars({ n, spread }: { n: number; spread: number }) {
  const stars = useMemo(
    () =>
      Array.from({ length: n }, (_, i) => ({
        a: (360 / n) * i + Math.random() * 14,
        d: spread * (0.55 + Math.random() * 0.6),
        s: 14 + Math.random() * 20,
        delay: Math.random() * 0.25,
        gold: i % 3 !== 0,
      })),
    [n, spread],
  );
  return (
    <div className="stars" aria-hidden="true">
      {stars.map((s, i) => (
        <svg
          key={i}
          className="star"
          viewBox="0 0 24 24"
          width={s.s}
          height={s.s}
          style={{ ["--a" as string]: `${s.a}deg`, ["--d" as string]: `${s.d}px`, animationDelay: `${s.delay}s` }}
        >
          <path d={STAR} fill={s.gold ? "#ffcc33" : "#ff9a5a"} />
        </svg>
      ))}
    </div>
  );
}

/** Zeigt Serien-Ereignisse: kleiner Hinweis bei einem neuen Serientag, grosse Karte mit Sternen bei einem Meilenstein. */
export function Celebration() {
  const [ev, setEv] = useState<StreakEvent | null>(null);

  useEffect(() => {
    const on = (e: Event) => setEv((e as CustomEvent<StreakEvent>).detail);
    window.addEventListener("adjuvo:streak", on);
    return () => window.removeEventListener("adjuvo:streak", on);
  }, []);

  useEffect(() => {
    if (!ev) return;
    const t = setTimeout(() => setEv(null), ev.milestone ? 5200 : 3200);
    return () => clearTimeout(t);
  }, [ev]);

  if (!ev) return null;

  if (ev.milestone)
    return (
      <div className="cele-backdrop" onClick={() => setEv(null)} role="dialog" aria-label={`${ev.milestone} Tage in Folge`}>
        <div className="cele-card">
          <Stars n={30} spread={260} />
          <span className="cele-flame"><Ic name="flame" size={54} stroke={2.2} /></span>
          <h1>{ev.milestone} Tage in Folge!</h1>
          <p className="cele-bonus">+{ev.bonus} Bonus-XP</p>
          <p className="muted">Du lernst jeden Tag. Weiter so!</p>
          <button className="btn primary" onClick={() => setEv(null)}>Super</button>
        </div>
      </div>
    );

  return (
    <div className="streak-toast" role="status">
      <Stars n={10} spread={70} />
      <span className="toast-flame"><Ic name="flame" size={26} stroke={2.2} /></span>
      <span>
        <strong>Tag geschafft!</strong>
        <small>{ev.days === 1 ? "Der erste Tag deiner Serie" : `${ev.days} Tage in Folge`}</small>
      </span>
    </div>
  );
}
