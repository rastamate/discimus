import { useEffect, useState } from "react";
import { api, userStore, type Settings as S, type User } from "../api";
import { Ic } from "../icons";
import { voiceCfg } from "../util";
import { VoicePicker } from "../VoicePicker";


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

  async function save(patch: { voice?: string; slow?: boolean; }) {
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

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Einstellungen{me ? ` für ${me.name}` : ""}</h1>
          <p className="muted">Stimme und Tempo gelten nur für {me ? me.name : "dieses Profil"}. Die Fächer für alle stehen unter <a href="#/subjects">Fächer</a>, Profile, Eltern-PIN und Lernpause im <a href="#/parent">Eltern-Bereich</a>.</p>
        </div>
      </header>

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
