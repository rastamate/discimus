import { promptDialog } from "./Dialog";
import type { Card, Draft, GameSummary, GrammarItem, Overview, Stats, StreakEvent, UnitDetail } from "../shared/types";

export type Settings = {
  voice: string;
  current: Record<string, string>;
  slow: boolean;
  weekendPause: boolean;
  samples: Record<string, string>;
  ttsPending: number;
  enabled: string[];
  books: Record<string, string>;
  voices: { id: string; label: string; desc: string; country: "gb" | "us" | "sct" | "de" | "fr" | "it"; lang: "en" | "de" | "fr" | "it"; available: boolean }[];
};

export type GameState = GameSummary & {
  worlds: { world: number; name: string; levels: { id: number; stars: number; best: number; reached: boolean }[] }[];
};
export type GameResult = { stars: number; newBest: boolean; xp: number; roundOver: boolean; attemptsLeft: number; rounds: number; preview?: boolean };
export type ParentGame = { enabled: boolean; rounds: number; activeLevel: number | null; fruitXp: number; levelsDone: number; nextAt: number; learnXp: number };
export type BonusCard = { id: number; subject: string; prompt: string; answer: string; options: string[] };

export type User = { id: number; name: string; color: string; isParent: boolean; hasPin: boolean; locked: boolean; gameEnabled: boolean; game: ParentGame; goal: number; voices: Record<string, string>; slow: boolean };
export type UserPatch = Partial<Pick<User, "name" | "color" | "isParent" | "gameEnabled" | "goal" | "voices" | "slow">>;

/** Aktives Profil dieses Geräts (kein Login: nur eine Auswahl, im Browser gemerkt). */
export const userStore = {
  get: (): number | null => {
    const v = Number(localStorage.getItem("adjuvo.user"));
    return Number.isInteger(v) && v > 0 ? v : null;
  },
  set: (id: number) => {
    const changed = localStorage.getItem("adjuvo.user") !== String(id);
    if (profileStore.get()?.u !== id) profileStore.clear(); // Profil-Schlüssel gilt nur bis zum Wechsel
    localStorage.setItem("adjuvo.user", String(id));
    if (changed) window.dispatchEvent(new Event("adjuvo:settings")); // Stimmen/Tempo des Profils neu laden
  },
};

/** Profil-Schlüssel nach richtiger Profil-PIN (gilt, bis das Gerät das Profil wechselt). */
export const profileStore = {
  get: (): { u: number; k: string } | null => {
    try {
      return JSON.parse(localStorage.getItem("adjuvo.profileKey") ?? "null");
    } catch {
      return null;
    }
  },
  set: (u: number, k: string) => (k ? localStorage.setItem("adjuvo.profileKey", JSON.stringify({ u, k })) : localStorage.removeItem("adjuvo.profileKey")),
  clear: () => localStorage.removeItem("adjuvo.profileKey"),
};

async function unlockProfile(id: number, pin: string): Promise<string> {
  const res = await fetch(`/api/users/${id}/unlock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.error ?? `Fehler ${res.status}`);
  return j.key ?? "";
}

/**
 * Auf ein anderes Profil wechseln. Geschützte Profile (eigene PIN, Elternprofil mit Eltern-PIN) fragen nach der PIN.
 * false = abgebrochen. Nach dem Wechsel lädt die Seite neu.
 */
export async function switchProfile(u: { id: number; name: string; locked: boolean; isParent: boolean }): Promise<boolean> {
  localStorage.setItem("adjuvo.userDay", new Date().toLocaleDateString("sv")); // heute nicht nochmal fragen
  if (u.id === userStore.get() && (!u.locked || profileStore.get()?.u === u.id)) return true;
  let key = "";
  if (u.locked) {
    let msg = u.isParent ? `${u.name} ist ein Elternprofil. Bitte gib die Eltern-PIN oder die PIN von ${u.name} ein.` : `Bitte gib die PIN von ${u.name} ein.`;
    for (;;) {
      const pin = await promptDialog({ title: `Profil ${u.name}`, message: msg, placeholder: "PIN", confirmLabel: "Öffnen", secret: true });
      if (pin === null) return false;
      try {
        key = await unlockProfile(u.id, pin);
        break;
      } catch (e) {
        msg = (e as Error).message;
      }
    }
  }
  profileStore.set(u.id, key); // zuerst: userStore.set löst sofort Anfragen aus
  userStore.set(u.id);
  location.reload();
  return true;
}

/** Entsperr-Token der Eltern-PIN (gilt serverseitig 15 Minuten ab letzter Benutzung). */
export const parentStore = {
  get: () => localStorage.getItem("adjuvo.parent"),
  set: (t: string) => localStorage.setItem("adjuvo.parent", t),
  clear: () => localStorage.removeItem("adjuvo.parent"),
};
const parentChanged = () => window.dispatchEvent(new Event("adjuvo:parent"));

/** Prüft die PIN auf dem Server und merkt sich den Token. Wirft bei falscher PIN. */
export async function unlockWith(pin: string): Promise<void> {
  const res = await fetch("/api/parent/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.error ?? `Fehler ${res.status}`);
  parentStore.set(j.token);
  parentChanged();
}

let asking: Promise<boolean> | null = null;
/** PIN-Popup (wiederholt sich bei falscher PIN). true = entsperrt, false = abgebrochen. */
export function askParentPin(): Promise<boolean> {
  asking ??= (async () => {
    let msg = "Diese Aktion ist nur für Eltern. Bitte gib die PIN ein.";
    for (;;) {
      const pin = await promptDialog({ title: "Eltern-PIN", message: msg, placeholder: "PIN", confirmLabel: "Entsperren", secret: true });
      if (pin === null) return false;
      try {
        await unlockWith(pin);
        return true;
      } catch (e) {
        msg = (e as Error).message;
      }
    }
  })().finally(() => (asking = null));
  return asking;
}

/** Echtes Serien-Ereignis (Tage, Bonus, Meilenstein). Nicht zu verwechseln mit dem Feld `streak` der Statistik. */
export const isStreakEvent = (v: unknown): v is StreakEvent =>
  !!v && typeof v === "object" && typeof (v as StreakEvent).days === "number" && typeof (v as StreakEvent).bonus === "number" && "milestone" in v;

async function req<T>(url: string, init?: RequestInit, retried = false): Promise<T> {
  const headers = new Headers(init?.headers);
  const pt = parentStore.get();
  if (pt) headers.set("x-parent", pt);
  const uid = userStore.get();
  if (uid) headers.set("x-user", String(uid));
  const pk = profileStore.get();
  if (pk && pk.u === uid) headers.set("x-profile", pk.k);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let msg = `Fehler ${res.status}`;
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
      // Nur für Eltern: PIN erfragen und die Anfrage einmal wiederholen
      if (res.status === 403 && j?.code === "parent" && !retried && (await askParentPin())) return req<T>(url, init, true);
      // Geschütztes Profil ohne gültigen Schlüssel: Profilwahl zeigen
      if (res.status === 401 && j?.code === "profile") {
        if (profileStore.get()?.k === pk?.k) profileStore.clear(); // nur den mitgeschickten (ungültigen) Schlüssel verwerfen
        window.dispatchEvent(new Event("adjuvo:who"));
      }
    } catch {}
    throw new Error(msg);
  }
  const data = (await res.json()) as T;
  // Neuer Serientag oder Meilenstein: die Oberfläche zeigt die Animation
  const ev = (data as { streak?: unknown })?.streak;
  if (!url.startsWith("/api/stats") && isStreakEvent(ev)) window.dispatchEvent(new CustomEvent("adjuvo:streak", { detail: ev }));
  return data;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  overview: (s: string) => req<Overview>(`/api/subjects/${s}/overview`),
  analyze: (s: string, files: Blob[]) => {
    const fd = new FormData();
    files.forEach((f, i) => fd.append("images", f, `page-${i + 1}.jpg`));
    return req<Draft>(`/api/subjects/${s}/analyze`, { method: "POST", body: fd });
  },
  createUnit: (s: string, b: { title: string; startDate: string | null; dueDate: string | null }) => req<{ id: number }>(`/api/subjects/${s}/units`, json(b)),
  renameUnit: (id: number, title: string) => req<{ title: string }>(`/api/units/${id}/title`, { ...json({ title }), method: "PUT" }),
  match: (s: string, draft: Draft, targetId: number) =>
    req<{ hint: null | { type: "other" | "duplicate"; unitId?: number; title?: string; overlap: number } }>(`/api/subjects/${s}/match`, json({ draft, targetId })),
  unit: (id: number) => req<UnitDetail>(`/api/units/${id}`),
  setSchedule: (id: number, s: { startDate: string | null; dueDate: string | null }) =>
    req<{ startDate: string | null; dueDate: string | null }>(`/api/units/${id}/schedule`, { ...json(s), method: "PUT" }),
  appendUnit: (id: number, draft: Draft) =>
    req<{ id: number; added: { vocab: number; grammar: number; texts: number; exercises: number }; skipped: number }>(`/api/units/${id}/append`, json(draft)),
  deleteUnit: (id: number) => req<{ ok: true }>(`/api/units/${id}`, { method: "DELETE" }),
  cards: (s: string, q: { unit?: number; scope?: "due" | "weak" }) => {
    const p = new URLSearchParams();
    if (q.unit) p.set("unit", String(q.unit));
    if (q.scope) p.set("scope", q.scope);
    return req<Card[]>(`/api/subjects/${s}/cards?${p}`);
  },
  grammar: (s: string, q: { unit?: number; topic?: string }) => {
    const p = new URLSearchParams();
    if (q.unit) p.set("unit", String(q.unit));
    if (q.topic) p.set("topic", q.topic);
    return req<GrammarItem[]>(`/api/subjects/${s}/grammar?${p}`);
  },
  grammarReview: (id: number, correct: boolean) => req<{ xp: number }>(`/api/grammar/${id}/review`, json({ correct })),
  grammarGenerate: (unitId: number) => req<{ ok: true }>(`/api/units/${unitId}/grammar/generate`, { method: "POST" }),
  resetXp: (userId?: number) => req<{ ok: true }>(`/api/settings/reset-xp`, json({ userId })),
  stats: () => req<Stats>(`/api/stats`),
  parentStatus: () => req<{ hasPin: boolean; unlocked: boolean; minutes: number }>(`/api/parent/status`),
  parentLock: async () => {
    await req(`/api/parent/lock`, { method: "POST" }).catch(() => {});
    parentStore.clear();
    parentChanged();
  },
  setPin: async (pin: string) => {
    const r = await req<{ token: string }>(`/api/parent/pin`, { ...json({ pin }), method: "PUT" });
    parentStore.set(r.token);
    parentChanged();
  },
  removePin: async () => {
    await req<{ ok: true }>(`/api/parent/pin`, { method: "DELETE" });
    parentStore.clear();
    parentChanged();
  },
  goal: () => req<{ goal: number; weekXp: number; weekStart: string }>(`/api/goal`),
  setGoal: (userId: number, goal: number) => req<{ ok: true }>(`/api/parent/goal`, { ...json({ userId, goal }), method: "PUT" }),
  parentOverview: () =>
    req<{ weekStart: string; users: { id: number; name: string; color: string; goal: number; days: number; weeks: { week: string; xp: number }[]; subjects: { id: string; xp: number }[]; game: ParentGame }[] }>(`/api/parent/overview`),
  users: () => req<User[]>(`/api/users`),
  addUser: (name: string) => req<User>(`/api/users`, json({ name })),
  renameUser: (id: number, name: string) => req<{ ok: true }>(`/api/users/${id}`, { ...json({ name }), method: "PUT" }),
  setParentFlag: (id: number, isParent: boolean) => req<{ ok: true }>(`/api/users/${id}`, { ...json({ isParent }), method: "PUT" }),
  updateUser: (id: number, patch: UserPatch) => req<{ ok: true }>(`/api/users/${id}`, { ...json(patch), method: "PUT" }),
  setProfilePin: async (id: number, b: { old?: string; pin: string | null }) => {
    const r = await req<{ key: string }>(`/api/users/${id}/pin`, { ...json(b), method: "PUT" });
    if (id === userStore.get()) profileStore.set(id, r.key);
    return r;
  },
  resetProfilePin: (id: number) => req<{ ok: true }>(`/api/users/${id}/pin`, { method: "DELETE" }),
  deleteUser: (id: number) => req<{ ok: true }>(`/api/users/${id}`, { method: "DELETE" }),
  settings: () => req<Settings>(`/api/settings`),
  saveSettings: (b: { voice?: string; slow?: boolean; weekendPause?: boolean; subjects?: string[]; books?: Record<string, string> }) => req<{ voice: string; slow: boolean; enabled: string[] }>(`/api/settings`, { ...json(b), method: "PUT" }),
  pair: (s: string) => req<{ token: string; expires: number; base: string | null }>(`/api/subjects/${s}/pair`, { method: "POST" }),
  pairInfo: (t: string) => req<{ subject: string; expires: number; count: number }>(`/api/pair/${t}`),
  pairPhotos: (t: string) => req<{ id: number }[]>(`/api/pair/${t}/photos`),
  pairPhoto: async (t: string, id: number) => (await fetch(`/api/pair/${t}/photos/${id}`)).blob(),
  pairUpload: (t: string, blob: Blob) => {
    const fd = new FormData();
    fd.append("images", blob, "photo.jpg");
    return req<{ count: number }>(`/api/pair/${t}/photos`, { method: "POST", body: fd });
  },
  pairClose: (t: string) => req<{ ok: true }>(`/api/pair/${t}`, { method: "DELETE" }).catch(() => {}),
  review: (id: number, correct: boolean, mode: string) => req<{ xp: number }>(`/api/cards/${id}/review`, json({ correct, mode })),
  game: () => req<GameState>(`/api/game`),
  gameSeen: () => req<{ ok: true }>(`/api/game/seen`, { method: "POST" }),
  gameStart: (level: number) => req<{ attempt: number; attemptsLeft: number; rounds: number }>(`/api/game/start`, json({ level })),
  gameResult: async (b: { level: number; score: number; goalMet: boolean }) => {
    const r = await req<GameResult>(`/api/game/result`, json(b));
    window.dispatchEvent(new CustomEvent("adjuvo:fruit", { detail: r.xp })); // Frucht-Pille oben rechts aktualisieren
    return r;
  },
  bonusCard: () => req<BonusCard>(`/api/game/bonus-card`),
  setFructus: (b: { userId: number; enabled?: boolean; gift?: number }) => req<ParentGame>(`/api/parent/fructus`, { ...json(b), method: "PUT" }),
  session: (s: string, b: { mode: string; unitId?: number | null; total: number; correct: number; xp: number }) =>
    req<{ bonus: number }>(`/api/subjects/${s}/sessions`, json(b)),
};

/** Foto verkleinern (max. 1600 px) und als JPEG komprimieren – spart Upload und Tokens. */
export async function shrinkImage(file: Blob, max = 1600, quality = 0.82): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Bild konnte nicht verarbeitet werden"))), "image/jpeg", quality),
  );
}
