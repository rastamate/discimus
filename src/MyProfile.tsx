import { useEffect, useState } from "react";
import { api, userStore, type User } from "./api";
import { ProfileDialog } from "./ProfileDialog";

/**
 * Namensknopf oben: öffnet dasselbe Profilfenster wie der Eltern-Bereich, für das eigene Profil
 * (mit „Profil wechseln“ und eigener PIN). Was änderbar ist, entscheidet `ProfileDialog` nach Rolle.
 */
export function MyProfile() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [err, setErr] = useState("");

  const load = () => api.users().then(setUsers).catch((e) => setErr(e.message));

  useEffect(() => {
    const show = () => {
      setErr("");
      load();
    };
    window.addEventListener("adjuvo:me", show);
    return () => window.removeEventListener("adjuvo:me", show);
  }, []);

  if (!users) return err ? <p className="error">{err}</p> : null;
  const meId = userStore.get();
  const me = users.find((u) => u.id === meId) ?? users[0];
  if (!me) return null;
  return (
    <ProfileDialog
      key={me.id}
      user={me}
      self
      others={users.filter((u) => u.id !== me.id)}
      canDelete={users.length > 1}
      onClose={() => setUsers(null)}
      onSaved={() => {}}
    />
  );
}
