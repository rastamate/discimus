import { useEffect, useState } from "react";
import { api, userStore, type User } from "../api";
import { Ic } from "../icons";
import { fmtDate, modeLabel } from "../util";
import { SUBJECT_LIST, subjectConfig } from "../../shared/subjects";
import type { Stats } from "../../shared/types";
import { WeekGoal } from "./Parent";
import { Fruit } from "../game/Fruit";
import { FructusPreview } from "../game/FructusPill";

const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const dayOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const short = (iso: string) => `${WD[dayOf(iso).getDay()]} ${iso.slice(8)}.${iso.slice(5, 7)}.`;

/** Fortschritt des gewählten Profils: Serie, Gesamt-XP, Meilensteine, Verlauf der letzten Wochen. */
export function Progress() {
  const [s, setS] = useState<Stats | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [err, setErr] = useState("");
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    api.stats().then(setS).catch((e) => setErr(e.message));
    api.users().then((l) => setMe(l.find((u) => u.id === userStore.get()) ?? l[0] ?? null)).catch(() => {});
  }, []);

  if (err) return <p className="error">{err}</p>;
  if (!s) return <p className="muted">Lädt …</p>;

  const k = s.streak;
  const todayPct = Math.min(100, Math.round((s.today / k.minXp) * 100));
  const ring = 2 * Math.PI * 38;
  const last30 = s.history.slice(-30);
  const max = Math.max(k.minXp * 2, ...last30.map((h) => h.xp));
  const learnedDays = s.history.filter((h) => h.ok).length;

  // Heatmap: Wochen als Spalten, Montag oben
  const lead = (dayOf(s.history[0].day).getDay() + 6) % 7;
  const heat = [...Array(lead).fill(null), ...s.history];
  const level = (xp: number) => (xp <= 0 ? 0 : xp < k.minXp ? 1 : xp < 150 ? 2 : xp < 300 ? 3 : 4);
  const maxSubject = Math.max(1, ...s.subjects.map((x) => x.xp));

  return (
    <>
      <header className="page-head">
        <div>
          <div className="title-row">
            {me && <span className="avatar big" style={{ ["--c" as string]: me.color }}>{me.name.charAt(0).toUpperCase()}</span>}
            <div>
              <h1>{me ? `Fortschritt von ${me.name}` : "Fortschritt"}</h1>
              <p className="muted">Streak, XP und Verlauf über alle Fächer</p>
            </div>
          </div>
        </div>
      </header>
      <WeekGoal />

      <section className="prog-hero">
        <div className="card streak-card">
          <div className="ring-wrap">
            <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
              <circle cx="48" cy="48" r="38" fill="none" stroke="var(--panel2)" strokeWidth="9" />
              <circle cx="48" cy="48" r="38" fill="none" stroke={k.todayDone ? "var(--good)" : "var(--accent)"} strokeWidth="9" strokeLinecap="round"
                strokeDasharray={ring} strokeDashoffset={ring * (1 - todayPct / 100)} transform="rotate(-90 48 48)" style={{ transition: "stroke-dashoffset 0.6s" }} />
            </svg>
            <span className={"ring-flame" + (k.todayDone ? " on" : "")}><Ic name="flame" size={34} stroke={2.2} /></span>
          </div>
          <div>
            <div className="streak-num">{k.current} <small>{k.current === 1 ? "Tag" : "Tage"} in Folge</small></div>
            <p className="muted">
              {k.todayDone ? "Heute geschafft!" : `Noch ${Math.max(0, k.minXp - s.today)} XP, dann zählt der heutige Tag.`}
            </p>
            <p className="muted small">Ein Tag zählt ab {k.minXp} XP{k.weekendPause ? ", das Wochenende ist Pause" : ""}. Beste Serie: <b>{k.best}</b> {k.best === 1 ? "Tag" : "Tage"}.</p>
          </div>
        </div>

        <div className="prog-tiles">
          <div className="card stat">
            <span className="tile" style={{ ["--c" as string]: "#14a394" }}><Ic name="trophy" size={22} /></span>
            <span className="stat-label">XP gesamt</span>
            <span className="stat-value">{s.total}</span>
            {s.bonusTotal > 0 && <span className="muted small">davon {s.bonusTotal} Serien-Bonus</span>}
          </div>
          <div className="card stat">
            <span className="tile" style={{ ["--c" as string]: "#e0a100" }}><Ic name="star" size={22} /></span>
            <span className="stat-label">Heute</span>
            <span className="stat-value">{s.today}</span>
            <div className="bar"><div style={{ width: `${todayPct}%` }} /></div>
          </div>
          <div className="card stat">
            <span className="tile" style={{ ["--c" as string]: "#8b6cf0" }}><Ic name="calendar" size={22} /></span>
            <span className="stat-label">Lerntage (12 Wochen)</span>
            <span className="stat-value">{learnedDays}</span>
          </div>
        </div>
      </section>

      <section>
        <h2>Meilensteine</h2>
        <div className="card">
          <div className="ladder">
            {k.milestones.map((m, i) => {
              const reached = k.current >= m.days;
              const next = k.next?.days === m.days;
              return (
                <div key={m.days} className={"rung" + (reached ? " done" : "") + (next ? " next" : "")}>
                  <span className="rung-star"><Ic name="star" size={22} /></span>
                  <b>{m.days}</b>
                  <small>Tage</small>
                  <span className="rung-bonus">+{m.bonus}</span>
                  {i < k.milestones.length - 1 && <span className="rung-line" />}
                </div>
              );
            })}
          </div>
          <p className="muted small" style={{ marginTop: "0.8rem" }}>
            {k.next
              ? `Noch ${k.next.left} ${k.next.left === 1 ? "Tag" : "Tage"} bis ${k.next.days} Tage in Folge: +${k.next.bonus} Bonus-XP.`
              : "Alle Meilensteine dieser Serie erreicht. Grossartig!"}{" "}
            Jeder Bonus gibt es einmal pro Serie.
          </p>
        </div>
      </section>

      <section>
        <h2>Verlauf: letzte 30 Tage</h2>
        <div className="card">
          <div className="chart" role="img" aria-label="XP pro Tag der letzten 30 Tage">
            <div className="chart-line" style={{ bottom: `${(k.minXp / max) * 100}%` }}><span>{k.minXp} XP</span></div>
            {last30.map((h) => (
              <div key={h.day} className="chart-col" title={`${short(h.day)}: ${h.xp} XP`}>
                <div className={"chart-bar" + (h.ok ? " ok" : h.xp > 0 ? " part" : "")} style={{ height: `${Math.max(h.xp > 0 ? 4 : 0, (h.xp / max) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="chart-axis"><span>{short(last30[0].day)}</span><span>heute</span></div>
          <p className="muted small">Grün = Serientag (ab {k.minXp} XP), orange = gelernt, aber unter der Schwelle.</p>
        </div>
      </section>

      <div className="dash-cols">
        <section>
          <h2>Aktivität: 12 Wochen</h2>
          <div className="card heat-card">
            <div className="heat-days"><span>Mo</span><span /><span>Mi</span><span /><span>Fr</span><span /><span>So</span></div>
            <div className="heat">
              {heat.map((h, i) => (
                <i key={i} className={h ? `l${level(h.xp)}` : "blank"} title={h ? `${short(h.day)}: ${h.xp} XP` : ""} />
              ))}
            </div>
          </div>
        </section>

        <section>
          <h2>XP nach Fach</h2>
          <div className="card">
            {s.subjects.length === 0 && <p className="muted">Noch keine XP.</p>}
            {s.subjects.map((x) => {
              const c = subjectConfig(x.id) ?? SUBJECT_LIST[0];
              return (
                <div key={x.id} className="subj-bar">
                  <span className="subj-name">{c.label}</span>
                  <div className="bar"><div style={{ width: `${(x.xp / maxSubject) * 100}%`, background: c.color }} /></div>
                  <b>{x.xp}</b>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {s.game.enabled && <section>
        <h2>Fructus</h2>
        <div className="card fr-prog">
          <span className="cherry-swing"><Fruit k={0} size={44} /></span>
          {s.game.rounds === 0 && !s.game.activeLevel && s.game.levelsDone === 0 ? (
            <div className="fr-prog-body">
              <p><b>{s.game.learnXp.toLocaleString("de-CH")}</b> / {s.game.nextAt.toLocaleString("de-CH")} Lern-XP bis zu {s.game.roundsPerStage} Spielrunden</p>
              <div className="bar goal-bar"><div style={{ width: `${Math.min(100, ((s.game.learnXp % s.game.stageXp) / s.game.stageXp) * 100)}%` }} /></div>
              <button className="btn small-btn" onClick={() => setPreview(true)}>Vorschau</button>
            </div>
          ) : (
            <div className="fr-prog-body">
              <p>
                <b>{s.game.fruitXp}</b> Frucht-XP · {s.game.rounds + (s.game.activeLevel ? 1 : 0)} Runden · {s.game.levelsDone} Levels · {s.game.stars} Sterne
              </p>
              <p className="muted small">Nächste {s.game.roundsPerStage} Runden bei {s.game.nextAt.toLocaleString("de-CH")} Lern-XP (noch {(s.game.nextAt - s.game.learnXp).toLocaleString("de-CH")}). Frucht-XP zählen nicht zum Total.</p>
              <a className="btn primary small-btn" href="#/fructus">Spielen</a>
            </div>
          )}
        </div>
        {preview && <FructusPreview game={s.game} onClose={() => setPreview(false)} />}
      </section>}

      {s.recent.length > 0 && (
        <section>
          <h2>Zuletzt geübt</h2>
          <div className="card list">
            {s.recent.map((r, i) => (
              <div key={i} className="list-row">
                <span>
                  {modeLabel[r.mode] ?? r.mode}
                  <span className="muted small"> · {subjectConfig(r.subject)?.label ?? r.subject} · {fmtDate(r.ts)}</span>
                </span>
                <span className="muted nowrap">{r.correct}/{r.total} · +{r.xp} XP</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
