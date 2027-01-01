import { useEffect, useState } from "react";
import { api, switchProfile, userStore, type Settings, type User } from "./api";
import { Ic } from "./icons";
import { promptDialog, confirmDialog } from "./Dialog";
import { VoicePicker } from "./VoicePicker";
import { voiceCfg } from "./util";

/**
 * „Mein Profil“ (Namensknopf oben): Profil wechseln, Stimme und Tempo, eigene PIN. Alles ohne Eltern-Freigabe;
 * der Rest (Name, Rolle, Fructus, Wochenziel …) liegt im Profil-Popup im Eltern-Bereich.
 */
export function MyProfile() {
  const [open, setOpen] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [s, setS] = useState<Settings | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const load = () => {
    api.users().then(setUsers).catch((e) => setErr(e.message));
    api.settings().then(setS).catch((e) => setErr(e.message));
  };

  useEffect(() => {
    const show = () => {
      setErr("");
      setNote("");
      setOpen(true);
      load();
    };
    window.addEventListener("adjuvo:me", show);
    return () => window.removeEventListener("adjuvo:me", show);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Fortschritt der Vorab-Erzeugung nachladen
  const pending = open ? s?.ttsPending ?? 0 : 0;
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => api.settings().then(setS).catch(() => {}), 5000);
    return () => clearTimeout(t);
  }, [pending, s]);

  if (!open) return null;
  const meId = userStore.get();
  const me = users.find((u) => u.id === meId) ?? users[0];

  async function save(patch: { voice?: string; slow?: boolean }) {
    setErr("");
    try {
      await api.saveSettings(patch);
      const fresh = await api.settings();
      voiceCfg.voices = fresh.current;
      voiceCfg.slow = fresh.slow;
      setS(fresh);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function askNewPin(): Promise<string | null> {
    let msg = "4 bis 8 Ziffern. Wer dein Profil öffnen will, braucht dann diese PIN (Eltern können sie zurücksetzen).";
    for (;;) {
      const a = await promptDialog({ title: "Neue PIN", message: msg, placeholder: "PIN", confirmLabel: "Weiter", secret: true });
      if (a === null) return null;
      if (!/^\d{4,8}$/.test(a)) {
        msg = "Die PIN besteht aus 4 bis 8 Ziffern.";
        continue;
      }
      const b = await promptDialog({ title: "PIN wiederholen", message: "Bitte die neue PIN noch einmal eingeben.", placeholder: "PIN", confirmLabel: "Speichern", secret: true });
      if (b === null) return null;
      if (a === b) return a;
      msg = "Die beiden PINs waren nicht gleich. Bitte nochmal.";
    }
  }

  async function changePin(remove: boolean) {
    if (!me) return;
    setErr("");
    setNote("");
    let old: string | undefined;
    if (me.hasPin) {
      const o = await promptDialog({ title: "Bisherige PIN", message: remove ? "Zum Entfernen bitte die bisherige PIN eingeben." : "Bitte zuerst die bisherige PIN eingeben.", placeholder: "PIN", confirmLabel: "Weiter", secret: true });
      if (o === null) return;
      old = o;
    }
    if (remove && !me.hasPin) return;
    if (remove && !(await confirmDialog({ title: "PIN entfernen?", message: `Danach kann jedes Profil auf diesem Gerät zu ${me.name} wechseln.`, confirmLabel: "Entfernen", danger: true }))) return;
    const pin = remove ? null : await askNewPin();
    if (!remove && pin === null) return;
    try {
      await api.setProfilePin(me.id, { old, pin });
      setNote(remove ? "Die PIN ist entfernt." : "Die PIN ist gespeichert.");
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const others = users.filter((u) => u.id !== me?.id);

  return (
    <div className="pdlg-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="pdlg" role="dialog" aria-modal="true" aria-label="Mein Profil">
        <header className="pdlg-head">
          {me && <span className="avatar big" style={{ ["--c" as string]: me.color }}>{me.name.charAt(0).toUpperCase()}</span>}
          <div>
            <h2>{me ? me.name : "Mein Profil"}</h2>
            <span className="muted small">Mein Profil auf diesem Gerät</span>
          </div>
          <button type="button" className="icon-btn pdlg-x" aria-label="Schliessen" onClick={() => setOpen(false)}><Ic name="x" size={18} /></button>
        </header>

        {others.length > 0 && (
          <section className="pdlg-sec">
            <div className="pdlg-label">Profil wechseln</div>
            <div className="me-switch">
              {others.map((u) => (
                <button key={u.id} type="button" className="me-user" onClick={() => switchProfile(u)}>
                  <span className="avatar" style={{ ["--c" as string]: u.color }}>{u.name.charAt(0).toUpperCase()}</span>
                  <span className="me-name">{u.name}</span>
                  {u.locked && <Ic name="lock" size={14} />}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="pdlg-sec">
          <div className="pdlg-label">Stimme</div>
          {s?.ttsPending ? <p className="muted small tts-pending">Sprachausgabe wird vorbereitet: noch {s.ttsPending} Texte.</p> : null}
          {s ? <VoicePicker voices={s.voices} samples={s.samples} value={s.current} slow={s.slow} onPick={(_l, id) => save({ voice: id })} /> : <p className="muted">Lädt …</p>}
          {s && (
            <label className="toggle" style={{ marginTop: "0.7rem" }}>
              <span><strong>Langsamer sprechen</strong><span className="muted small"> Hilfreich zum Heraushören einzelner Wörter.</span></span>
              <input type="checkbox" checked={s.slow} onChange={(e) => save({ slow: e.target.checked })} />
              <span className="switch" />
            </label>
          )}
        </section>

        {me && (
          <section className="pdlg-sec">
            <div className="pdlg-label">Meine PIN</div>
            <p className="muted small">
              {me.hasPin ? "Dein Profil ist mit deiner PIN geschützt." : "Ohne PIN kann jedes Profil auf diesem Gerät zu dir wechseln."}
              {me.isParent && " Als Elternteil öffnet deine PIN auch den Eltern-Bereich, die Fächer und jedes Profil. Elternprofile brauchen immer eine PIN."}
            </p>
            <div className="row gap">
              <button type="button" className="btn small-btn" onClick={() => changePin(false)}><Ic name="lock" size={15} /> {me.hasPin ? "PIN ändern" : "PIN einschalten"}</button>
              {me.hasPin && !me.isParent && <button type="button" className="btn small-btn danger" onClick={() => changePin(true)}>PIN entfernen</button>}
            </div>
          </section>
        )}

        {note && <p className="pdlg-note">{note}</p>}
        {err && <p className="error">{err}</p>}
        <footer className="pdlg-foot me-foot">
          <a className="muted small" href="#/parent" onClick={() => setOpen(false)}>Name, Rolle, Fructus, Wochenziel: im Eltern-Bereich</a>
          <button type="button" className="btn primary" onClick={() => setOpen(false)}>Fertig</button>
        </footer>
      </div>
    </div>
  );
}
