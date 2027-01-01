import { useEffect, useState } from "react";
import { api } from "../api";
import { Ic } from "../icons";
import { confirmDialog, promptDialog } from "../Dialog";

/** PIN festlegen, ändern oder entfernen. Geschützt sind Einstellungen, Einheiten anlegen/ändern/löschen, Profile und der Eltern-Bereich. */
export function PinSettings() {
  const [has, setHas] = useState<boolean | null>(null);
  const [msg, setMsg] = useState("");
  const load = () => api.parentStatus().then((s) => setHas(s.hasPin));
  useEffect(() => {
    load();
  }, []);

  async function ask(title: string, message?: string) {
    return promptDialog({ title, message, placeholder: "4 bis 8 Ziffern", confirmLabel: "Weiter", secret: true });
  }

  async function set() {
    const a = await ask(has ? "Neue PIN" : "Eltern-PIN festlegen", "4 bis 8 Ziffern. Merk sie dir gut, es gibt keine Wiederherstellung in der App.");
    if (!a) return;
    if (a.length < 4) return setMsg("Die PIN braucht mindestens 4 Ziffern.");
    const b = await ask("PIN wiederholen");
    if (b !== a) return setMsg("Die beiden PINs waren nicht gleich. Nichts geändert.");
    try {
      await api.setPin(a);
      setMsg("PIN gespeichert. Dieses Gerät ist jetzt 15 Minuten entsperrt.");
      load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: "PIN entfernen?", message: "Danach können alle wieder alles ändern.", confirmLabel: "Entfernen", danger: true }))) return;
    await api.removePin();
    setMsg("PIN entfernt.");
    load();
  }

  if (has === null) return null;
  return (
    <div className="card toggle" style={{ marginBottom: "0.8rem" }}>
      <span>
        <strong>{has ? "Eltern-PIN ist aktiv" : "Keine Eltern-PIN gesetzt"}</strong>
        <span className="muted small"> Schützt die Fächer, das Löschen von Einheiten, nachträgliche Fristen, die Profile, die Elternprofile und den Eltern-Bereich. Lernen, neue Einheiten, Stimme und Tempo sind ohne PIN möglich. Nach der Eingabe bleibt ein Gerät 15 Minuten entsperrt.</span>
        {msg && <span className="small" style={{ display: "block", marginTop: "0.3rem" }}>{msg}</span>}
      </span>
      <span className="row gap">
        {has && <button className="btn" onClick={() => api.parentLock().then(() => (location.hash = "#/"))}><Ic name="lock" size={16} /> Sperren</button>}
        <button className="btn" onClick={set}>{has ? "PIN ändern" : "PIN festlegen"}</button>
        {has && <button className="btn danger" onClick={remove}>Entfernen</button>}
      </span>
    </div>
  );
}
