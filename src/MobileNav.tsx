import { useEffect, useRef, useState } from "react";
import { Ic } from "./icons";
import { Logo } from "./Logo";
import { SUBJECT_LIST } from "../shared/subjects";

type Props = {
  enabled: string[];
  /** Fach, das gerade (oder zuletzt) offen war */
  subject: string;
  /** Aktuelle Seite innerhalb des Fachs, z. B. „new“ */
  page?: string;
  where: "subject" | "stats" | "parent" | "settings" | "subjects";
  routeKey: string;
};

/**
 * Untere Leiste auf dem Handy mit festen Plätzen (Logo, aktuelles Fach, Fächer-Menü, Fortschritt, Eltern, Einstellungen).
 * Alle Fächer liegen in einem Blatt, das von unten hochfährt – so sind sie auch bei 15 Fächern auf einmal sichtbar.
 */
export function MobileNav({ enabled, subject, page, where, routeKey }: Props) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const cur = SUBJECT_LIST.find((s) => s.id === subject) ?? SUBJECT_LIST[0];
  const list = SUBJECT_LIST.filter((s) => enabled.includes(s.id) || s.id === cur.id);

  useEffect(() => setOpen(false), [routeKey]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      toggle.current?.focus(); // Fokus zurück zum Knopf
    };
  }, [open]);

  const inSubject = where === "subject";
  return (
    <>
      <nav className="mobilebar" aria-label="Hauptnavigation">
        <a className="tab logo" href={`#/${cur.id}`} aria-label="Zur Startseite"><Logo size={30} /></a>
        <a className={"tab" + (inSubject ? " active" : "")} href={`#/${cur.id}`} aria-current={inSubject ? "page" : undefined}>
          <span className="badge" style={{ ["--c" as string]: cur.color }}><Ic name={cur.icon} size={18} /></span>
          <span className="tab-label">{cur.label}</span>
        </a>
        <button ref={toggle} className={"tab menu" + (open ? " open" : "")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="badge" style={{ ["--c" as string]: "#857d6c" }}><Ic name="up" size={18} stroke={3} /></span>
          <span className="tab-label">Fächer</span>
        </button>
        <span className="tab-sep" aria-hidden="true" />
        <a className={"tab icon" + (where === "stats" ? " active" : "")} href="#/stats" aria-label="Mein Fortschritt">
          <span className="badge" style={{ ["--c" as string]: "#e0a100" }}><Ic name="trophy" size={18} /></span>
        </a>
        <a className={"tab icon" + (where === "parent" ? " active" : "")} href="#/parent" aria-label="Eltern-Bereich">
          <span className="badge" style={{ ["--c" as string]: "#8b6cf0" }}><Ic name="lock" size={18} /></span>
        </a>
        <a className={"tab icon" + (where === "settings" ? " active" : "")} href="#/settings" aria-label="Einstellungen">
          <span className="badge" style={{ ["--c" as string]: "#857d6c" }}><Ic name="sliders" size={18} /></span>
        </a>
      </nav>

      {open && (
        <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Fächer">
            <div className="sheet-head">
              <strong>Fächer</strong>
              <button ref={closeBtn} className="icon-btn" aria-label="Schliessen" onClick={() => setOpen(false)}><Ic name="x" size={18} /></button>
            </div>
            <div className="sheet-actions" aria-label={cur.label}>
              <a className={page !== "new" && inSubject ? "on" : ""} href={`#/${cur.id}`}><Ic name="cards" size={18} /> Übersicht</a>
              <a className={page === "new" && inSubject ? "on" : ""} href={`#/${cur.id}/new`}><Ic name="plus" size={18} /> Neue Einheit</a>
            </div>
            <div className="sheet-grid">
              {list.map((s) => (
                <a key={s.id} href={`#/${s.id}`} className={"sheet-subject" + (s.id === cur.id ? " active" : "")} aria-current={s.id === cur.id ? "true" : undefined}>
                  <span className="badge" style={{ ["--c" as string]: s.color }}><Ic name={s.icon} size={22} /></span>
                  <span>{s.label}</span>
                </a>
              ))}
            </div>
            <a className={"sheet-manage" + (where === "subjects" ? " on" : "")} href="#/subjects"><Ic name="books" size={18} /> Fächer auswählen</a>
          </div>
        </div>
      )}
    </>
  );
}
