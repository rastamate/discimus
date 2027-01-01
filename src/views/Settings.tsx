import { useEffect, useState } from "react";
import { api, userStore, type Settings as S, type User } from "../api";
import { Ic } from "../icons";
import { voiceCfg } from "../util";
import { VoicePicker } from "../VoicePicker";
import { SUBJECT_LIST } from "../../shared/subjects";


export function Settings() {
  const [s, setS] = useState<S | null>(null);
  const [err, setErr] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [current, setCurrent] = useState<number | null>(null);

  async function loadUsers() {
    const list = await api.users();
    setUsers(list);
    const stored = userStore.get();
    const id = list.some((u) => u.id === stored) ? stored! : list[0]?.id ?? null;
    if (id && id !== stored) userStore.set(id);
    setCurrent(id);
  }

  useEffect(() => {
    api.settings().then(setS).catch((e) => setErr(e.message));
    loadUsers().catch((e) => setErr(e.message));
  }, []);

  // Fortschritt der Vorab-Erzeugung nachladen
  const pending = s?.ttsPending ?? 0;
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => api.settings().then(setS).catch(() => {}), 5000);
    return () => clearTimeout(t);
  }, [pending, s]);

  const me = users.find((u) => u.id === current);
  if (err) return <p className="error">{err}</p>;
  if (!s) return <p className="muted">Lädt …</p>;

  async function save(patch: { voice?: string; slow?: boolean; subjects?: string[]; books?: Record<string, string> }) {
    try {
      await api.saveSettings(patch);
      const fresh = await api.settings(); // zeigt auch den Stand der Vorbereitung
      voiceCfg.voices = fresh.current;
      voiceCfg.slow = fresh.slow;
      setS(fresh);
      window.dispatchEvent(new Event("adjuvo:settings")); // Seitenleiste aktualisieren
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const toggleSubject = (id: string) => {
    if (!s) return;
    const on = s.enabled.includes(id);
    if (on && s.enabled.length === 1) return;
    save({ subjects: on ? s.enabled.filter((x) => x !== id) : SUBJECT_LIST.map((x) => x.id).filter((x) => x === id || s.enabled.includes(x)) });
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Einstellungen{me ? ` für ${me.name}` : ""}</h1>
          <p className="muted">Stimme und Tempo gelten nur für {me ? me.name : "dieses Profil"}, die Fächer für alle. Profile, Eltern-PIN und Lernpause findest du im <a href="#/parent">Eltern-Bereich</a>.</p>
        </div>
      </header>

      <h2>Fächer</h2>
      <p className="muted small">Gilt für alle Profile. Gewählte Fächer erscheinen links in der Seitenleiste. Es sind alle Fachbereiche des Lehrplans 21 für die 7. Klasse. Bereits angelegte Einheiten gehen beim Abwählen nicht verloren.</p>
      <div className="subj-grid">
        {SUBJECT_LIST.map((c) => {
          const on = s.enabled.includes(c.id);
          return (
            <div key={c.id} className={"card subj-card" + (on ? " on" : "")}>
              <button className="subj-main" onClick={() => toggleSubject(c.id)} aria-pressed={on}>
                <span className="badge" style={{ ["--c" as string]: c.color }}><Ic name={c.icon} size={18} /></span>
                <strong>{c.label}</strong>
                <span className={"subj-check" + (on ? " on" : "")}>{on && <Ic name="check" size={14} stroke={3} />}</span>
              </button>
              {on && (
                <input
                  className="book-input"
                  defaultValue={s.books[c.id] ?? ""}
                  placeholder="Lehrmittel (optional)"
                  maxLength={80}
                  onBlur={(e) => e.target.value.trim() !== (s.books[c.id] ?? "") && save({ books: { [c.id]: e.target.value } })}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="muted small">Das Lehrmittel ist nur ein Hinweis für die Analyse der Fotos. Die App funktioniert mit jedem Buch gleich.</p>

      <h2>Stimme</h2>
      {s.ttsPending > 0 && (
        <p className="muted small tts-pending">Sprachausgabe wird vorbereitet: noch {s.ttsPending} Texte. Bis dahin dauert das erste Abspielen etwas länger.</p>
      )}
      <VoicePicker voices={s.voices} samples={s.samples} value={s.current} slow={s.slow} onPick={(_lang, id) => save({ voice: id })} />

      <h2>Tempo</h2>
      <label className="card toggle">
        <span>
          <strong>Langsamer sprechen</strong>
          <span className="muted small"> Hilfreich zum Heraushören einzelner Wörter.</span>
        </span>
        <input type="checkbox" checked={s.slow} onChange={(e) => save({ slow: e.target.checked })} />
        <span className="switch" />
      </label>
    
    </>
  );
}
