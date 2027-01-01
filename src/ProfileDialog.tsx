import { useEffect, useState } from "react";
import { api, switchProfile, userStore, type Settings, type User, type UserPatch } from "./api";
import { Ic } from "./icons";
import { confirmDialog, promptDialog } from "./Dialog";
import { VoicePicker } from "./VoicePicker";

const COLORS = ["#ef5a33", "#d9488f", "#8b6cf0", "#4f9dff", "#14a394", "#5cc22e", "#e0a100", "#2d2a36"];
export const gameLine = (r: number, l: number, xp: number) => `${r} ${r === 1 ? "Runde" : "Runden"} · ${l} ${l === 1 ? "Level" : "Levels"} · ${xp} Frucht-XP`;
const GOALS = [0, 3000, 4000, 5000, 6000, 8000, 10000];
const GOAL_MAX = 30000;
const fmt = (n: number) => n.toLocaleString("de-CH");

/**
 * Das eine Profilfenster, egal ob über den Namensknopf oben (`self`) oder den Eltern-Bereich geöffnet.
 * Was änderbar ist, hängt von der Berechtigung ab:
 * - Eltern-Bereich (entsperrt) oder eigenes Elternprofil: alles.
 * - Eigenes Kinderprofil: Farbe, Stimmen, Tempo, eigene PIN; Wochenziel und Fructus nur zum Lesen, Rolle/Zurücksetzen/Löschen nicht sichtbar.
 * `user = null` legt ein neues Profil an (nur Eltern-Bereich).
 */
export function ProfileDialog({ user, canDelete, onClose, onSaved, self = false, others = [] }: {
  user: User | null;
  canDelete: boolean;
  onClose: () => void;
  onSaved: () => void;
  self?: boolean; // über den Namensknopf: eigenes Profil, mit „Profil wechseln“ und eigener PIN
  others?: User[]; // für „Profil wechseln“
}) {
  const admin = !self || !!user?.isParent; // darf Eltern-Einstellungen ändern
  const [cfg, setCfg] = useState<Settings | null>(null);
  const [name, setName] = useState(user?.name ?? "");
  const [color, setColor] = useState(user?.color ?? COLORS[Math.floor(Math.random() * COLORS.length)]);
  const [isParent, setIsParent] = useState(user?.isParent ?? false);
  const [gameEnabled, setGameEnabled] = useState(user?.gameEnabled ?? true);
  const [goal, setGoal] = useState(user?.goal ?? 0);
  // eigenes Ziel als Text: das Feld darf beim Tippen nicht leer springen, wenn die Zahl eine Vorgabe trifft
  const [goalText, setGoalText] = useState(user && !GOALS.includes(user.goal) ? String(user.goal) : "");
  const [live, setLive] = useState(user?.game.live ?? false);
  const [voices, setVoices] = useState<Record<string, string>>(user?.voices ?? {});
  const [slow, setSlow] = useState(user?.slow ?? false);
  const [rounds, setRounds] = useState(user?.game.rounds ?? 0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [hasPin, setHasPin] = useState(user?.hasPin ?? false);
  const [pin1, setPin1] = useState("");
  const [pin2, setPin2] = useState("");
  const needPin = admin && isParent && !hasPin; // Elternprofile brauchen eine PIN
  const isCurrent = !!user && userStore.get() === user.id;

  useEffect(() => {
    api.settings().then((s) => {
      setCfg(s);
      if (!user) setVoices(s.current); // neues Profil: mit den aktuellen Stimmen beginnen
    }).catch((e) => setErr(e.message));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []); // eslint-disable-line

  async function save() {
    if (admin && !name.trim()) return setErr("Bitte einen Namen eingeben.");
    if (needPin && !/^\d{4,8}$/.test(pin1)) return setErr("Elternprofile brauchen eine PIN aus 4 bis 8 Ziffern.");
    if (needPin && pin1 !== pin2) return setErr("Die beiden PINs sind nicht gleich.");
    setBusy(true);
    setErr("");
    try {
      const patch: UserPatch = admin
        ? { name: name.trim(), color, isParent, gameEnabled, voices, slow, ...(isParent ? {} : { goal }), ...(needPin ? { pin: pin1 } : {}) }
        : { color, voices, slow }; // Kind am eigenen Profil
      const id = user ? user.id : (await api.addUser(name.trim())).id;
      await api.updateUser(id, patch);
      if (isCurrent) window.dispatchEvent(new Event("adjuvo:settings")); // eigene Stimmen sofort übernehmen
      window.dispatchEvent(new Event("adjuvo:fruit")); // Kopfleiste (Fructus) neu laden
      window.dispatchEvent(new Event("adjuvo:users")); // Namensknopf/Farbe oben
      onSaved();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function useHere() {
    if (user) switchProfile(user);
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

  /** Eigene PIN ändern oder entfernen (mit der bisherigen PIN). */
  async function changeOwnPin(remove: boolean) {
    if (!user) return;
    setErr("");
    setNote("");
    let old: string | undefined;
    if (hasPin) {
      const o = await promptDialog({ title: "Bisherige PIN", message: remove ? "Zum Entfernen bitte die bisherige PIN eingeben." : "Bitte zuerst die bisherige PIN eingeben.", placeholder: "PIN", confirmLabel: "Weiter", secret: true });
      if (o === null) return;
      old = o;
    }
    if (remove && !(await confirmDialog({ title: "PIN entfernen?", message: `Danach kann jedes Profil auf diesem Gerät zu ${user.name} wechseln.`, confirmLabel: "Entfernen", danger: true }))) return;
    const pin = remove ? null : await askNewPin();
    if (!remove && pin === null) return;
    try {
      await api.setProfilePin(user.id, { old, pin });
      setHasPin(!remove);
      setNote(remove ? "Die PIN ist entfernt." : "Die PIN ist gespeichert.");
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  /** Vergessene PIN eines Elternprofils ersetzen (Eltern-Bereich ist entsperrt, die alte PIN braucht es nicht). */
  async function newParentPin() {
    if (!user) return;
    const a = await promptDialog({ title: `Neue PIN für ${user.name}`, message: "4 bis 8 Ziffern.", placeholder: "PIN", confirmLabel: "Weiter", secret: true });
    if (a === null) return;
    const b = await promptDialog({ title: "PIN wiederholen", message: "Bitte die neue PIN noch einmal eingeben.", placeholder: "PIN", confirmLabel: "Speichern", secret: true });
    if (b === null) return;
    if (a !== b) return setErr("Die beiden PINs waren nicht gleich.");
    try {
      await api.setProfilePin(user.id, { pin: a });
      setNote(`${user.name} hat eine neue PIN.`);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function resetPin() {
    if (!user) return;
    if (!(await confirmDialog({ title: `PIN von ${user.name} zurücksetzen?`, message: "Die persönliche PIN wird entfernt. Das Profil kann danach im eigenen Profil (Namensknopf oben) eine neue PIN setzen.", confirmLabel: "Zurücksetzen", danger: true }))) return;
    await api.resetProfilePin(user.id);
    setHasPin(false);
    setNote(`Die PIN von ${user.name} ist entfernt.`);
    onSaved();
  }

  async function resetXp() {
    if (!user) return;
    if (!(await confirmDialog({ title: `XP von ${user.name} zurücksetzen?`, message: "XP, Serie, Verlauf und Fructus-Fortschritt werden auf 0 gesetzt. Gelernte Vokabeln und Karten bleiben erhalten.", confirmLabel: "Zurücksetzen", danger: true }))) return;
    await api.resetXp(user.id);
    setNote("XP und Serie wurden zurückgesetzt.");
    onSaved();
  }

  async function remove() {
    if (!user) return;
    if (!(await confirmDialog({ title: `Profil „${user.name}“ löschen?`, message: "Alle XP und der gesamte Lernfortschritt dieses Profils gehen verloren. Die Einheiten selbst bleiben erhalten.", confirmLabel: "Profil löschen", danger: true }))) return;
    try {
      await api.deleteUser(user.id);
      if (isCurrent) {
        const rest = (await api.users()).find((u) => u.id !== user.id);
        if (rest) userStore.set(rest.id);
        location.reload();
        return;
      }
      onSaved();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function changeMode(on: boolean) {
    if (!user) return;
    try {
      const r = await api.setFructus({ userId: user.id, live: on });
      setLive(r.live);
      setRounds(r.rounds);
      setNote(on ? `${user.name} spielt Fructus jetzt live (mit Runden).` : `${user.name} spielt Fructus wieder als Vorschau.`);
      window.dispatchEvent(new Event("adjuvo:fruit"));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function gift() {
    if (!user) return;
    try {
      const r = await api.setFructus({ userId: user.id, gift: 2 });
      setRounds(r.rounds);
      setNote(`${user.name} hat jetzt ${r.rounds} Runden.`);
      window.dispatchEvent(new Event("adjuvo:fruit"));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const fructusLine = !gameEnabled ? "ausgeschaltet" : isParent && !live ? "Vorschau-Modus" : user ? gameLine(rounds + (user.game.activeLevel ? 1 : 0), user.game.levelsDone, user.game.fruitXp) : "an";

  return (
    <div className="pdlg-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="pdlg" role="dialog" aria-modal="true" aria-label={user ? `Profil ${user.name}` : "Neues Profil"} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <header className="pdlg-head">
          <span className="avatar big" style={{ ["--c" as string]: color }}>{(name.trim() || "?").charAt(0).toUpperCase()}</span>
          <div>
            <h2>{user ? (self ? user.name : "Profil bearbeiten") : "Neues Profil"}</h2>
            {isCurrent && <span className="tag">{self ? "Mein Profil auf diesem Gerät" : "aktiv auf diesem Gerät"}</span>}
          </div>
          <button type="button" className="icon-btn pdlg-x" aria-label="Schliessen" onClick={onClose}><Ic name="x" size={18} /></button>
        </header>

        {self && others.length > 0 && (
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
          {admin && (
            <>
              <label className="pdlg-label" htmlFor="pdlg-name">Name</label>
              <input id="pdlg-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Name" autoFocus={!user} autoComplete="off" />
            </>
          )}
          <div className="pdlg-label">Farbe</div>
          <div className="color-row" role="radiogroup" aria-label="Farbe">
            {COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} className={"color-dot" + (c === color ? " on" : "")} style={{ ["--c" as string]: c }} onClick={() => setColor(c)} />
            ))}
          </div>
        </section>

        {admin && (
          <section className="pdlg-sec">
            <div className="pdlg-label">Rolle</div>
            <div className="role-seg" role="radiogroup" aria-label="Rolle">
              <button type="button" role="radio" aria-checked={!isParent} className={!isParent ? "on" : ""} onClick={() => setIsParent(false)}>Kind</button>
              <button type="button" role="radio" aria-checked={isParent} className={isParent ? "on" : ""} onClick={() => setIsParent(true)}>Elternteil</button>
            </div>
            <p className="muted small">
              {isParent
                ? "Elternteil: braucht eine eigene PIN. Diese PIN öffnet den Eltern-Bereich, die Fächer und jedes Profil. Kein Wochenziel; Fructus wahlweise als Vorschau (alles offen, ohne Runden) oder live wie ein Kind."
                : `Kind: Wochenziel möglich, erscheint in der Übersicht im Eltern-Bereich. Fructus-Runden gibt es alle ${fmt(user?.game.stageXp ?? 5000)} Lern-XP (einstellbar im Eltern-Bereich).`}
            </p>
            {needPin && (
              <div className="pin-pair">
                <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} placeholder="PIN (4 bis 8 Ziffern)" value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, ""))} aria-label="PIN für das Elternprofil" />
                <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} placeholder="PIN wiederholen" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} aria-label="PIN wiederholen" />
              </div>
            )}
          </section>
        )}

        {!isParent && (
          <section className="pdlg-sec">
            <div className="pdlg-label">Wochenziel</div>
            {admin ? (
              <>
                <div className="chips">
                  {GOALS.map((g) => (
                    <button key={g} type="button" className={"chip pick" + (goal === g && !goalText ? " on" : "")} onClick={() => (setGoal(g), setGoalText(""))}>{g === 0 ? "kein Ziel" : g}</button>
                  ))}
                  <input className={"goal-input" + (goalText ? " on" : "")} type="text" inputMode="numeric" maxLength={5} placeholder="eigenes" value={goalText} aria-label="Eigenes Wochenziel"
                    onChange={(e) => {
                      const t = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
                      setGoalText(t);
                      setGoal(t ? Math.min(GOAL_MAX, Number(t)) : 0);
                    }} />
                </div>
                <p className="muted small">XP pro Woche (Montag bis Sonntag), eigenes Ziel bis {fmt(GOAL_MAX)}. Serien-Boni und Frucht-XP zählen nicht.</p>
              </>
            ) : (
              <p className="pdlg-info">{goal ? <><b>{fmt(goal)} XP</b> pro Woche</> : "kein Wochenziel"}<span className="muted small"> · legen die Eltern fest</span></p>
            )}
          </section>
        )}

        <section className="pdlg-sec">
          {admin ? (
            <>
              <label className="toggle">
                <span>
                  <strong>Fructus</strong> (Belohnungsspiel)
                  <span className="muted small"> {fructusLine}</span>
                </span>
                <input type="checkbox" checked={gameEnabled} onChange={(e) => setGameEnabled(e.target.checked)} />
                <span className="switch" />
              </label>
              {user && gameEnabled && isParent && user.isParent && (
                <div className="role-seg" role="radiogroup" aria-label="Fructus-Modus">
                  <button type="button" role="radio" aria-checked={!live} className={!live ? "on" : ""} onClick={() => live && changeMode(false)}>Vorschau</button>
                  <button type="button" role="radio" aria-checked={live} className={live ? "on" : ""} onClick={() => !live && changeMode(true)}>Live</button>
                </div>
              )}
              {user && gameEnabled && (!isParent || live) && (
                <button type="button" className="btn small-btn" onClick={gift}><Ic name="sparkles" size={15} /> +2 Runden schenken</button>
              )}
            </>
          ) : (
            <>
              <div className="pdlg-label">Fructus</div>
              <p className="pdlg-info">{fructusLine}{gameEnabled && <span className="muted small"> · neue Runden alle {fmt(user?.game.stageXp ?? 5000)} Lern-XP</span>}</p>
            </>
          )}
        </section>

        <section className="pdlg-sec">
          <div className="pdlg-label">Stimmen</div>
          {cfg?.ttsPending ? <p className="muted small tts-pending">Sprachausgabe wird vorbereitet: noch {cfg.ttsPending} Texte.</p> : null}
          {cfg ? <VoicePicker voices={cfg.voices} samples={cfg.samples} value={voices} slow={slow} onPick={(lang, id) => setVoices((v) => ({ ...v, [lang]: id }))} /> : <p className="muted">Lädt …</p>}
          <label className="toggle" style={{ marginTop: "0.7rem" }}>
            <span><strong>Langsamer sprechen</strong><span className="muted small"> Hilfreich zum Heraushören einzelner Wörter.</span></span>
            <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} />
            <span className="switch" />
          </label>
        </section>

        {user && (
          <section className="pdlg-sec">
            <div className="pdlg-label">{self ? "Meine PIN" : "Profil-PIN"}</div>
            {self ? (
              <>
                <p className="muted small">
                  {hasPin ? "Dein Profil ist mit deiner PIN geschützt." : "Ohne PIN kann jedes Profil auf diesem Gerät zu dir wechseln."}
                  {user.isParent && " Als Elternteil öffnet deine PIN auch den Eltern-Bereich, die Fächer und jedes Profil. Elternprofile brauchen immer eine PIN."}
                </p>
                <div className="row gap">
                  <button type="button" className="btn small-btn" onClick={() => changeOwnPin(false)}><Ic name="lock" size={15} /> {hasPin ? "PIN ändern" : "PIN einschalten"}</button>
                  {hasPin && !user.isParent && <button type="button" className="btn small-btn danger" onClick={() => changeOwnPin(true)}>PIN entfernen</button>}
                </div>
              </>
            ) : (
              <>
                <p className="muted small">{hasPin ? `${user.name} hat eine eigene PIN.` : `${user.name} hat keine eigene PIN.`} Ändern kann sie das Profil selbst (Namensknopf oben).</p>
                {hasPin && user.isParent && <button type="button" className="btn small-btn" onClick={newParentPin}><Ic name="lock" size={15} /> Neue PIN vergeben</button>}
                {hasPin && !user.isParent && <button type="button" className="btn small-btn danger" onClick={resetPin}><Ic name="refresh" size={15} /> PIN zurücksetzen</button>}
              </>
            )}
          </section>
        )}

        {user && admin && (
          <section className="pdlg-sec pdlg-actions">
            {!isCurrent && <button type="button" className="btn" onClick={useHere}><Ic name="check" size={16} /> Auf diesem Gerät verwenden</button>}
            <button type="button" className="btn danger" onClick={resetXp}><Ic name="refresh" size={16} /> XP und Serie zurücksetzen</button>
            {canDelete && <button type="button" className="btn danger" onClick={remove}><Ic name="trash" size={16} /> Profil löschen</button>}
          </section>
        )}

        {note && <p className="pdlg-note">{note}</p>}
        {err && <p className="error">{err}</p>}
        <footer className="pdlg-foot">
          <button type="button" className="btn" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="btn primary" disabled={busy || (admin && !name.trim())}>{user ? "Speichern" : "Profil anlegen"}</button>
        </footer>
      </form>
    </div>
  );
}
