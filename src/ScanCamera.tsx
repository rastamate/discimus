import { useEffect, useRef, useState } from "react";
import { Ic } from "./icons";

type Shot = { id: number; url: string; blob: Blob; state: "busy" | "ok" | "error"; msg?: string };

const MAX_SIDE = 1600;
const QUALITY = 0.82;

/** Kann dieser Browser eine Live-Kamera öffnen? (braucht HTTPS oder localhost) */
export const canScan = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

/**
 * Fortlaufend scannen: Kamera bleibt offen, jeder Auslöser macht eine Seite.
 * `onShot` verarbeitet ein Foto (hochladen oder in die Liste legen); wirft es, wird das Bild rot und lässt sich antippen.
 * `taken` = schon vorhandene Seiten (zählen gegen `max`).
 */
export function ScanCamera({ max, taken, onShot, onClose }: { max: number; taken: number; onShot: (b: Blob) => Promise<void>; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const nextId = useRef(1);
  const [shots, setShots] = useState<Shot[]>([]);
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const [flash, setFlash] = useState(false);

  // Kamera starten, Bildschirm wach halten
  useEffect(() => {
    let stream: MediaStream | null = null;
    let lock: { release: () => Promise<void> } | null = null;
    let stopped = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false })
      .then(async (s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setReady(true);
      })
      .catch((e: Error) => setErr(e.name === "NotAllowedError" ? "Kamera nicht erlaubt. Bitte in den Browser-Einstellungen freigeben." : `Kamera startet nicht: ${e.message}`));
    (navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => {});
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
      lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), []); // eslint-disable-line
  useEffect(() => strip.current?.scrollTo({ left: strip.current.scrollWidth, behavior: "smooth" }), [shots.length]);

  const count = taken + shots.filter((s) => s.state !== "error").length;
  const full = count >= max;
  const pending = shots.some((s) => s.state === "busy");

  function send(id: number, blob: Blob) {
    const set = (state: Shot["state"], msg?: string) => setShots((x) => x.map((s) => (s.id === id ? { ...s, state, msg } : s)));
    set("busy");
    queue.current = queue.current.then(() => onShot(blob).then(() => set("ok"), (e: Error) => set("error", e.message)));
  }

  async function shoot() {
    const v = video.current;
    if (!v || !v.videoWidth || full) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    setFlash(true);
    setTimeout(() => setFlash(false), 120);
    navigator.vibrate?.(30);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", QUALITY));
    if (!blob) return;
    const id = nextId.current++;
    setShots((x) => [...x, { id, url: URL.createObjectURL(blob), blob, state: "busy" }]);
    send(id, blob);
  }

  const lastErr = [...shots].reverse().find((s) => s.state === "error")?.msg;

  return (
    <div className="scan">
      <video ref={video} playsInline muted autoPlay className="scan-video" />
      {flash && <div className="scan-flash" />}
      <div className="scan-top">
        <span className="scan-count">{count} / {max} Seiten</span>
        <button className="btn small light" onClick={onClose} disabled={pending}>
          {pending ? "Sende …" : "Fertig"}
        </button>
      </div>
      {(err || lastErr || full) && <p className="scan-msg">{err || (full ? `Maximal ${max} Seiten pro Durchgang.` : `${lastErr} – Bild antippen zum Wiederholen.`)}</p>}
      <div className="scan-bottom">
        <div className="scan-strip" ref={strip}>
          {shots.map((s) => (
            <button key={s.id} className={"scan-thumb " + s.state} onClick={() => s.state === "error" && send(s.id, s.blob)} aria-label={s.state === "error" ? "Nochmal senden" : "Seite"}>
              <img src={s.url} alt="" />
              {s.state === "busy" && <span className="scan-spin" />}
              {s.state === "ok" && <span className="scan-ok"><Ic name="check" size={12} /></span>}
              {s.state === "error" && <span className="scan-err">!</span>}
            </button>
          ))}
        </div>
        <button className="scan-shutter" onClick={shoot} disabled={!ready || full} aria-label="Seite aufnehmen" />
      </div>
    </div>
  );
}
