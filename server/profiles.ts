import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { db, dayStr, getSetting, setSetting, userExists, defaultUserId } from "./db";
import { checkPin, checkParentPin, hashPin, hasPin, valid as parentValid } from "./parent";

/*
 * Profil-PIN: jedes Profil kann eine eigene PIN haben, Elternprofile müssen eine haben. Jede Eltern-PIN öffnet jedes Profil
 * und entsperrt die Eltern-Bereiche; Kind-PINs öffnen nur das eigene Profil.
 * Nach richtiger PIN bekommt das Gerät einen Profil-Schlüssel (Header „x-profile“), gespeichert als sha256 in der DB,
 * damit er Neustarts übersteht. Gültig, bis das Gerät das Profil wechselt (Client verwirft ihn) oder die PIN ändert.
 * Eine gültige Eltern-Freigabe („x-parent“) öffnet ebenfalls jedes Profil.
 */
const MAX_FAILS = 5;
const LOCK_SECONDS = 60;
const fails = new Map<number, { n: number; until: number }>();

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const pinKey = (id: number) => `pin_u${id}`;
/** Setzt die PIN eines Profils und macht bestehende Schlüssel anderer Geräte ungültig. */
export function setOwnPin(id: number, pin: string) {
  setSetting(pinKey(id), hashPin(pin));
  dropKeys(id);
}
export const hasOwnPin = (id: number) => !!getSetting(pinKey(id));
const isParentUser = (id: number) => !!(db.prepare(`SELECT is_parent FROM users WHERE id = ?`).get(id) as { is_parent: number } | undefined)?.is_parent;
/** Braucht dieses Profil eine PIN zum Betreten? */
export const profileLocked = (id: number) => hasOwnPin(id) || (isParentUser(id) && hasPin());

function issueKey(id: number): string {
  const t = randomBytes(24).toString("base64url");
  db.prepare(`INSERT INTO profile_tokens (token, user_id, created) VALUES (?, ?, ?)`).run(sha(t), id, dayStr(new Date()));
  return t;
}
const keyValid = (t: unknown, id: number) =>
  typeof t === "string" && !!db.prepare(`SELECT 1 FROM profile_tokens WHERE token = ? AND user_id = ?`).get(sha(t), id);
const dropKeys = (id: number) => db.prepare(`DELETE FROM profile_tokens WHERE user_id = ?`).run(id);

/** Darf diese Anfrage im Namen des Profils handeln? */
export const mayAct = (req: FastifyRequest, id: number) => !profileLocked(id) || keyValid(req.headers["x-profile"], id) || (hasPin() && parentValid(req.headers["x-parent"]));

/** Kinder dürfen am eigenen Profil nur diese Felder ändern. */
const SELF_CHILD = new Set(["color", "voices", "slow"]);
/**
 * Eigenes Profil bearbeiten ohne Eltern-Freigabe: Elternprofile (mit der eigenen PIN geöffnet) dürfen alles am eigenen Profil,
 * Kinder nur Farbe, Stimmen und Tempo. Wird vom Eltern-Hook vor der Sperre gefragt (Body ist dann schon gelesen).
 */
export function selfEdit(req: FastifyRequest): boolean {
  const uid = Number(req.headers["x-user"]);
  if (!Number.isInteger(uid) || !userExists(uid) || !mayAct(req, uid)) return false;
  const path = req.url.split("?")[0];
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = path.match(/^\/api\/users\/(\d+)$/);
  if (req.method === "PUT" && m && Number(m[1]) === uid) return isParentUser(uid) || Object.keys(body).every((k) => SELF_CHILD.has(k));
  if (req.method === "PUT" && path === "/api/parent/fructus" && Number(body.userId) === uid) return isParentUser(uid);
  return false;
}

/** PIN eines Profils prüfen: eigene PIN oder die PIN irgendeines Elternteils (Generalschlüssel). */
const pinOpens = (id: number, pin: string) => (hasOwnPin(id) && checkPin(pin, getSetting(pinKey(id)))) || checkParentPin(pin);

// Ohne Profilprüfung: Liste/Entsperren, Eltern-PIN, Audio (vom <audio>-Element ohne Header), Handy-Kopplung (eigener Schlüssel)
const OPEN: [string, RegExp][] = [
  ["GET", /^\/health$/],
  ["GET", /^\/api\/users$/],
  ["POST", /^\/api\/users$/], // braucht ohnehin die Eltern-PIN
  ["POST", /^\/api\/users\/\d+\/unlock$/],
  ["GET", /^\/api\/parent\/status$/],
  ["POST", /^\/api\/parent\/(unlock|lock)$/],
  ["GET", /^\/api\/tts$/],
  ["*", /^\/api\/pair\/[^/]+(\/.*)?$/],
];

export function registerProfiles(app: FastifyInstance) {
  app.addHook("onRequest", async (req, reply) => {
    const path = req.url.split("?")[0];
    if (!path.startsWith("/api/")) return;
    if (OPEN.some(([m, re]) => (m === "*" || m === req.method) && re.test(path))) return;
    const raw = Number(req.headers["x-user"]);
    const id = Number.isInteger(raw) && raw > 0 && userExists(raw) ? raw : defaultUserId(); // gleiche Regel wie userOf
    if (!id || mayAct(req, id)) return;
    return reply.code(401).send({ error: "Dieses Profil ist mit einer PIN geschützt.", code: "profile", userId: id });
  });

  app.post("/api/users/:id/unlock", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!userExists(id)) return reply.code(404).send({ error: "Profil nicht gefunden." });
    if (!profileLocked(id)) return { key: "" };
    const f = fails.get(id);
    const wait = f ? Math.ceil((f.until - Date.now()) / 1000) : 0;
    if (wait > 0) return reply.code(429).send({ error: `Zu viele Versuche. Bitte in ${wait} Sekunden nochmal probieren.` });
    const pin = String((req.body as { pin?: string } | null)?.pin ?? "");
    if (!pinOpens(id, pin)) {
      const n = (f?.n ?? 0) + 1;
      fails.set(id, n >= MAX_FAILS ? { n: 0, until: Date.now() + LOCK_SECONDS * 1000 } : { n, until: 0 });
      return reply.code(n >= MAX_FAILS ? 429 : 401).send({ error: n >= MAX_FAILS ? `Zu viele Versuche. Bitte ${LOCK_SECONDS} Sekunden warten.` : "Falsche PIN." });
    }
    fails.delete(id);
    return { key: issueKey(id) };
  });

  /** Eigene PIN setzen, ändern (pin) oder entfernen (pin: null). Braucht die bisherige PIN, ausser die Eltern sind entsperrt. */
  app.put("/api/users/:id/pin", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!userExists(id)) return reply.code(404).send({ error: "Profil nicht gefunden." });
    const b = (req.body ?? {}) as { old?: string; pin?: string | null };
    const parent = hasPin() && parentValid(req.headers["x-parent"]);
    if (!parent && !mayAct(req, id)) return reply.code(401).send({ error: "Dieses Profil ist mit einer PIN geschützt.", code: "profile", userId: id });
    if (hasOwnPin(id) && !parent && !checkPin(String(b.old ?? ""), getSetting(pinKey(id)))) return reply.code(401).send({ error: "Die bisherige PIN stimmt nicht." });
    if (b.pin === null) {
      if (isParentUser(id)) return reply.code(400).send({ error: "Elternprofile brauchen eine PIN. Zum Entfernen zuerst die Rolle auf «Kind» stellen." });
      db.prepare(`DELETE FROM settings WHERE key = ?`).run(pinKey(id));
    }
    else {
      const pin = String(b.pin ?? "");
      if (!/^\d{4,8}$/.test(pin)) return reply.code(400).send({ error: "Die PIN besteht aus 4 bis 8 Ziffern." });
      setSetting(pinKey(id), hashPin(pin));
    }
    dropKeys(id); // andere Geräte müssen die neue PIN eingeben
    return { key: profileLocked(id) ? issueKey(id) : "" };
  });

  /** Eltern: vergessene Profil-PIN zurücksetzen (Route ist in PROTECTED). */
  app.delete("/api/users/:id/pin", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!userExists(id)) return reply.code(404).send({ error: "Profil nicht gefunden." });
    if (isParentUser(id)) return reply.code(400).send({ error: "Elternprofile brauchen eine PIN: bitte eine neue vergeben statt zurücksetzen." });
    db.prepare(`DELETE FROM settings WHERE key = ?`).run(pinKey(id));
    dropKeys(id);
    return { ok: true };
  });
}
