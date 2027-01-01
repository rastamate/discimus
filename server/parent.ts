import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { db, dayStr, getSetting, setSetting } from "./db";
import { parentGameInfo } from "./game";

/**
 * Eltern-Freigabe: geschützte Bereiche brauchen einen gültigen Entsperr-Token (Header „x-parent“). Es gibt keine gemeinsame
 * Eltern-PIN mehr: Jede persönliche PIN eines Elternprofils (Setting `pin_u<id>`) entsperrt. Hat kein Elternteil eine PIN, ist alles offen.
 */
const UNLOCK_MIN = 15;
const MAX_FAILS = 5;
const LOCK_SECONDS = 60;
const BONUS = "_bonus";
const GAME = "_game"; // Frucht-XP zählen nicht zum Wochenziel

const tokens = new Map<string, number>(); // Token → Ablauf (verlängert sich bei Benutzung)
let fails = 0;
let lockedUntil = 0;

/** Hashes der persönlichen PINs aller Elternprofile. */
const parentPins = () =>
  (db.prepare(`SELECT s.value FROM settings s JOIN users u ON s.key = 'pin_u' || u.id WHERE u.is_parent = 1`).all() as { value: string }[]).map((r) => r.value);
/** Gibt es mindestens eine Eltern-PIN? Sonst ist alles offen. */
export const hasPin = () => parentPins().length > 0;

export function hashPin(pin: string, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
}
/** Passt die PIN zu irgendeinem Elternprofil? */
export const checkParentPin = (pin: string) => parentPins().some((h) => checkPin(pin, h));

/** Prüft eine PIN gegen einen gespeicherten Hash. */
export function checkPin(pin: string, stored: string | undefined): boolean {
  const [salt, hash] = (stored ?? "").split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(pin, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function valid(token: unknown): boolean {
  if (!hasPin()) return true;
  if (typeof token !== "string") return false;
  const exp = tokens.get(token);
  if (!exp || exp < Date.now()) {
    tokens.delete(token);
    return false;
  }
  tokens.set(token, Date.now() + UNLOCK_MIN * 60_000);
  return true;
}

/** Routen, die nur Eltern dürfen (Methode + Pfad). */
const PROTECTED: [string, RegExp][] = [
  // Einheiten anlegen, Seiten hinzufügen und umbenennen dürfen auch Kinder; Löschen und nachträgliche Fristen nur Eltern
  ["PUT", /^\/api\/units\/\d+\/schedule$/],
  ["DELETE", /^\/api\/units\/\d+$/],
  ["POST", /^\/api\/users$/],
  ["PUT", /^\/api\/users\/\d+$/],
  ["DELETE", /^\/api\/users\/\d+$/],
  ["POST", /^\/api\/settings\/reset-xp$/],
  ["GET", /^\/api\/parent\/overview$/],
  ["PUT", /^\/api\/parent\/goal$/],
  ["PUT", /^\/api\/parent\/fructus$/],
  ["DELETE", /^\/api\/users\/\d+\/pin$/], // Profil-PIN zurücksetzen (Eltern)
];

/** Montag der Woche (ISO-Datum) zu einem Datum. */
export function weekStart(d = new Date()): string {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  c.setDate(c.getDate() - ((c.getDay() + 6) % 7));
  return dayStr(c);
}

/** XP je Woche (Montag-Start) der letzten `weeks` Wochen, neueste zuletzt. Bonus-XP zählen nicht. */
export function weeklyXp(userId: number, weeks: number): { week: string; xp: number }[] {
  const out = new Map<string, number>();
  const d = new Date();
  d.setDate(d.getDate() - 7 * (weeks - 1));
  const first = weekStart(d);
  for (let i = 0; i < weeks; i++) {
    const w = new Date(first + "T00:00:00");
    w.setDate(w.getDate() + 7 * i);
    out.set(dayStr(w), 0);
  }
  const rows = db.prepare(`SELECT day, SUM(xp) AS xp FROM activity WHERE user_id = ? AND subject NOT IN (?, ?) AND day >= ? GROUP BY day`).all(userId, BONUS, GAME, first) as { day: string; xp: number }[];
  for (const r of rows) {
    const w = weekStart(new Date(r.day + "T00:00:00"));
    if (out.has(w)) out.set(w, out.get(w)! + r.xp);
  }
  return [...out].map(([week, xp]) => ({ week, xp }));
}

export const goalOf = (userId: number) => Number(getSetting(`goal_${userId}`)) || 0;

export function goalFor(userId: number) {
  const weeks = weeklyXp(userId, 1);
  return { goal: goalOf(userId), weekXp: weeks[0]?.xp ?? 0, weekStart: weekStart() };
}

export function registerParent(app: FastifyInstance, userExists: (id: number) => boolean, selfEdit: (req: FastifyRequest) => boolean = () => false) {
  // Umstellung (01.01.2027): gemeinsame Eltern-PIN wird zur eigenen PIN aller Elternprofile ohne PIN
  const legacy = getSetting("parent_pin");
  if (legacy) {
    for (const { id } of db.prepare(`SELECT id FROM users WHERE is_parent = 1`).all() as { id: number }[])
      if (!getSetting(`pin_u${id}`)) setSetting(`pin_u${id}`, legacy);
    db.prepare(`DELETE FROM settings WHERE key = 'parent_pin'`).run();
  }

  // preHandler statt onRequest: die Ausnahme fürs eigene Profil braucht den Body
  app.addHook("preHandler", async (req, reply) => {
    const path = req.url.split("?")[0];
    if (!PROTECTED.some(([m, re]) => m === req.method && re.test(path))) return;
    if (selfEdit(req)) return;
    if (!valid(req.headers["x-parent"])) return reply.code(403).send({ error: "Dafür braucht es die PIN eines Elternteils.", code: "parent" });
  });

  // Einstellungen: Stimme und Tempo sind frei (pro Profil); Fächer, Lehrmittel und Lernpause gelten für alle und brauchen die PIN
  const OPEN_SETTINGS = new Set(["voice", "slow"]);
  app.addHook("preHandler", async (req, reply) => {
    if (req.method !== "PUT" || req.url.split("?")[0] !== "/api/settings") return;
    const open = Object.keys((req.body ?? {}) as object).every((k) => OPEN_SETTINGS.has(k));
    if (!open && !valid(req.headers["x-parent"])) return reply.code(403).send({ error: "Dafür braucht es die PIN eines Elternteils.", code: "parent" });
  });

  app.get("/api/parent/status", async (req) => ({ hasPin: hasPin(), unlocked: valid(req.headers["x-parent"]), minutes: UNLOCK_MIN }));

  app.post("/api/parent/unlock", async (req, reply) => {
    if (!hasPin()) return { token: "" };
    const wait = Math.ceil((lockedUntil - Date.now()) / 1000);
    if (wait > 0) return reply.code(429).send({ error: `Zu viele Versuche. Bitte in ${wait} Sekunden nochmal probieren.` });
    const pin = String((req.body as { pin?: string })?.pin ?? "");
    if (!checkParentPin(pin)) {
      if (++fails >= MAX_FAILS) {
        fails = 0;
        lockedUntil = Date.now() + LOCK_SECONDS * 1000;
        return reply.code(429).send({ error: `Zu viele Versuche. Bitte ${LOCK_SECONDS} Sekunden warten.` });
      }
      return reply.code(401).send({ error: "Falsche PIN." });
    }
    fails = 0;
    const token = randomBytes(24).toString("base64url");
    tokens.set(token, Date.now() + UNLOCK_MIN * 60_000);
    return { token };
  });

  app.post("/api/parent/lock", async (req) => {
    const t = req.headers["x-parent"];
    if (typeof t === "string") tokens.delete(t);
    return { ok: true };
  });

  app.get("/api/goal", async (req) => {
    const id = Number(req.headers["x-user"]);
    return goalFor(Number.isInteger(id) && userExists(id) ? id : (db.prepare(`SELECT id FROM users ORDER BY id LIMIT 1`).get() as { id: number }).id);
  });

  app.put("/api/parent/goal", async (req, reply) => {
    const b = req.body as { userId?: number; goal?: number };
    const id = Number(b?.userId);
    const goal = Math.round(Number(b?.goal));
    const isParent = !!(db.prepare(`SELECT is_parent FROM users WHERE id = ?`).get(id) as { is_parent: number } | undefined)?.is_parent;
    if (isParent) return reply.code(400).send({ error: "Für Elternprofile gibt es kein Wochenziel." });
    if (!userExists(id) || !Number.isFinite(goal) || goal < 0 || goal > 20000) return reply.code(400).send({ error: "Ungültiges Ziel (0 bis 20000 XP)." });
    setSetting(`goal_${id}`, String(goal));
    return { ok: true };
  });

  app.get("/api/parent/overview", async () => {
    const users = db.prepare(`SELECT id, name, color FROM users WHERE is_parent = 0 ORDER BY id`).all() as { id: number; name: string; color: string }[];
    const ws = weekStart();
    return {
      weekStart: ws,
      users: users.map((u) => {
        const weeks = weeklyXp(u.id, 8);
        const subjects = db
          .prepare(`SELECT subject AS id, SUM(xp) AS xp FROM activity WHERE user_id = ? AND subject NOT IN (?, ?) AND day >= ? GROUP BY subject ORDER BY xp DESC`)
          .all(u.id, BONUS, GAME, ws) as { id: string; xp: number }[];
        const days = (db.prepare(`SELECT COUNT(DISTINCT day) AS n FROM activity WHERE user_id = ? AND subject NOT IN (?, ?) AND day >= ? AND xp > 0`).get(u.id, BONUS, GAME, ws) as { n: number }).n;
        return { ...u, goal: goalOf(u.id), weeks, subjects, days, game: parentGameInfo(u.id) };
      }),
    };
  });
}
