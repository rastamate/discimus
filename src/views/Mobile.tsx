import { useEffect, useRef, useState } from "react";
import { api, shrinkImage } from "../api";
import { Ic } from "../icons";
import { Logo } from "../Logo";
import { ScanCamera, canScan } from "../ScanCamera";
import { MAX_PAGES } from "../../shared/limits";

/** Schlanke Handy-Seite: wird per QR-Code geöffnet, sendet Fotos an die offene Upload-Seite. */
export function Mobile({ token }: { token: string }) {
  const [state, setState] = useState<"check" | "ok" | "gone">("check");
  const [msg, setMsg] = useState("");
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(0);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [scanFrom, setScanFrom] = useState<number | null>(null); // Seiten beim Öffnen der Kamera

  useEffect(() => {
    api.pairInfo(token).then((i) => { setCount(i.count); setState("ok"); }).catch((e) => { setMsg(e.message); setState("gone"); });
  }, [token]);

  async function send(files: FileList | null) {
    if (!files?.length) return;
    setMsg("");
    for (const f of Array.from(files)) {
      setBusy((n) => n + 1);
      try {
        const r = await api.pairUpload(token, await shrinkImage(f));
        setCount(r.count);
      } catch (e) {
        setMsg((e as Error).message);
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  if (scanFrom !== null)
    return (
      <ScanCamera
        max={MAX_PAGES}
        taken={scanFrom}
        onShot={async (b) => setCount((await api.pairUpload(token, b)).count)}
        onClose={() => setScanFrom(null)}
      />
    );

  if (state === "check") return <div className="mobile"><p className="muted">Lädt …</p></div>;
  if (state === "gone")
    return (
      <div className="mobile">
        <div className="logo"><Logo size={56} /></div>
        <h1>Code abgelaufen</h1>
        <p className="muted">{msg || "Bitte am Computer einen neuen QR-Code anzeigen und scannen."}</p>
      </div>
    );

  return (
    <div className="mobile">
      <div className="logo"><Logo size={56} /></div>
      <h1>Seiten senden</h1>
      <p className="muted">Scanne die Buchseiten nacheinander, bis zu {MAX_PAGES} pro Durchgang, oder wähle Bilder aus der Mediathek.</p>

      {canScan() ? (
        <button className="btn primary wide big" onClick={() => { setMsg(""); setScanFrom(count); }} disabled={count >= MAX_PAGES}><Ic name="camera" size={22} /> Seiten scannen</button>
      ) : (
        <button className="btn primary wide big" onClick={() => cam.current?.click()}><Ic name="camera" size={22} /> Foto aufnehmen</button>
      )}
      <button className="btn wide big" onClick={() => gal.current?.click()}><Ic name="image" size={22} /> Aus Mediathek wählen</button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
      <input ref={gal} type="file" accept="image/*" multiple hidden onChange={(e) => { send(e.target.files); e.target.value = ""; }} />

      <p className="sent">{busy > 0 ? "Sende …" : count > 0 ? `${count} ${count === 1 ? "Foto" : "Fotos"} gesendet` : "Noch nichts gesendet"}</p>
      {count > 0 && busy === 0 && <p className="muted small">Weitere Seiten kannst du direkt anhängen. Danach am Computer auf „Analysieren“ tippen.</p>}
      {msg && <p className="error">{msg}</p>}
    </div>
  );
}
