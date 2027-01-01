import { useEffect, useState } from "react";
import { Dashboard } from "./views/Dashboard";
import { Upload } from "./views/Upload";
import { UnitView } from "./views/UnitView";
import { Study } from "./views/Study";
import { Mobile } from "./views/Mobile";
import { MyProfile } from "./MyProfile";
import { Subjects } from "./views/Subjects";
import { WhoPicker } from "./WhoPicker";
import { DialogHost } from "./Dialog";
import { NewUnit } from "./views/NewUnit";
import { Trainer } from "./views/Trainer";
import { Ic } from "./icons";
import { LogoFull } from "./Logo";
import { api, userStore, type User } from "./api";
import type { Stats } from "../shared/types";
import { Celebration } from "./Celebration";
import { Progress } from "./views/Progress";
import { MobileNav } from "./MobileNav";
import { Parent, ParentGate } from "./views/Parent";
import { Fructus } from "./views/Fructus";
import { FructusPill, GameUnlock } from "./game/FructusPill";
import { voiceCfg } from "./util";
import type { StudyMode } from "../shared/types";
import { SUBJECT_LIST } from "../shared/subjects";

export const SUBJECTS = SUBJECT_LIST;

/** Zuletzt benutztes Fach (für Einstellungen und Startseite). */
const lastSubject = () => {
  const v = localStorage.getItem("adjuvo.subject");
  return SUBJECT_LIST.some((s) => s.id === v) ? v! : "english";
};

export function go(path: string) {
  location.hash = path;
}

function useRoute() {
  const [hash, setHash] = useState(location.hash.slice(1) || `/${lastSubject()}`);
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1) || `/${lastSubject()}`);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [path, query = ""] = hash.split("?");
  return { key: hash, parts: path.split("/").filter(Boolean), params: new URLSearchParams(query) };
}

/** Kleine Anzeige oben rechts: Streak und XP über alle Fächer, führt zum Fortschritts-Dashboard. */
function TopStats({ routeKey }: { routeKey: string }) {
  const [st, setSt] = useState<Stats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  useEffect(() => {
    const load = () => api.stats().then(setSt).catch(() => {});
    load();
    window.addEventListener("adjuvo:streak", load); // nach einem neuen Serientag sofort aktualisieren
    window.addEventListener("adjuvo:fruit", load); // nach einem Fructus-Level
    return () => {
      window.removeEventListener("adjuvo:streak", load);
      window.removeEventListener("adjuvo:fruit", load);
    };
  }, [routeKey]);
  useEffect(() => {
    const loadUsers = () => api.users().then(setUsers).catch(() => {});
    loadUsers();
    window.addEventListener("adjuvo:users", loadUsers); // Profil gespeichert (Name, Farbe)
    return () => window.removeEventListener("adjuvo:users", loadUsers);
  }, [routeKey]);
  const [unlockDone, setUnlockDone] = useState(0); // zuletzt weggeklickte Stufe (bis die Statistik neu geladen ist)
  const me = users.find((u) => u.id === userStore.get()) ?? users[0];
  if (!st) return <div className="topstats" />;
  const k = st.streak;
  return (
    <div className="topstats">
      {me && (
        <a className="pill user-pill" href="#" onClick={(e) => { e.preventDefault(); window.dispatchEvent(new Event("adjuvo:me")); }} title="Mein Profil: wechseln, Stimme, PIN">
          <span className="avatar sm" style={{ ["--c" as string]: me.color }}>{me.name.charAt(0).toUpperCase()}</span>
          <b>{me.name}</b>
        </a>
      )}
      <a className={"pill flame" + (k.todayDone ? "" : " idle")} href="#/stats" title={k.todayDone ? "Serie: Heute geschafft" : `Noch ${Math.max(0, k.minXp - st.today)} XP, dann zählt der heutige Tag`}>
        <Ic name="flame" size={17} /> <b>{k.current}</b> <span className="pill-unit">{k.current === 1 ? "Tag" : "Tage"}</span>
      </a>
      <a className="pill star" href="#/stats" title="XP heute (alle Fächer)">
        <Ic name="star" size={17} /> <b>+{st.today}</b> <span className="pill-unit">heute</span>
      </a>
      <a className="pill trophy" href="#/stats" title="XP insgesamt (alle Fächer)">
        <Ic name="trophy" size={17} /> <b>{st.total}</b> <span className="pill-unit">XP</span>
      </a>
      <FructusPill game={st.game} />
      {st.game.unseen > 0 && st.game.unseen !== unlockDone && <GameUnlock game={st.game} onDone={() => setUnlockDone(st.game.unseen)} />}
    </div>
  );
}

export function App() {
  const { key, parts, params } = useRoute();
  const subject = parts[0] ?? lastSubject();
  const page = parts[1];

  const [enabled, setEnabled] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("adjuvo.enabled") ?? "null") ?? ["german", "english"];
    } catch {
      return ["german", "english"];
    }
  });
  useEffect(() => {
    const load = () =>
      api.settings().then((s) => {
        voiceCfg.voices = s.current;
        voiceCfg.slow = s.slow;
        setEnabled(s.enabled);
        localStorage.setItem("adjuvo.enabled", JSON.stringify(s.enabled));
      }).catch(() => {});
    load();
    window.addEventListener("adjuvo:settings", load); // Einstellungen geändert: Seitenleiste neu aufbauen
    return () => window.removeEventListener("adjuvo:settings", load);
  }, []);

  useEffect(() => {
    if (SUBJECT_LIST.some((x) => x.id === subject)) localStorage.setItem("adjuvo.subject", subject);
  }, [subject]);


  if (subject === "m" && parts[1]) return <Mobile token={parts[1]} />;

  const inSettings = subject === "settings"; // alte Adresse: öffnet „Mein Profil“
  const inStats = subject === "stats";
  const inParent = subject === "parent";
  const inFructus = subject === "fructus";
  const inSubjects = subject === "subjects";
  const activeSubject = inSettings || inStats || inParent || inFructus || inSubjects ? lastSubject() : subject;

  useEffect(() => {
    if (!inSettings) return;
    location.replace(`#/${lastSubject()}`);
    window.dispatchEvent(new Event("adjuvo:me"));
  }, [inSettings]);

  let view;
  if (inSubjects) view = <Subjects />;
  else if (inParent) view = <ParentGate><Parent /></ParentGate>;
  else if (inStats) view = <Progress />;
  else if (inFructus) view = <Fructus key={key} level={parts[1] ? Number(parts[1]) : null} />;
  else if (page === "new") view = <NewUnit subject={subject} />;
  else if (page === "trainer") view = <Trainer subject={subject} />;
  else if (page === "upload") view = <Upload key={key} subject={subject} unitId={params.get("unit") ? Number(params.get("unit")) : null} />;
  else if (page === "unit" && parts[2]) view = <UnitView subject={subject} id={Number(parts[2])} />;
  else if (page === "study" && parts[2])
    view = (
      <Study
        key={key}
        subject={subject}
        mode={parts[2] as StudyMode}
        unitId={params.get("unit") ? Number(params.get("unit")) : null}
        scope={(params.get("scope") as "due" | "weak" | null) ?? undefined}
        topic={params.get("topic")}
      />
    );
  else view = <Dashboard subject={subject} />;

  return (
    <div className="shell">
      <WhoPicker />
      <MyProfile />
      <DialogHost />
      <Celebration />
      <nav className="side">
        <a className="brand" href={`#/${lastSubject()}`}>
          <LogoFull size={60} />
        </a>
        <div className="subjects">
          {SUBJECTS.filter((s) => enabled.includes(s.id) || s.id === subject).map((s) => {
            const on = !inSettings && !inStats && !inParent && !inFructus && s.id === activeSubject;
            return (
              <div key={s.id} className="subject-group">
                <a href={`#/${s.id}`} className={"subject" + (on ? " active" : "")}>
                  <span className="badge" style={{ ["--c" as string]: s.color }}><Ic name={s.icon} size={18} /></span>
                  <span className="label">{s.label}</span>
                </a>
                {on && (
                  <div className="subnav">
                    <a href={`#/${s.id}`} className={page !== "new" ? "on" : ""}>
                      <Ic name="cards" size={16} /> Übersicht
                    </a>
                    <a href={`#/${s.id}/new`} className={page === "new" ? "on" : ""}>
                      <Ic name="plus" size={16} /> Neue Einheit
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <a className={"subject small-link first" + (inSubjects ? " active" : "")} href="#/subjects">
          <span className="badge" style={{ ["--c" as string]: "#14a394" }}><Ic name="books" size={18} /></span>
          <span className="label">Fächer</span>
        </a>
        <a className={"subject small-link" + (inStats ? " active" : "")} href="#/stats">
          <span className="badge" style={{ ["--c" as string]: "#e0a100" }}><Ic name="trophy" size={18} /></span>
          <span className="label">Mein Fortschritt</span>
        </a>
        <a className={"subject small-link" + (inParent ? " active" : "")} href="#/parent">
          <span className="badge" style={{ ["--c" as string]: "#8b6cf0" }}><Ic name="lock" size={18} /></span>
          <span className="label">Eltern-Bereich</span>
        </a>
      </nav>
      <MobileNav enabled={enabled} subject={activeSubject} page={page} where={inSubjects ? "subjects" : inStats || inFructus ? "stats" : inParent ? "parent" : "subject"} routeKey={key} />
      <main className="main">
        <TopStats routeKey={key} />
        {view}
      </main>
    </div>
  );
}
