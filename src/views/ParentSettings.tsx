import { useEffect, useState } from "react";
import { api, userStore, type Settings, type User } from "../api";
import { Ic } from "../icons";
import { ProfileDialog } from "../ProfileDialog";

/** Alles, was eine Eltern-PIN braucht: Profile, Lernpause am Wochenende (im Eltern-Bereich). */
export function ParentSettings({ onChange }: { onChange?: () => void }) {
  const [users, setUsers] = useState<User[]>([]);
  const [s, setS] = useState<Settings | null>(null);
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const [err, setErr] = useState("");
  const current = userStore.get();

  const load = () => {
    api.users().then(setUsers).catch((e) => setErr(e.message));
    api.settings().then(setS).catch((e) => setErr(e.message));
  };
  useEffect(load, []);

  async function setWeekend(on: boolean) {
    try {
      await api.saveSettings({ weekendPause: on });
      setS(await api.settings());
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <>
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
              {u.hasPin && <span className="tag">PIN</span>}
            </span>
            <Ic name="pencil" size={16} />
          </button>
        ))}
        <button className="card profile-row add" onClick={() => setEditing("new")}>
          <span className="avatar add"><Ic name="plus" size={18} /></span>
          <strong className="profile-name">Neues Profil</strong>
        </button>
      </div>
      <p className="muted small">Antippen öffnet alle Einstellungen des Profils: Name, Farbe, Rolle, Stimmen, Fructus und Wochenziel. Die Einheiten sind für alle gleich. Jedes Profil kann unter «Mein Profil» (Namensknopf oben) eine eigene PIN setzen; Elternprofile brauchen eine.</p>
      {editing && (
        <ProfileDialog user={editing === "new" ? null : editing} canDelete={users.length > 1} onClose={() => setEditing(null)} onSaved={() => { load(); onChange?.(); }} />
      )}

      <h2>PINs</h2>
      <div className="card notice">
        <Ic name="lock" size={16} />{" "}
        Es gibt keine gemeinsame Eltern-PIN: Jedes Elternprofil hat seine eigene PIN, und jede davon öffnet den Eltern-Bereich, die Fächer und alle Profile. Ändern kann sie jeder Elternteil unter «Mein Profil» (Namensknopf oben). Ein Gerät bleibt nach der Eingabe 15 Minuten entsperrt.
      </div>

      <h2>Lernpause</h2>
      {s && (
        <label className="card toggle">
          <span>
            <strong>Wochenende ist Lernpause</strong>
            <span className="muted small"> Samstag und Sonntag unterbrechen die Serie nicht. Gilt für alle Profile.</span>
          </span>
          <input type="checkbox" checked={s.weekendPause} onChange={(e) => setWeekend(e.target.checked)} />
          <span className="switch" />
        </label>
      )}
      {err && <p className="error">{err}</p>}
    </>
  );
}
