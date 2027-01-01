import { useEffect, useState, type ReactNode } from "react";
import { api, unlockWith, type User } from "../api";
import { ProfileDialog, gameLine } from "../ProfileDialog";
import { ParentSettings } from "./ParentSettings";
import { Ic } from "../icons";
import { subjectOrDefault } from "../../shared/subjects";

/** Zeigt den Inhalt nur, wenn keine PIN gesetzt ist oder entsperrt wurde; sonst eine Seite mit PIN-Feld. */
export function ParentGate({ children, inline }: { children: ReactNode; inline?: boolean }) {
  const [st, setSt] = useState<{ hasPin: boolean; unlocked: boolean; minutes: number } | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const load = () => api.parentStatus().then(setSt).catch(() => setSt({ hasPin: false, unlocked: true, minutes: 15 }));
  useEffect(() => {
    load();
    window.addEventListener("adjuvo:parent", load);
    return () => window.removeEventListener("adjuvo:parent", load);
  }, []);
  if (!st) return <p className="muted">Lädt …</p>;
  if (!st.hasPin || st.unlocked) return <>{children}</>;
  return (
    <form className={"card gate" + (inline ? " inline" : "")} onSubmit={async (e) => { e.preventDefault(); setErr(""); try { await unlockWith(pin); setPin(""); } catch (x) { setErr((x as Error).message); setPin(""); } }}>
      <span className="tile big" style={{ ["--c" as string]: "#ef5a33" }}><Ic name="lock" size={30} /></span>
      <h2>Nur für Eltern</h2>
      <p className="muted">{inline ? "Das ist gesperrt. " : ""}Gib deine Eltern-PIN ein (die PIN eines Elternprofils). Danach ist dieses Gerät {st.minutes} Minuten entsperrt.</p>
      <input className="answer-input pin-input" type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={8} placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      {err && <p className="error">{err}</p>}
      <div className="row gap center">
        {!inline && <a className="btn" href="#/">Zurück</a>}
        <button className="btn primary" type="submit" disabled={pin.length < 4}>Entsperren</button>
      </div>
    </form>
  );
}

const fmtWeek = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.`;

type Ov = Awaited<ReturnType<typeof api.parentOverview>>;

/** Eltern-Bereich: Wochenziel pro Kind und Verlauf der letzten Wochen. */
export function Parent() {
  const [ov, setOv] = useState<Ov | null>(null);
  const [pinSet, setPinSet] = useState(true);
  const [err, setErr] = useState("");
  const load = () => api.parentOverview().then(setOv).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    api.parentStatus().then((s) => setPinSet(s.hasPin)).catch(() => {});
  }, []);
  const [users, setUsers] = useState<User[]>([]);
  const [editing, setEditing] = useState<User | null>(null);
  useEffect(() => {
    api.users().then(setUsers).catch(() => {});
  }, [ov]);

  if (err) return <p className="error">{err}</p>;
  if (!ov) return <p className="muted">Lädt …</p>;

  return (
    <>
      <div className="row between">
        <h1 style={{ margin: 0 }}>Eltern-Bereich</h1>
        {pinSet && <button className="btn" onClick={() => api.parentLock().then(() => (location.hash = "#/"))}><Ic name="lock" size={16} /> Jetzt sperren</button>}
      </div>
      <h2>Kinder</h2>
      <p className="muted">Übersicht pro Kind (Woche von Montag bis Sonntag). Wochenziel, Stimmen, Fructus und alles Weitere stellst du über «Einstellungen» beim Kind ein. Serien-Boni und Frucht-XP zählen nicht mit.</p>
      {!pinSet && <p className="card notice"><Ic name="lock" size={16} /> Noch kein Elternprofil hat eine PIN, deshalb können alle alles ändern. Stelle weiter unten unter «Profile» bei deinem Profil die Rolle «Elternteil» ein und vergib eine PIN.</p>}

      {ov.users.length === 0 && <p className="card notice">Alle Profile sind als Elternteil markiert. Stelle unten unter «Profile» bei mindestens einem Profil die Rolle «Kind» ein.</p>}
      {ov.users.map((u) => {
        const now = u.weeks[u.weeks.length - 1];
        const pct = u.goal ? Math.min(100, Math.round((now.xp / u.goal) * 100)) : 0;
        const max = Math.max(u.goal, ...u.weeks.map((w) => w.xp), 20);
        return (
          <div key={u.id} className="card parent-card">
            <div className="row gap" style={{ alignItems: "center" }}>
              <span className="avatar" style={{ ["--c" as string]: u.color }}>{u.name.charAt(0).toUpperCase()}</span>
              <strong style={{ fontSize: "1.2rem" }}>{u.name}</strong>
              <span className="muted small">{u.days} {u.days === 1 ? "Lerntag" : "Lerntage"} diese Woche</span>
              <button className="btn small-btn parent-edit" onClick={() => setEditing(users.find((x) => x.id === u.id) ?? null)} disabled={!users.length}><Ic name="sliders" size={15} /> Einstellungen</button>
            </div>

            <div className="goal-line">
              <span><b>{now.xp}</b> {u.goal ? `von ${u.goal} XP (Wochenziel)` : "XP diese Woche · kein Wochenziel"}</span>
              {u.goal > 0 && <b>{pct} %</b>}
            </div>
            <div className="bar goal-bar"><div style={{ width: `${pct}%`, background: pct >= 100 ? "var(--good)" : undefined }} /></div>

            <div className="weeks">
              {u.weeks.map((w, i) => (
                <div key={w.week} className="week-col" title={`Woche ab ${fmtWeek(w.week)}: ${w.xp} XP`}>
                  <span className="week-xp">{w.xp}</span>
                  <div className="week-bar"><div className={u.goal && w.xp >= u.goal ? "hit" : i === u.weeks.length - 1 ? "now" : ""} style={{ height: `${Math.round((w.xp / max) * 100)}%` }} /></div>
                  <span className="week-lbl">{fmtWeek(w.week)}</span>
                </div>
              ))}
            </div>

            <p className="muted small parent-fructus">
              <b>Fructus:</b> {u.game.enabled ? `${gameLine(u.game.rounds + (u.game.activeLevel ? 1 : 0), u.game.levelsDone, u.game.fruitXp)} · nächste Runden bei ${u.game.nextAt.toLocaleString("de-CH")} Lern-XP` : "ausgeschaltet"}
            </p>

            {u.subjects.length > 0 && (
              <div className="chips" style={{ marginTop: "0.8rem" }}>
                {u.subjects.map((x) => {
                  const c = subjectOrDefault(x.id);
                  return <span key={x.id} className="chip" style={{ ["--c" as string]: c.color }}>{c.label} <b>{x.xp}</b></span>;
                })}
              </div>
            )}
          </div>
        );
      })}
      {editing && <ProfileDialog user={editing} canDelete={users.length > 1} onClose={() => setEditing(null)} onSaved={load} />}

      <ParentSettings onChange={load} />
    </>
  );
}

/** Wochenziel-Balken fürs Kind (nur sichtbar, wenn Eltern ein Ziel gesetzt haben). */
export function WeekGoal() {
  const [g, setG] = useState<{ goal: number; weekXp: number } | null>(null);
  useEffect(() => {
    api.goal().then(setG).catch(() => {});
  }, []);
  if (!g || !g.goal) return null;
  const pct = Math.min(100, Math.round((g.weekXp / g.goal) * 100));
  const done = g.weekXp >= g.goal;
  return (
    <section className="card week-goal">
      <div className="goal-line">
        <strong><Ic name={done ? "trophy" : "star"} size={18} /> Wochenziel</strong>
        <span><b>{g.weekXp}</b> / {g.goal} XP</span>
      </div>
      <div className="bar goal-bar"><div style={{ width: `${pct}%`, background: done ? "var(--good)" : undefined }} /></div>
      <p className="muted small" style={{ margin: "0.4rem 0 0" }}>{done ? "Geschafft! Super gemacht." : `Noch ${g.goal - g.weekXp} XP bis Sonntag.`}</p>
    </section>
  );
}
