import { useCallback, useEffect, useState } from "react";
import { api, switchProfile, userStore, type User } from "./api";
import { Logo } from "./Logo";
import { Ic } from "./icons";
import { isoDate } from "./util";

const DAY_KEY = "adjuvo.userDay";
const HIDDEN_KEY = "adjuvo.hiddenAt";
const today = () => isoDate(new Date());
const needsAsk = () => localStorage.getItem(DAY_KEY) !== today();

/**
 * „Wer lernt heute?“: erscheint einmal pro Tag und Gerät (beim ersten Öffnen), damit niemand versehentlich auf dem Profil
 * einer anderen Person weiterlernt. Nur wenn es mehrere Profile gibt. Mitten in einer Lernrunde erscheint es nie:
 * nur beim Start und wenn die App nach einer längeren Pause (30 Minuten) wieder in den Vordergrund kommt.
 */
export function WhoPicker() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");

  const check = useCallback(() => {
    if (!needsAsk() || location.hash.startsWith("#/m/")) return; // QR-Upload am Handy braucht kein Profil
    api.users().then((list) => {
      if (list.length <= 1) {
        if (list[0]) userStore.set(list[0].id);
        localStorage.setItem(DAY_KEY, today());
      } else setUsers(list);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    check();
    const onVis = () => {
      if (document.visibilityState === "hidden") sessionStorage.setItem(HIDDEN_KEY, String(Date.now()));
      else if (Date.now() - Number(sessionStorage.getItem(HIDDEN_KEY) ?? Date.now()) > 30 * 60_000) check();
    };
    const force = () => api.users().then(setUsers).catch(() => {}); // Plakette oben rechts: jederzeit wechseln
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("adjuvo:who", force);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("adjuvo:who", force);
    };
  }, [check]);

  if (!users) return null;
  const last = userStore.get();

  // Gleiches Profil mit gültigem Schlüssel: nur schliessen; sonst wechseln (geschützte Profile fragen nach der PIN)
  const choose = async (u: User) => {
    if (await switchProfile(u)) setUsers(null);
  };

  async function add() {
    if (!name.trim()) return;
    try {
      const u = await api.addUser(name.trim());
      await switchProfile({ ...u, locked: false, isParent: false });
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div className="who-backdrop" role="dialog" aria-modal="true" aria-label="Wer lernt heute?">
      <div className="who-card">
        <Logo size={64} />
        <h1>Wer lernt heute?</h1>
        <div className="who-list">
          {users.map((u) => (
            <button key={u.id} className={"who-user" + (u.id === last ? " last" : "")} onClick={() => choose(u)}>
              <span className="avatar big" style={{ ["--c" as string]: u.color }}>{u.name.charAt(0).toUpperCase()}</span>
              <strong>{u.name}</strong>
              {u.isParent ? <small>Elternteil</small> : u.id === last && <small>zuletzt</small>}
              {u.locked && <small className="who-lock"><Ic name="lock" size={12} /> PIN</small>}
            </button>
          ))}
        </div>
        <form className="who-new" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Neu hier? Name eingeben" maxLength={30} />
          <button className="btn small primary" type="submit" disabled={!name.trim()}><Ic name="plus" size={15} /> Los</button>
        </form>
        {err && <p className="error">{err}</p>}
        <p className="muted small">Das fragt Discimus einmal am Tag. Wechseln kannst du jederzeit oben beim Namen. Profile mit Schloss brauchen eine PIN.</p>
      </div>
    </div>
  );
}
