import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Ic } from "../icons";
import { api, shrinkImage } from "../api";
import { go } from "../App";
import type { Draft } from "../../shared/types";
import { subjectOrDefault } from "../../shared/subjects";
import { MAX_PAGES, analyzeParts } from "../../shared/limits";
import { ScanCamera, canScan } from "../ScanCamera";

type Shot = { id: number; file: Blob; url: string };
type Pair = { token: string; url: string; svg: string; expires: number };
type Target = { id: number; title: string; existing: Set<string> };

const normEn = (x: string) => x.toLowerCase().replace(/^to\s+/, "").replace(/\s+/g, " ").trim();
const loadTarget = (id: number): Promise<Target> =>
  api.unit(id).then((u) => ({ id: u.id, title: u.title, existing: new Set(u.cards.map((c) => normEn(c.en))) }));

/** Seiten zu einer bestehenden Einheit hinzufügen. Ohne Einheit gibt es hier nichts zu tun: erst „Neue Einheit“ anlegen. */
export function Upload({ subject, unitId }: { subject: string; unitId: number | null }) {
  const [target, setTarget] = useState<Target | null>(null);
  useEffect(() => {
    if (!unitId) {
      go(`/${subject}/new`);
      return;
    }
    loadTarget(unitId).then(setTarget).catch(() => {});
  }, [unitId, subject]);
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pair, setPair] = useState<Pair | null>(null);
  const nextId = useRef(1);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const tokenRef = useRef<string | null>(null);
  const [scanFrom, setScanFrom] = useState<number | null>(null);
  const seen = useRef(new Set<number>());

  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), []); // eslint-disable-line

  async function newPair() {
    if (tokenRef.current) api.pairClose(tokenRef.current);
    try {
      const p = await api.pair(subject);
      const url = `${p.base ?? location.origin}/#/m/${p.token}`;
      const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#2d2a36", light: "#ffffff" } });
      seen.current = new Set();
      tokenRef.current = p.token;
      setPair({ token: p.token, url, svg, expires: p.expires });
    } catch {
      tokenRef.current = null;
    }
  }

  // QR-Code erzeugen und Fotos vom Handy abholen, solange keine Analyse läuft/vorliegt
  useEffect(() => {
    if (draft) return;
    newPair();
    const timer = setInterval(async () => {
      const t = tokenRef.current;
      if (!t || busy) return;
      try {
        const list = await api.pairPhotos(t);
        for (const { id } of list) {
          if (seen.current.has(id)) continue;
          seen.current.add(id);
          const blob = await api.pairPhoto(t, id);
          setShots((s) => (s.length >= MAX_PAGES ? s : [...s, { id: nextId.current++, file: blob, url: URL.createObjectURL(blob) }]));
        }
      } catch {
        newPair(); // abgelaufen
      }
    }, 2000);
    return () => {
      clearInterval(timer);
      if (tokenRef.current) api.pairClose(tokenRef.current);
      tokenRef.current = null;
    };
  }, [draft === null]); // eslint-disable-line

  function add(files: FileList | null) {
    if (!files) return;
    const added = Array.from(files).map((file) => ({ id: nextId.current++, file, url: URL.createObjectURL(file) }));
    setShots((s) => [...s, ...added].slice(0, MAX_PAGES));
  }

  // Direkt scannen (ohne Handy-Kopplung): Seiten landen gleich in der Liste
  async function addScan(file: Blob) {
    // Die Kamera sperrt den Auslöser bei MAX_PAGES; hier nur zur Sicherheit begrenzt
    const shot = { id: nextId.current++, file, url: URL.createObjectURL(file) };
    setShots((s) => [...s, shot].slice(0, MAX_PAGES));
  }

  async function analyze() {
    setBusy(true);
    setErr("");
    try {
      const blobs = await Promise.all(shots.map((s) => shrinkImage(s.file)));
      const d = await api.analyze(subject, blobs);
      if (tokenRef.current) api.pairClose(tokenRef.current);
      tokenRef.current = null;
      setDraft(d);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!unitId) return null;
  if (scanFrom !== null) return <ScanCamera max={MAX_PAGES} taken={scanFrom} onShot={addScan} onClose={() => setScanFrom(null)} />;
  if (draft && target) return <Review subject={subject} draft={draft} start={target} onBack={() => setDraft(null)} />;

  return (
    <>
      <header className="page-head">
        <div>
          <a className="back" href={`#/${subject}/unit/${unitId}`}><Ic name="back" size={16} /> Zur Einheit</a>
          <h1>Seiten hinzufügen</h1>
          <p className="muted">Zur Einheit „{target?.title ?? "…"}“. Neue {subjectOrDefault(subject).termsLabel}, {subjectOrDefault(subject).kind === "foreign" ? "Grammatik" : "Merkwissen"} und Texte werden ergänzt, Bestehendes und der Lernfortschritt bleiben erhalten.</p>
          <p className="muted">Scanne eine oder mehrere Buchseiten nacheinander, bis zu {MAX_PAGES} pro Durchgang.</p>
        </div>
      </header>

      {pair && (
        <div className="card pair stack-row">
          <div className="qr" dangerouslySetInnerHTML={{ __html: pair.svg }} />
          <div>
            <h3><Ic name="phone" size={18} /> Mit dem Handy hochladen</h3>
            <p className="muted">Scanne den Code mit der Handykamera. Dort auf „Seiten scannen“ tippen: Die Kamera bleibt offen, jede Seite erscheint hier automatisch. Der Code gilt 20 Minuten ab dem letzten Foto.</p>
            <button className="btn small" onClick={newPair}>Neuer Code</button>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row gap">
          {canScan() ? (
            <button className="btn primary" onClick={() => setScanFrom(shots.length)} disabled={busy || shots.length >= MAX_PAGES}>
              <Ic name="camera" size={18} /> Seiten scannen
            </button>
          ) : (
            <button className="btn primary" onClick={() => cam.current?.click()} disabled={busy}>
              <Ic name="camera" size={18} /> Foto aufnehmen
            </button>
          )}
          <button className="btn" onClick={() => gal.current?.click()} disabled={busy}>
            <Ic name="image" size={18} /> Aus Galerie wählen
          </button>
        </div>
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={gal} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />

        {shots.length > 0 && (
          <div className="thumbs">
            {shots.map((s) => (
              <div key={s.id} className="thumb">
                <img src={s.url} alt="" />
                <button aria-label="Entfernen" onClick={() => setShots((x) => x.filter((y) => y.id !== s.id))} disabled={busy}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <p className="muted small">Tipp: Seite gerade, gut beleuchtet, ohne Schatten. Bis zu {MAX_PAGES} Seiten pro Durchgang, weitere kannst du danach nochmal hinzufügen.</p>

        {err && <p className="error">{err}</p>}

        <button className="btn primary wide" onClick={analyze} disabled={busy || shots.length === 0}>
          {busy
            ? analyzeParts(shots.length) > 1
              ? `Analysiere ${shots.length} Seiten in ${analyzeParts(shots.length)} Teilen … ca. 30–90 Sekunden`
              : "Analysiere … das dauert ca. 20–60 Sekunden"
            : `${shots.length || ""} ${shots.length === 1 ? "Seite" : "Seiten"} analysieren`.trim()}
        </button>
        {busy && <div className="progress"><div /></div>}
      </div>
    </>
  );
}

function Review({ subject, draft, start, onBack }: { subject: string; draft: Draft; start: Target; onBack: () => void }) {
  const [target, setTarget] = useState<Target>(start);
  const [units, setUnits] = useState<{ id: number; title: string }[]>([]);
  const [d, setD] = useState<Draft>(draft);
  const [hint, setHint] = useState<{ type: "other" | "duplicate"; unitId?: number; title?: string; overlap: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.overview(subject).then((o) => setUnits(o.units.map((u) => ({ id: u.id, title: u.title })))).catch(() => {});
  }, [subject]);

  // Prüfung: passen die Seiten zur gewählten Einheit?
  useEffect(() => {
    setHint(null);
    api.match(subject, draft, target.id).then((r) => setHint(r.hint)).catch(() => {});
  }, [target.id]); // eslint-disable-line

  async function switchTo(id: number) {
    try {
      setTarget(await loadTarget(id));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const isDup = (v: { en: string }) => target.existing.has(normEn(v.en));
  const fresh = d.vocab.filter((v) => !isDup(v) && v.en.trim() && v.de.trim());
  const dupCount = d.vocab.filter(isDup).length;

  const setV = (i: number, k: "en" | "de" | "example", v: string) =>
    setD((x) => ({ ...x, vocab: x.vocab.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));

  async function save() {
    setBusy(true);
    setErr("");
    try {
      const r = await api.appendUnit(target.id, { ...d, vocab: fresh });
      const parts = [`${r.added.vocab} neue ${subjectOrDefault(subject).termsLabel}`, r.added.grammar ? `${r.added.grammar} Grammatikregeln` : "", r.added.texts ? `${r.added.texts} Texte` : ""].filter(Boolean);
      sessionStorage.setItem("adjuvo.flash", `Hinzugefügt: ${parts.join(", ")}.${r.skipped ? ` ${r.skipped} schon vorhandene Wörter übersprungen.` : ""}`);
      go(`/${subject}/unit/${target.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Ergebnis prüfen</h1>
          <p className="muted">Bitte kurz kontrollieren und Fehler korrigieren, bevor gespeichert wird.</p>
        </div>
      </header>

      <div className="card stack">
        <label className="field">
          <span>Zu Einheit</span>
          <select value={target.id} onChange={(e) => switchTo(Number(e.target.value))} disabled={busy}>
            {units.length === 0 && <option value={target.id}>{target.title}</option>}
            {units.map((u) => (
              <option key={u.id} value={u.id}>{u.title}</option>
            ))}
          </select>
        </label>

        {hint?.type === "other" && hint.unitId && (
          <div className="hint warn">
            <strong>Passt das hierher?</strong>
            <p>
              Diese Seiten sehen eher nach „{hint.title}“ aus
              {hint.overlap >= 0.1 ? ` (${Math.round(hint.overlap * 100)} % der Wörter gibt es dort schon)` : " (gleiche Unit-Nummer)"}.
            </p>
            <div className="row gap">
              <button className="btn small primary" onClick={() => switchTo(hint.unitId!)}>Zu „{hint.title}“ wechseln</button>
              <button className="btn small" onClick={() => setHint(null)}>Trotzdem hier hinzufügen</button>
            </div>
          </div>
        )}
        {hint?.type === "duplicate" && (
          <div className="hint warn">
            <strong>Vermutlich schon hochgeladen</strong>
            <p>{Math.round(hint.overlap * 100)} % der Wörter gibt es in dieser Einheit bereits. Wurden diese Seiten schon einmal hinzugefügt?</p>
            <div className="row gap">
              <button className="btn small" onClick={onBack}>Zurück</button>
              <button className="btn small" onClick={() => setHint(null)}>Trotzdem prüfen</button>
            </div>
          </div>
        )}

        <h2>
          {subjectOrDefault(subject).termsLabel} ({fresh.length} neu{dupCount ? `, ${dupCount} schon vorhanden` : ""})
        </h2>
        <div className="vocab-edit">
          {d.vocab.map((v, i) => (
            <div key={i} className={"vocab-row" + (isDup(v) ? " dup" : "")}>
              <input value={v.en} onChange={(e) => setV(i, "en", e.target.value)} placeholder={subjectOrDefault(subject).frontLabel} />
              <input value={v.de} onChange={(e) => setV(i, "de", e.target.value)} placeholder={subjectOrDefault(subject).backLabel} />
              <input className="ex" value={v.example ?? ""} onChange={(e) => setV(i, "example", e.target.value)} placeholder="Beispielsatz (optional)" />
              <button className="icon-btn" aria-label="Löschen" onClick={() => setD({ ...d, vocab: d.vocab.filter((_, j) => j !== i) })}>
                ×
              </button>
              {isDup(v) && <span className="dup-tag">schon vorhanden – wird übersprungen</span>}
            </div>
          ))}
          <button className="btn small" onClick={() => setD({ ...d, vocab: [...d.vocab, { en: "", de: "" }] })}>
            ＋ Eintrag
          </button>
        </div>

        {d.grammar.length > 0 && (
          <>
            <h2>Grammatik</h2>
            {d.grammar.map((g, i) => (
              <div key={i} className="note">
                <button className="icon-btn float" aria-label="Löschen" onClick={() => setD({ ...d, grammar: d.grammar.filter((_, j) => j !== i) })}>×</button>
                <p>{g.rule}</p>
                {g.examples.map((e, k) => <p key={k} className="muted">{e}</p>)}
              </div>
            ))}
          </>
        )}

        {d.texts.length > 0 && (
          <>
            <h2>Texte</h2>
            {d.texts.map((t, i) => (
              <div key={i} className="note">
                <button className="icon-btn float" aria-label="Löschen" onClick={() => setD({ ...d, texts: d.texts.filter((_, j) => j !== i) })}>×</button>
                {t.title && <strong>{t.title}</strong>}
                <p className="pre">{t.text}</p>
              </div>
            ))}
          </>
        )}

        {d.exercises.length > 0 && <p className="muted small">{d.exercises.length} Übungsaufgaben erkannt.</p>}

        {err && <p className="error">{err}</p>}
        <div className="row gap">
          <button className="btn" onClick={onBack} disabled={busy}>Zurück</button>
          <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Speichert …" : "Zur Einheit hinzufügen"}</button>
        </div>
      </div>
    </>
  );
}
