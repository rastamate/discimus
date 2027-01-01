import { useEffect, useState } from "react";
import { api, userStore, type Settings as S, type User } from "../api";
import { Ic } from "../icons";
import { voiceCfg } from "../util";
import { PinSettings } from "./PinSettings";
import { ParentGate } from "./Parent";
import { VoicePicker } from "../VoicePicker";
import { ProfileDialog } from "../ProfileDialog";
import { SUBJECT_LIST } from "../../shared/subjects";


export function Settings() {
  const [s, setS] = useState<S | null>(null);
  const [err, setErr] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [editing, setEditing] = useState<User | "new" | null>(null);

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

  async function save(patch: { voice?: string; slow?: boolean; weekendPause?: boolean; subjects?: string[]; books?: Record<string, string> }) {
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
          <h1>Einstellungen</h1>
          <p className="muted">Fächer, Stimme und Tempo darf jeder einstellen. Profile, PIN und Fortschritt sind für Eltern.</p>
        </div>
      </header>

      <h2>Fächer</h2>
      <p className="muted small">Gewählte Fächer erscheinen links in der Seitenleiste. Es sind alle Fachbereiche des Lehrplans 21 für die 7. Klasse. Bereits angelegte Einheiten gehen beim Abwählen nicht verloren.</p>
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

      <h2>Stimme{me ? ` für ${me.name}` : ""}</h2>
      <p className="muted small">Gilt für das aktive Profil. Für andere Profile unter «Profile» (Eltern).</p>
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
    
      <h2>Eltern-Einstellungen</h2>
      <ParentGate inline>
      <h2>Profile</h2>
      <div className="profile-list">
        {users.map((u) => (
          <button key={u.id} className={"card profile-row" + (u.id === current ? " active" : "")} onClick={() => setEditing(u)}>
            <span className="avatar" style={{ ["--c" as string]: u.color }}>{u.name.charAt(0).toUpperCase()}</span>
            <strong className="profile-name">{u.name}</strong>
            <span className="profile-tags">
              {u.id === current && <span className="tag accent">aktiv</span>}
              {u.isParent && <span className="tag">Elternteil</span>}
              {!u.gameEnabled && <span className="tag">Fructus aus</span>}
            </span>
            <Ic name="pencil" size={16} />
          </button>
        ))}
        <button className="card profile-row add" onClick={() => setEditing("new")}>
          <span className="avatar add"><Ic name="plus" size={18} /></span>
          <strong className="profile-name">Neues Profil</strong>
        </button>
      </div>
      <p className="muted small">Antippen öffnet alle Einstellungen des Profils: Name, Farbe, Rolle, Stimmen, Fructus und Wochenziel. Kein Passwort nötig: Das Profil gilt für dieses Gerät, die Einheiten sind für alle gleich.</p>
      {editing && (
        <ProfileDialog user={editing === "new" ? null : editing} canDelete={users.length > 1} onClose={() => setEditing(null)} onSaved={() => { loadUsers(); api.settings().then(setS).catch(() => {}); }} />
      )}

      <h2>Eltern-PIN</h2>
      <PinSettings />

      <h2>Fortschritt</h2>
      <label className="card toggle" style={{ marginBottom: "0.8rem" }}>
        <span>
          <strong>Wochenende ist Lernpause</strong>
          <span className="muted small"> Samstag und Sonntag unterbrechen die Serie nicht. Gilt für alle Profile.</span>
        </span>
        <input type="checkbox" checked={s.weekendPause} onChange={(e) => save({ weekendPause: e.target.checked })} />
        <span className="switch" />
      </label>
      </ParentGate>
    </>
  );
}
