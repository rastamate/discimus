import { useEffect, useState } from "react";
import { api, type Settings } from "../api";
import { Ic } from "../icons";
import { ParentGate } from "./Parent";
import { SUBJECT_LIST } from "../../shared/subjects";

/** Fächer für alle Profile: ansehen frei, ändern mit Eltern-PIN (Server prüft ebenfalls). */
export function Subjects() {
  const [s, setS] = useState<Settings | null>(null);
  const [locked, setLocked] = useState(true);
  const [unlocking, setUnlocking] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.settings().then(setS).catch((e) => setErr(e.message));
    const status = () => api.parentStatus().then((st) => {
      const l = st.hasPin && !st.unlocked;
      setLocked(l);
      if (!l) setUnlocking(false);
    }).catch(() => setLocked(false));
    status();
    window.addEventListener("adjuvo:parent", status);
    return () => window.removeEventListener("adjuvo:parent", status);
  }, []);

  if (err && !s) return <p className="error">{err}</p>;
  if (!s) return <p className="muted">Lädt …</p>;

  async function save(patch: { subjects?: string[]; books?: Record<string, string> }) {
    setErr("");
    try {
      await api.saveSettings(patch);
      setS(await api.settings());
      window.dispatchEvent(new Event("adjuvo:settings")); // Seitenleiste neu aufbauen
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const toggle = (id: string) => {
    if (locked) return;
    const on = s.enabled.includes(id);
    if (on && s.enabled.length === 1) return; // mindestens ein Fach bleibt
    save({ subjects: on ? s.enabled.filter((x) => x !== id) : SUBJECT_LIST.map((x) => x.id).filter((x) => x === id || s.enabled.includes(x)) });
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Fächer</h1>
          <p className="muted">Gilt für alle Profile. Gewählte Fächer erscheinen links in der Seitenleiste. Es sind alle Fachbereiche des Lehrplans 21 für die 7. Klasse. Bereits angelegte Einheiten gehen beim Abwählen nicht verloren.</p>
        </div>
      </header>

      {locked && (
        unlocking ? (
          <ParentGate inline><></></ParentGate>
        ) : (
          <div className="card notice subj-lock">
            <Ic name="lock" size={16} />
            <span>Zum Ändern braucht es die PIN eines Elternteils.</span>
            <button className="btn small-btn" onClick={() => setUnlocking(true)}>Entsperren</button>
          </div>
        )
      )}

      <div className={"subj-grid" + (locked ? " locked" : "")}>
        {SUBJECT_LIST.map((c) => {
          const on = s.enabled.includes(c.id);
          return (
            <div key={c.id} className={"card subj-card" + (on ? " on" : "")}>
              <button className="subj-main" onClick={() => toggle(c.id)} aria-pressed={on} disabled={locked}>
                <span className="badge" style={{ ["--c" as string]: c.color }}><Ic name={c.icon} size={18} /></span>
                <strong>{c.label}</strong>
                <span className={"subj-check" + (on ? " on" : "")}>{on && <Ic name="check" size={14} stroke={3} />}</span>
              </button>
              {on && (
                <input
                  key={`${c.id}-${s.books[c.id] ?? ""}`}
                  className="book-input"
                  defaultValue={s.books[c.id] ?? ""}
                  placeholder={locked ? "kein Lehrmittel eingetragen" : "Lehrmittel (optional)"}
                  maxLength={80}
                  readOnly={locked}
                  onBlur={(e) => !locked && e.target.value.trim() !== (s.books[c.id] ?? "") && save({ books: { [c.id]: e.target.value } })}
                />
              )}
            </div>
          );
        })}
      </div>
      {err && <p className="error">{err}</p>}
      <p className="muted small">Das Lehrmittel ist nur ein Hinweis für die Analyse der Fotos. Die App funktioniert mit jedem Buch gleich.</p>
    </>
  );
}
