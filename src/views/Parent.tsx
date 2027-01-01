import { useEffect, useState, type ReactNode } from "react";
import { api, unlockWith } from "../api";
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
      <p className="muted">{inline ? "Die weiteren Einstellungen sind gesperrt. " : ""}Gib die Eltern-PIN ein. Danach ist dieses Gerät {st.minutes} Minuten entsperrt.</p>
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
const PRESETS = [0, 500, 1000, 1500, 2000, 2500, 3000];

type Ov = Awaited<ReturnType<typeof api.parentOverview>>;

/** Eltern-Bereich: Wochenziel pro Kind und Verlauf der letzten Wochen. */
export function Parent() {
  const [ov, setOv] = useState<Ov | null>(null);
  const [pinSet, setPinSet] = useState(true);
  const [err, setErr] = useState("");
  const [fructus, setFructus] = useState<boolean | null>(null);
  const [replayed, setReplayed] = useState(false);
  const load = () => api.parentOverview().then(setOv).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    api.parentStatus().then((s) => setPinSet(s.hasPin)).catch(() => {});
    api.stats().then((s) => setFructus(s.game.preview)).catch(() => {});
  }, []);
  async function saveFructus(b: { preview?: boolean; replay?: boolean }) {
    const r = await api.setFructus(b);
    setFructus(r.preview);
    if (b.replay || b.preview) setReplayed(true);
    window.dispatchEvent(new Event("adjuvo:fruit")); // Kopfleiste neu laden (Popup erscheint)
  }

  async function setGoal(userId: number, goal: number) {
    await api.setGoal(userId, Math.max(0, Math.min(20000, goal)));
    load();
  }

  if (err) return <p className="error">{err}</p>;
  if (!ov) return <p className="muted">Lädt …</p>;

  return (
    <>
      <div className="row between">
        <h1 style={{ margin: 0 }}>Eltern-Bereich</h1>
        {pinSet && <button className="btn" onClick={() => api.parentLock().then(() => (location.hash = "#/"))}><Ic name="lock" size={16} /> Jetzt sperren</button>}
      </div>
      <p className="muted">Wochenziel in XP pro Kind (Woche von Montag bis Sonntag). Die Kinder sehen den Balken bei «Mein Fortschritt». Serien-Boni zählen nicht mit.</p>
      {!pinSet && <p className="card notice"><Ic name="lock" size={16} /> Es ist noch keine Eltern-PIN gesetzt, alle können alles ändern. Du legst sie unter <a href="#/settings">Einstellungen</a> fest.</p>}

      {ov.users.length === 0 && <p className="card notice">Alle Profile sind als Elternteil markiert. Markiere unter Einstellungen «Wer lernt?» mindestens ein Kind-Profil (Schloss aus).</p>}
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
            </div>

            <div className="goal-line">
              <span><b>{now.xp}</b> {u.goal ? `von ${u.goal} XP` : "XP diese Woche"}</span>
              {u.goal > 0 && <b>{pct} %</b>}
            </div>
            <div className="bar goal-bar"><div style={{ width: `${pct}%`, background: pct >= 100 ? "var(--good)" : undefined }} /></div>

            <div className="chips" style={{ margin: "0.8rem 0" }}>
              <span className="muted small" style={{ alignSelf: "center" }}>Ziel:</span>
              {PRESETS.map((g) => (
                <button key={g} className={"chip pick" + (u.goal === g ? " on" : "")} onClick={() => setGoal(u.id, g)}>{g === 0 ? "kein Ziel" : g}</button>
              ))}
              <input className="goal-input" type="number" min={0} max={20000} step={50} placeholder="eigenes" defaultValue={PRESETS.includes(u.goal) ? "" : u.goal}
                onBlur={(e) => e.target.value !== "" && setGoal(u.id, Number(e.target.value))} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
            </div>

            <div className="weeks">
              {u.weeks.map((w, i) => (
                <div key={w.week} className="week-col" title={`Woche ab ${fmtWeek(w.week)}: ${w.xp} XP`}>
                  <span className="week-xp">{w.xp}</span>
                  <div className="week-bar"><div className={u.goal && w.xp >= u.goal ? "hit" : i === u.weeks.length - 1 ? "now" : ""} style={{ height: `${Math.round((w.xp / max) * 100)}%` }} /></div>
                  <span className="week-lbl">{fmtWeek(w.week)}</span>
                </div>
              ))}
            </div>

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

      <section className="card parent-card">
        <h2 style={{ marginTop: 0 }}>Fructus (Belohnungsspiel)</h2>
        <p className="muted small">
          Alle 5000 Lern-XP (ohne Serien-Boni) wird eine neue Welt mit 10 Levels freigeschaltet. Frucht-XP: höchstens 50 pro Tag, sie zählen weder zum Total noch zur Serie noch zum Wochenziel.
        </p>
        {fructus !== null && (
          <label className="toggle">
            <span>Vorschau: Welt 1 für alle Profile öffnen, auch unter 5000 Lern-XP (zum Ausprobieren)</span>
            <input type="checkbox" checked={fructus} onChange={(e) => saveFructus({ preview: e.target.checked })} />
            <span className="switch" />
          </label>
        )}
        <div className="row gap" style={{ marginTop: "0.8rem", alignItems: "center" }}>
          <button className="btn" onClick={() => saveFructus({ replay: true })}><Ic name="sparkles" size={16} /> Freischalt-Popup nochmal zeigen</button>
          {replayed && <span className="muted small">Erscheint beim nächsten Seitenwechsel (bei freigeschalteten Profilen).</span>}
        </div>
      </section>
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
