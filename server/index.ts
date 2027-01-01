import Fastify from "fastify";
import multipart from "@fastify/multipart";
import fstatic from "@fastify/static";
import path from "node:path";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { earn, statsFor, streakNow, resetProgress } from "./progress";
import { db, streak, dayStr, addDays, setSetting, getSetting, defaultUserId, userExists } from "./db";
import { analyzeImages, normalizeDraft } from "./analyze";
import { MAX_PAGES } from "../shared/limits";
import { queueGrammar, resumeGrammar } from "./grammar";
import { synthesize, prewarmAll, restartPrewarm, purgeOrphans, ttsPending, setVoice, setSlow, userVoices, LANGS, langOf as langOfVoice, VOICES, SAMPLES, isVoice, voiceAvailable, currentVoice, currentSlow } from "./tts";
import { weekendPause } from "./progress";
import { registerParent, goalOf } from "./parent";
import { registerProfiles, hasOwnPin, profileLocked, setOwnPin, selfEdit } from "./profiles";
import { registerGame, gameEnabled, parentGameInfo, stageXp, setStageXp, STAGE_MIN, STAGE_MAX } from "./game";
import { SUBJECT_LIST, DEFAULT_ENABLED, subjectOrDefault as subjectConfigFor } from "../shared/subjects";
import type { Card, Draft, GrammarItem, Overview, UnitDetail } from "../shared/types";

const PORT = Number(process.env.PORT ?? 3000);
const DAILY_LIMIT = Number(process.env.DAILY_ANALYSIS_LIMIT ?? 40);
const SUBJECTS = new Set(SUBJECT_LIST.map((s) => s.id));

/** In den Einstellungen gewählte Fächer (Seitenleiste). Fächer mit Einheiten bleiben erreichbar, auch wenn sie abgewählt sind. */
function enabledSubjects(): string[] {
  try {
    const v = JSON.parse(getSetting("subjects") ?? "null");
    if (Array.isArray(v)) return v.filter((x) => SUBJECTS.has(x));
  } catch {
    /* Standard */
  }
  return DEFAULT_ENABLED;
}
const bookSettings = () => Object.fromEntries(SUBJECT_LIST.map((s) => [s.id, getSetting(`book_${s.id}`) ?? s.defaultBook]));
const INTERVALS = [0, 1, 2, 4, 8, 16];
const FLASH_MAX_BOX = 2; // Karteikarten (Selbsteinschätzung) heben höchstens bis hier; darüber braucht es eine echte Abfrage
const MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const app = Fastify({ logger: true, bodyLimit: 5 * 1024 * 1024 });

await app.register(multipart, { limits: { fileSize: 12 * 1024 * 1024, files: MAX_PAGES } });

const analysesToday = () =>
  (db.prepare(`SELECT COUNT(*) AS n FROM analyses WHERE day = ?`).get(dayStr()) as { n: number }).n;

function subjectOf(params: unknown): string {
  const s = (params as { subject?: string }).subject ?? "";
  if (!SUBJECTS.has(s)) throw Object.assign(new Error("Unbekanntes Fach"), { statusCode: 404 });
  return s;
}

/** Profil aus Header „x-user“ (ohne Login); ungültig oder fehlend → erstes Profil. */
function userOf(req: { headers: Record<string, unknown> }): number {
  const id = Number(req.headers["x-user"]);
  return Number.isInteger(id) && id > 0 && userExists(id) ? id : defaultUserId();
}

// Für Fortschritt je Profil: fehlende Zeile = Karte neu und heute fällig
const CARD_COLS = `c.id, c.unit_id, c.en, c.de, c.example, COALESCE(p.box, 0) AS box, COALESCE(p.correct, 0) AS correct, COALESCE(p.wrong, 0) AS wrong`;
const PROGRESS_JOIN = `LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?`;

function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
}
const validDate = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * Tagesplan je Profil:
 * - Bereits geübte Karten kommen dran, wenn sie laut Wiederholungsplan fällig sind.
 * - Noch nie geübte Karten werden nur bei Einheiten mit Frist eingeplant, gleichmässig bis zur Frist
 *   (neu / verbleibende Tage inkl. Fristtag, aufgerundet). Einheiten ohne Frist drängen nichts auf.
 */
function todayPlan(uid: number, subject: string) {
  const today = dayStr();
  const rows = db
    .prepare(`SELECT c.id, c.unit_id AS unitId, p.card_id AS seen, p.due FROM cards c ${PROGRESS_JOIN} WHERE c.subject = ? ORDER BY c.id`)
    .all(uid, subject) as { id: number; unitId: number; seen: number | null; due: string | null }[];
  const units = db.prepare(`SELECT id, start_date AS startDate, due_date AS dueDate FROM units WHERE subject = ?`).all(subject) as { id: number; startDate: string | null; dueDate: string | null }[];
  units.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.id - b.id);
  const ids: number[] = [];
  const perUnit = new Map<number, { today: number; unseen: number }>();
  for (const u of units) {
    const mine = rows.filter((r) => r.unitId === u.id);
    const seenDue = mine.filter((r) => r.seen !== null && (r.due ?? today) <= today).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
    const unseen = mine.filter((r) => r.seen === null);
    if (u.startDate && u.startDate > today) {
      perUnit.set(u.id, { today: 0, unseen: unseen.length }); // geplant: noch nicht dran
      continue;
    }
    const quota = u.dueDate ? Math.ceil(unseen.length / Math.max(1, diffDays(u.dueDate, today) + 1)) : 0;
    const todays = [...seenDue, ...unseen.slice(0, quota)];
    ids.push(...todays.map((r) => r.id));
    perUnit.set(u.id, { today: todays.length, unseen: unseen.length });
  }
  return { total: ids.length, ids, perUnit };
}

app.get("/health", async () => ({ ok: true }));

registerParent(app, userExists, selfEdit); // Eltern-PIN, Wochenziel; eigenes Profil ohne Freigabe (selfEdit)
registerProfiles(app); // Profil-PIN
registerGame(app, userOf); // Fructus (Belohnungsspiel)

const COLORS = ["#ef5a33", "#14a394", "#8b6cf0", "#4f9dff", "#e0a100", "#d9488f"];

app.get("/api/stats", async (req) => statsFor(userOf(req)));

/** Profile mit allen profilbezogenen Einstellungen (Stimmen, Tempo, Fructus, Wochenziel). */
app.get("/api/users", async () =>
  (db.prepare(`SELECT id, name, color, is_parent FROM users ORDER BY id`).all() as { id: number; name: string; color: string; is_parent: number }[]).map(({ is_parent, ...u }) => ({
    ...u,
    isParent: !!is_parent,
    gameEnabled: gameEnabled(u.id),
    hasPin: hasOwnPin(u.id),
    locked: profileLocked(u.id),
    game: parentGameInfo(u.id),
    goal: goalOf(u.id),
    ...userVoices(u.id),
  })),
);

app.post("/api/users", async (req, reply) => {
  const name = String((req.body as { name?: string })?.name ?? "").trim().slice(0, 30);
  if (!name) return reply.code(400).send({ error: "Bitte einen Namen eingeben." });
  const n = (db.prepare(`SELECT COUNT(*) AS n FROM users`).get() as { n: number }).n;
  if (n >= 12) return reply.code(400).send({ error: "Maximal 12 Profile." });
  const r = db.prepare(`INSERT INTO users (name, color) VALUES (?, ?)`).run(name, COLORS[n % COLORS.length]);
  return { id: Number(r.lastInsertRowid), name, color: COLORS[n % COLORS.length] };
});

app.put("/api/users/:id", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  if (!userExists(id)) return reply.code(404).send({ error: "Profil nicht gefunden." });
  const b = (req.body ?? {}) as { name?: string; isParent?: boolean; color?: string; gameEnabled?: boolean; goal?: number; voices?: Record<string, string>; slow?: boolean; pin?: string };
  // erst alles prüfen, dann schreiben (kein halb gespeichertes Profil)
  const name = b.name !== undefined ? String(b.name).trim().slice(0, 30) : undefined;
  if (name !== undefined && !name) return reply.code(400).send({ error: "Bitte einen Namen eingeben." });
  if (b.color !== undefined && !/^#[0-9a-f]{6}$/i.test(String(b.color))) return reply.code(400).send({ error: "Ungültige Farbe." });
  const goal = b.goal !== undefined ? Math.round(Number(b.goal)) : undefined;
  if (goal !== undefined && (!Number.isFinite(goal) || goal < 0 || goal > 30000)) return reply.code(400).send({ error: "Ungültiges Ziel (0 bis 30000 XP)." });
  if (b.pin !== undefined && !/^\d{4,8}$/.test(String(b.pin))) return reply.code(400).send({ error: "Die PIN besteht aus 4 bis 8 Ziffern." });
  const willBeParent = b.isParent ?? !!(db.prepare(`SELECT is_parent FROM users WHERE id = ?`).get(id) as { is_parent: number }).is_parent;
  if (willBeParent && b.pin === undefined && !hasOwnPin(id)) return reply.code(400).send({ error: "Elternprofile brauchen eine PIN.", code: "needPin" });
  const voiceChanges: string[] = [];
  if (b.voices && typeof b.voices === "object") {
    for (const [lang, raw] of Object.entries(b.voices)) {
      const v = String(raw);
      if (!LANGS.includes(lang as (typeof LANGS)[number])) return reply.code(400).send({ error: "Unbekannte Sprache" });
      if (v === currentVoice(lang as (typeof LANGS)[number], id)) continue; // unverändert
      if (!isVoice(v) || !voiceAvailable(v) || langOfVoice(v) !== lang) return reply.code(400).send({ error: "Unbekannte Stimme" });
      voiceChanges.push(v);
    }
  }
  if (name !== undefined) db.prepare(`UPDATE users SET name = ? WHERE id = ?`).run(name, id);
  if (b.color !== undefined) db.prepare(`UPDATE users SET color = ? WHERE id = ?`).run(b.color, id);
  if (b.pin !== undefined) setOwnPin(id, String(b.pin));
  if (b.isParent !== undefined) db.prepare(`UPDATE users SET is_parent = ? WHERE id = ?`).run(b.isParent ? 1 : 0, id);
  if (b.gameEnabled !== undefined) setSetting(`game_off_${id}`, b.gameEnabled ? "0" : "1");
  if (goal !== undefined) setSetting(`goal_${id}`, String(goal));
  for (const v of voiceChanges) setVoice(v, id);
  let tts = voiceChanges.length > 0;
  if (b.slow !== undefined && b.slow !== currentSlow(id)) (setSlow(!!b.slow, id), (tts = true));
  if (tts) restartPrewarm(); // neue Stimme/neues Tempo für dieses Profil vorbereiten
  return { ok: true };
});

app.delete("/api/users/:id", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const n = (db.prepare(`SELECT COUNT(*) AS n FROM users`).get() as { n: number }).n;
  if (n <= 1) return reply.code(400).send({ error: "Das letzte Profil kann nicht gelöscht werden." });
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(id);
  db.prepare(`DELETE FROM users WHERE id = ?`).run(id); // Fortschritt/XP per ON DELETE CASCADE
  return { ok: true };
});

app.get("/api/subjects/:subject/overview", async (req) => {
  const subject = subjectOf(req.params);
  const uid = userOf(req);
  const today = dayStr();
  const xp = (db.prepare(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject = ?`).get(uid, subject) as { n: number }).n;
  const xpToday = (db.prepare(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject = ? AND day = ?`).get(uid, subject, today) as { n: number }).n;
  const plan = todayPlan(uid, subject);
  const due = plan.total;
  const unitRows = db
    .prepare(
      `SELECT u.id, u.title, u.created_at, u.start_date AS startDate, u.due_date AS dueDate,
              COUNT(c.id) AS cards,
              COALESCE(SUM(CASE WHEN p.box >= 4 THEN 1 ELSE 0 END),0) AS mastered
       FROM units u LEFT JOIN cards c ON c.unit_id = u.id
       LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
       WHERE u.subject = ? GROUP BY u.id ORDER BY u.id DESC`,
    )
    .all(uid, subject) as Omit<Overview["units"][number], "today" | "unseen">[];
  const units: Overview["units"] = unitRows
    .map((u) => ({ ...u, today: plan.perUnit.get(u.id)?.today ?? 0, unseen: plan.perUnit.get(u.id)?.unseen ?? 0 }))
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.id - a.id);
  const weak = db
    .prepare(`SELECT ${CARD_COLS} FROM cards c ${PROGRESS_JOIN} WHERE c.subject = ? AND COALESCE(p.wrong, 0) > COALESCE(p.correct, 0) ORDER BY (p.wrong - p.correct) DESC LIMIT 8`)
    .all(uid, subject) as Card[];
  const recent = db
    .prepare(
      `SELECT s.id, s.mode, s.total, s.correct, s.xp, s.ts, u.title
       FROM sessions s LEFT JOIN units u ON u.id = s.unit_id
       WHERE s.subject = ? AND s.user_id = ? ORDER BY s.id DESC LIMIT 5`,
    )
    .all(subject, uid) as Overview["recent"];
  const out: Overview = {
    xp,
    xpToday,
    streak: streakNow(uid).current,
    due,
    units,
    weak,
    recent,
    analysesLeft: Math.max(0, DAILY_LIMIT - analysesToday()),
    book: getSetting(`book_${subject}`) ?? subjectConfigFor(subject).defaultBook,
    grammarItems: (db.prepare(`SELECT COUNT(*) AS n FROM grammar_items g JOIN units u ON u.id = g.unit_id WHERE u.subject = ?`).get(subject) as { n: number }).n,
  };
  return out;
});

app.post("/api/subjects/:subject/analyze", async (req, reply) => {
  const subject = subjectOf(req.params);
  if (analysesToday() >= DAILY_LIMIT) return reply.code(429).send({ error: "Tageslimit für Analysen erreicht." });

  const images: { mime: string; data: Buffer }[] = [];
  for await (const part of req.files()) {
    if (!MIMES.has(part.mimetype)) return reply.code(415).send({ error: `Dateityp nicht unterstützt: ${part.mimetype}` });
    images.push({ mime: part.mimetype, data: await part.toBuffer() });
  }
  if (!images.length) return reply.code(400).send({ error: "Keine Bilder erhalten." });
  if (images.length > MAX_PAGES) return reply.code(413).send({ error: `Höchstens ${MAX_PAGES} Seiten pro Durchgang.` });

  db.prepare(`INSERT INTO analyses (day) VALUES (?)`).run(dayStr());
  try {
    const draft = await analyzeImages(images, subject);
    return draft;
  } catch (e) {
    req.log.error(e);
    return reply.code(502).send({ error: `Analyse fehlgeschlagen: ${(e as Error).message}` });
  }
});

/** Neue (leere) Einheit anlegen: Titel Pflicht, Start/Frist optional. Inhalte kommen über „Seiten hinzufügen“. */
app.post("/api/subjects/:subject/units", async (req, reply) => {
  const subject = subjectOf(req.params);
  const b = (req.body ?? {}) as { title?: unknown; startDate?: unknown; dueDate?: unknown };
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 120) : "";
  if (!title) return reply.code(400).send({ error: "Bitte einen Titel eingeben." });
  const sd = validDate(b.startDate);
  const dd = validDate(b.dueDate);
  if (sd && dd && sd > dd) return reply.code(400).send({ error: "Der Start liegt nach der Frist." });
  const r = db
    .prepare(`INSERT INTO units (subject, title, grammar, texts, exercises, start_date, due_date, grammar_status) VALUES (?, ?, '[]', '[]', '[]', ?, ?, 'none')`)
    .run(subject, title, sd, dd);
  return { id: Number(r.lastInsertRowid) };
});

app.put("/api/units/:id/title", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const raw = (req.body as { title?: unknown })?.title;
  const title = typeof raw === "string" ? raw.trim().slice(0, 120) : "";
  if (!title) return reply.code(400).send({ error: "Bitte einen Titel eingeben." });
  db.prepare(`UPDATE units SET title = ? WHERE id = ?`).run(title, id);
  return { title };
});

/**
 * Prüfung vor dem Ergänzen: passen die erkannten Seiten zur gewählten Einheit?
 * - „other“: andere Einheit passt deutlich besser (mehr gleiche Wörter oder gleiche Unit-Nummer)
 * - „duplicate“: die meisten Wörter gibt es in der gewählten Einheit schon (vermutlich doppelt hochgeladen)
 */
app.post("/api/subjects/:subject/match", async (req) => {
  const subject = subjectOf(req.params);
  const b = (req.body ?? {}) as { draft?: unknown; targetId?: number };
  const draft = normalizeDraft(b.draft);
  const norm = (x: string) => x.toLowerCase().replace(/^to\s+/, "").replace(/\s+/g, " ").trim();
  const mine = new Set(draft.vocab.map((v) => norm(v.en)));
  const unitNo = (t: string) => /unit\s*(\d+)/i.exec(t)?.[1] ?? null;
  const draftNo = unitNo(draft.title);
  const units = db.prepare(`SELECT id, title FROM units WHERE subject = ?`).all(subject) as { id: number; title: string }[];
  const rows = units.map((u) => {
    const en = new Set((db.prepare(`SELECT en FROM cards WHERE unit_id = ?`).all(u.id) as { en: string }[]).map((c) => norm(c.en)));
    let hit = 0;
    for (const w of mine) if (en.has(w)) hit++;
    return { id: u.id, title: u.title, overlap: mine.size ? hit / mine.size : 0, sameNumber: !!draftNo && unitNo(u.title) === draftNo };
  });
  const target = rows.find((r) => r.id === b.targetId);
  const best = rows.filter((r) => r.id !== b.targetId).sort((x, y) => y.overlap - x.overlap)[0];
  let hint: null | { type: "other" | "duplicate"; unitId?: number; title?: string; overlap: number } = null;
  if (target && mine.size >= 5 && target.overlap >= 0.6) {
    hint = { type: "duplicate", overlap: target.overlap };
  } else if (best && best.overlap >= 0.3 && best.overlap > (target?.overlap ?? 0) + 0.2) {
    hint = { type: "other", unitId: best.id, title: best.title, overlap: best.overlap };
  } else if (best && best.sameNumber && target && !target.sameNumber && (best.overlap >= 0.1 || mine.size < 5)) {
    hint = { type: "other", unitId: best.id, title: best.title, overlap: best.overlap };
  }
  return { hint };
});

app.get("/api/units/:id", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const u = db.prepare(`SELECT * FROM units WHERE id = ?`).get(id) as any;
  if (!u) return reply.code(404).send({ error: "Nicht gefunden" });
  const cards = db
    .prepare(`SELECT ${CARD_COLS} FROM cards c ${PROGRESS_JOIN} WHERE c.unit_id = ? ORDER BY c.id`)
    .all(userOf(req), id) as Card[];
  const out: UnitDetail = {
    id: u.id,
    title: u.title,
    created_at: u.created_at,
    grammar: JSON.parse(u.grammar),
    texts: JSON.parse(u.texts),
    exercises: JSON.parse(u.exercises),
    vocab: cards.map((c) => ({ en: c.en, de: c.de, example: c.example ?? undefined })),
    cards,
    startDate: u.start_date ?? null,
    dueDate: u.due_date ?? null,
    grammarStatus: u.grammar_status,
    grammarError: u.grammar_error,
    exerciseKinds: {
      truefalse: (db.prepare("SELECT COUNT(*) AS n FROM grammar_items WHERE unit_id = ? AND type = 'choice' AND options LIKE '%\"Richtig\"%' AND options LIKE '%\"Falsch\"%'").get(id) as { n: number }).n,
      order: (db.prepare("SELECT COUNT(*) AS n FROM grammar_items WHERE unit_id = ? AND type = 'order'").get(id) as { n: number }).n,
      classify: (db.prepare("SELECT COUNT(*) AS n FROM grammar_items WHERE unit_id = ? AND type = 'classify'").get(id) as { n: number }).n,
    },
    doneModes: (db.prepare("SELECT DISTINCT mode FROM sessions WHERE user_id = ? AND unit_id = ? AND total > 0 AND correct * 1.0 / total >= 0.6").all(userOf(req), id) as { mode: string }[]).map((r) => r.mode),
    grammarTopics: db.prepare(`SELECT topic, COUNT(*) AS count FROM grammar_items WHERE unit_id = ? GROUP BY topic ORDER BY MIN(id)`).all(id) as UnitDetail["grammarTopics"],
  };
  return out;
});

/** Seiten zu einer bestehenden Einheit hinzufügen: neue Inhalte anhängen, Vorhandenes und Fortschritt bleiben. */
app.post("/api/units/:id/append", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const u = db.prepare(`SELECT id, subject, grammar, texts, exercises FROM units WHERE id = ?`).get(id) as
    | { id: number; subject: string; grammar: string; texts: string; exercises: string }
    | undefined;
  if (!u) return reply.code(404).send({ error: "Einheit nicht gefunden" });
  const draft = normalizeDraft(req.body);
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();

  const known = new Set((db.prepare(`SELECT en FROM cards WHERE unit_id = ?`).all(id) as { en: string }[]).map((c) => norm(c.en)));
  const vocab = draft.vocab.filter((v) => !known.has(norm(v.en)) && known.add(norm(v.en)));
  const oldGrammar = JSON.parse(u.grammar) as Draft["grammar"];
  const oldTexts = JSON.parse(u.texts) as Draft["texts"];
  const oldEx = JSON.parse(u.exercises) as Draft["exercises"];
  const grammar = draft.grammar.filter((g) => !oldGrammar.some((o) => norm(o.rule) === norm(g.rule)));
  const texts = draft.texts.filter((t) => !oldTexts.some((o) => norm(o.text) === norm(t.text)));
  const exercises = draft.exercises.filter((e) => !oldEx.some((o) => norm(o.prompt) === norm(e.prompt)));

  const today = dayStr();
  const insertCard = db.prepare(`INSERT INTO cards (unit_id, subject, en, de, example, due) VALUES (?, ?, ?, ?, ?, ?)`);
  db.exec("BEGIN");
  try {
    for (const v of vocab) insertCard.run(id, u.subject, v.en, v.de, v.example ?? null, today);
    db.prepare(`UPDATE units SET grammar = ?, texts = ?, exercises = ? WHERE id = ?`).run(
      JSON.stringify([...oldGrammar, ...grammar]),
      JSON.stringify([...oldTexts, ...texts]),
      JSON.stringify([...oldEx, ...exercises]),
      id,
    );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const added = { vocab: vocab.length, grammar: grammar.length, texts: texts.length, exercises: exercises.length };
  const skipped = draft.vocab.length - vocab.length;
  if (!added.vocab && !added.grammar && !added.texts && !added.exercises) return { id, added, skipped };
  prewarmAll(); // neue Wörter und Texte vorlesbar machen
  if (added.grammar || added.texts || added.exercises) queueGrammar(id, { title: "", vocab, grammar, texts, exercises });
  return { id, added, skipped };
});

app.put("/api/units/:id/schedule", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const body = (req.body ?? {}) as { startDate?: unknown; dueDate?: unknown };
  const norm = (raw: unknown) => (raw === null || raw === "" || raw === undefined ? null : validDate(raw));
  const startDate = norm(body.startDate);
  const dueDate = norm(body.dueDate);
  if ((body.startDate && !startDate) || (body.dueDate && !dueDate)) return reply.code(400).send({ error: "Ungültiges Datum." });
  if (startDate && dueDate && startDate > dueDate) return reply.code(400).send({ error: "Der Start liegt nach der Frist." });
  db.prepare(`UPDATE units SET start_date = ?, due_date = ? WHERE id = ?`).run(startDate, dueDate, id);
  return { startDate, dueDate };
});

app.post("/api/units/:id/grammar/generate", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  if (!db.prepare(`SELECT 1 FROM units WHERE id = ?`).get(id)) return reply.code(404).send({ error: "Nicht gefunden" });
  queueGrammar(id);
  return { ok: true };
});

app.get("/api/subjects/:subject/grammar", async (req) => {
  const subject = subjectOf(req.params);
  const q = req.query as { unit?: string; topic?: string };
  const where = [`u.subject = ?`];
  const args: (string | number)[] = [subject];
  if (q.unit) { where.push(`g.unit_id = ?`); args.push(Number(q.unit)); }
  if (q.topic) { where.push(`g.topic = ?`); args.push(q.topic); }
  const rows = db
    .prepare(
      `SELECT g.id, g.unit_id, g.topic, g.type, g.prompt, g.hint, g.options, g.answer, g.explanation,
              COALESCE(gp.correct, 0) AS correct, COALESCE(gp.wrong, 0) AS wrong
       FROM grammar_items g JOIN units u ON u.id = g.unit_id
       LEFT JOIN grammar_progress gp ON gp.item_id = g.id AND gp.user_id = ?
       WHERE ${where.join(" AND ")}`,
    )
    .all(userOf(req), ...args) as (Omit<GrammarItem, "options"> & { options: string })[];
  return rows.map((r) => ({ ...r, options: JSON.parse(r.options) as string[] }));
});

app.post("/api/grammar/:id/review", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const { correct } = req.body as { correct?: boolean };
  const g = db.prepare(`SELECT u.subject FROM grammar_items g JOIN units u ON u.id = g.unit_id WHERE g.id = ?`).get(id) as { subject: string } | undefined;
  if (!g) return reply.code(404).send({ error: "Nicht gefunden" });
  const uid = userOf(req);
  db.prepare(
    `INSERT INTO grammar_progress (user_id, item_id, correct, wrong) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, item_id) DO UPDATE SET correct = correct + excluded.correct, wrong = wrong + excluded.wrong`,
  ).run(uid, id, correct ? 1 : 0, correct ? 0 : 1);
  const xp = correct ? 10 : 2;
  const ev = earn(uid, g.subject, xp);
  return { xp, streak: ev };
});

app.post("/api/settings/reset-xp", async (req) => {
  const target = Number((req.body as { userId?: number } | null)?.userId);
  const uid = Number.isInteger(target) && userExists(target) ? target : userOf(req);
  db.prepare(`DELETE FROM activity WHERE user_id = ?`).run(uid);
  resetProgress(uid);
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(uid);
  return { ok: true };
});

app.delete("/api/units/:id", async (req) => {
  const id = Number((req.params as { id: string }).id);
  db.prepare(`DELETE FROM units WHERE id = ?`).run(id);
  return { ok: true };
});

app.get("/api/subjects/:subject/cards", async (req) => {
  const subject = subjectOf(req.params);
  const q = req.query as { scope?: string; unit?: string };
  const uid = userOf(req);
  const base = `SELECT ${CARD_COLS} FROM cards c ${PROGRESS_JOIN}`;
  if (q.unit) return db.prepare(`${base} WHERE c.subject = ? AND c.unit_id = ?`).all(uid, subject, Number(q.unit));
  if (q.scope === "weak") return db.prepare(`${base} WHERE c.subject = ? AND COALESCE(p.wrong, 0) > COALESCE(p.correct, 0)`).all(uid, subject);
  // Heute dran: Reihenfolge = dringendste Frist zuerst
  const plan = todayPlan(uid, subject);
  if (!plan.ids.length) return [];
  const rows = db.prepare(`${base} WHERE c.subject = ? AND c.id IN (${plan.ids.map(() => "?").join(",")})`).all(uid, subject, ...plan.ids) as Card[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return plan.ids.map((id) => byId.get(id)!).filter(Boolean);
});

app.post("/api/cards/:id/review", async (req, reply) => {
  const id = Number((req.params as { id: string }).id);
  const { correct, mode } = req.body as { correct?: boolean; mode?: string };
  const c = db.prepare(`SELECT id, subject FROM cards WHERE id = ?`).get(id) as { id: number; subject: string } | undefined;
  if (!c) return reply.code(404).send({ error: "Nicht gefunden" });
  const uid = userOf(req);
  // Karteikarten sind Selbsteinschätzung: wenig XP, kein Aufstieg über Box 2. Ohne Modus gilt das Strengere.
  const selfRated = !mode || mode === "flash";
  const today = dayStr();
  const cur = db.prepare(`SELECT box, due, xp_day AS xpDay FROM card_progress WHERE user_id = ? AND card_id = ?`).get(uid, id) as
    | { box: number; due: string | null; xpDay: string | null }
    | undefined;
  // Volle XP nur, wenn die Karte laut Lernplan fällig ist (oder neu) und heute noch keine volle XP gab
  const fullXp = (!cur || (cur.due ?? today) <= today) && cur?.xpDay !== today;
  const curBox = cur?.box ?? 0;
  const box = !correct ? 0 : selfRated ? Math.max(curBox, Math.min(curBox + 1, FLASH_MAX_BOX)) : Math.min(curBox + 1, INTERVALS.length - 1);
  const due = addDays(INTERVALS[box]);
  const xp = selfRated ? (fullXp ? (correct ? 2 : 1) : 0) : fullXp ? (correct ? 10 : 2) : correct ? 1 : 0;
  // Jede Karte gibt pro Tag nur einmal volle XP (sonst: endlos „falsch“ klicken oder „falsch, dann richtig“)
  const xpDay = fullXp ? today : (cur?.xpDay ?? null);
  db.prepare(
    `INSERT INTO card_progress (user_id, card_id, box, due, correct, wrong, xp_day) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, card_id) DO UPDATE SET box = excluded.box, due = excluded.due, xp_day = excluded.xp_day,
       correct = correct + excluded.correct, wrong = wrong + excluded.wrong`,
  ).run(uid, id, box, due, correct ? 1 : 0, correct ? 0 : 1, xpDay);
  const ev = xp > 0 ? earn(uid, c.subject, xp) : null;
  return { box, due, xp, streak: ev };
});

app.post("/api/subjects/:subject/sessions", async (req) => {
  const subject = subjectOf(req.params);
  const b = req.body as { mode: string; unitId?: number | null; total: number; correct: number; xp?: number };
  const uid = userOf(req);
  // Memory und Diktat haben keine Karten: XP kommt vom Client, pro Durchgang begrenzt; kein Genauigkeits-Bonus
  const xpCap = ["memory", "match", "trainer"].includes(b.mode) ? 40 : b.mode === "dictation" ? 100 : 0;
  const isMemory = xpCap > 0;
  const memoryXp = isMemory ? Math.min(xpCap, Math.max(0, Math.round(Number(b.xp) || 0))) : 0;
  let ev = isMemory ? earn(uid, subject, memoryXp) : null;
  const bonus = !isMemory && b.mode !== "flash" && b.total >= 5 && b.correct / b.total >= 0.8 ? 20 : 0;
  if (bonus) ev = earn(uid, subject, bonus) ?? ev;
  db.prepare(`INSERT INTO sessions (user_id, subject, unit_id, mode, total, correct, xp) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    uid,
    subject,
    b.unitId ?? null,
    b.mode,
    b.total,
    b.correct,
    (isMemory ? memoryXp : (b.xp ?? 0)) + bonus,
  );
  return { bonus, streak: ev };
});

// ---- Sprachausgabe (Kokoro, lokal) ----
// Stimme und Tempo gelten für das aktive Profil (x-user)
app.get("/api/settings", async (req) => ({
  voice: currentVoice("en", userOf(req)),
  current: Object.fromEntries(LANGS.map((l) => [l, currentVoice(l, userOf(req))])),
  slow: currentSlow(userOf(req)),
  weekendPause: weekendPause(),
  gameStageXp: stageXp(),
  samples: SAMPLES,
  enabled: enabledSubjects(),
  books: bookSettings(),
  ttsPending: ttsPending(),
  voices: VOICES.map((v) => ({ ...v, available: voiceAvailable(v.id) })),
}));

app.put("/api/settings", async (req, reply) => {
  const b = req.body as { voice?: string; slow?: boolean; subjects?: string[]; books?: Record<string, string>; weekendPause?: boolean; gameStageXp?: number };
  if (b.gameStageXp !== undefined) {
    const v = Math.round(Number(b.gameStageXp));
    if (!Number.isFinite(v) || v < STAGE_MIN || v > STAGE_MAX) return reply.code(400).send({ error: `Spielstufe: ${STAGE_MIN} bis ${STAGE_MAX} Lern-XP.` });
    if (v !== stageXp()) setStageXp(v);
  }
  if (b.weekendPause !== undefined) setSetting("weekend_pause", b.weekendPause ? "1" : "0");
  if (Array.isArray(b.subjects)) {
    const ids = b.subjects.filter((x) => SUBJECTS.has(x));
    if (!ids.length) return reply.code(400).send({ error: "Mindestens ein Fach muss gewählt sein." });
    setSetting("subjects", JSON.stringify(ids));
  }
  if (b.books && typeof b.books === "object") {
    for (const [id, v] of Object.entries(b.books)) if (SUBJECTS.has(id)) setSetting(`book_${id}`, String(v ?? "").trim().slice(0, 80));
  }
  const uid = userOf(req);
  if (b.voice !== undefined) {
    if (!isVoice(b.voice) || !voiceAvailable(b.voice)) return reply.code(400).send({ error: "Unbekannte Stimme" });
    setVoice(b.voice, uid);
  }
  if (b.slow !== undefined) setSlow(b.slow, uid);
  if (b.voice !== undefined || b.slow !== undefined) restartPrewarm(); // neue Stimme/neues Tempo: im Hintergrund vorbereiten
  return { voice: currentVoice("en", uid), slow: currentSlow(uid), enabled: enabledSubjects() };
});

app.get("/api/tts", async (req, reply) => {
  const q = req.query as { text?: string; voice?: string; slow?: string; speed?: string; lang?: string };
  const text = String(q.text ?? "").trim();
  if (!text || text.length > 2000) return reply.code(400).send({ error: "Ungültiger Text" });
  const voice = q.voice && isVoice(q.voice) ? q.voice : currentVoice((["de", "fr", "it"] as const).find((l) => l === q.lang) ?? "en");
  if (!voiceAvailable(voice)) return reply.code(503).send({ error: "Sprachausgabe nicht verfügbar" });
  try {
    const wav = await synthesize(text, voice, q.speed !== undefined ? Number(q.speed) : q.slow === undefined ? currentSlow() : q.slow === "1");
    const buf = fs.readFileSync(wav);
    const total = buf.length;
    reply
      .type("audio/wav")
      .header("Accept-Ranges", "bytes")
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .header("Content-Encoding", "identity"); // nicht nachträglich komprimieren (Range!)
    // iOS Safari spielt Audio nur ab, wenn der Server Byte-Ranges (206) unterstützt
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
      if (start > end || start >= total) return reply.code(416).header("Content-Range", `bytes */${total}`).send();
      return reply
        .code(206)
        .header("Content-Range", `bytes ${start}-${end}/${total}`)
        .header("Content-Length", end - start + 1)
        .send(buf.subarray(start, end + 1));
    }
    return reply.header("Content-Length", total).send(buf);
  } catch (e) {
    req.log.error(e);
    return reply.code(500).send({ error: "Sprachausgabe fehlgeschlagen" });
  }
});

// ---- Handy-Kopplung per QR-Code: einmaliger Token, Fotos nur im Speicher ----
type Pairing = { subject: string; expires: number; photos: { id: number; mime: string; data: Buffer }[]; seq: number };
const pairings = new Map<string, Pairing>();
const PAIR_TTL = 20 * 60_000; // verlängert sich mit jedem Foto
const PAIR_MAX_PHOTOS = MAX_PAGES;
setInterval(() => {
  for (const [t, p] of pairings) if (p.expires < Date.now()) pairings.delete(t);
}, 60_000).unref();

function pairOf(params: unknown): Pairing {
  const p = pairings.get((params as { token: string }).token);
  if (!p || p.expires < Date.now()) throw Object.assign(new Error("Code abgelaufen. Bitte neuen QR-Code scannen."), { statusCode: 410 });
  return p;
}

app.post("/api/subjects/:subject/pair", async (req) => {
  const subject = subjectOf(req.params);
  const token = randomBytes(18).toString("base64url");
  const expires = Date.now() + PAIR_TTL;
  pairings.set(token, { subject, expires, photos: [], seq: 0 });
  return { token, expires, base: process.env.PUBLIC_URL?.replace(/\/+$/, "") ?? null };
});

app.get("/api/pair/:token", async (req) => {
  const p = pairOf(req.params);
  return { subject: p.subject, expires: p.expires, count: p.photos.length };
});

app.get("/api/pair/:token/photos", async (req) => {
  const p = pairOf(req.params);
  return p.photos.map((x) => ({ id: x.id }));
});

app.get("/api/pair/:token/photos/:id", async (req, reply) => {
  const p = pairOf(req.params);
  const photo = p.photos.find((x) => x.id === Number((req.params as { id: string }).id));
  if (!photo) return reply.code(404).send({ error: "Nicht gefunden" });
  return reply.type(photo.mime).header("Cache-Control", "no-store").send(photo.data);
});

app.post("/api/pair/:token/photos", async (req, reply) => {
  const p = pairOf(req.params);
  for await (const part of req.files()) {
    if (!MIMES.has(part.mimetype)) return reply.code(415).send({ error: `Dateityp nicht unterstützt: ${part.mimetype}` });
    if (p.photos.length >= PAIR_MAX_PHOTOS) return reply.code(409).send({ error: `Maximal ${PAIR_MAX_PHOTOS} Fotos pro Einheit.` });
    p.photos.push({ id: ++p.seq, mime: part.mimetype, data: await part.toBuffer() });
    p.expires = Date.now() + PAIR_TTL;
  }
  return { count: p.photos.length };
});

app.delete("/api/pair/:token", async (req) => {
  pairings.delete((req.params as { token: string }).token);
  return { ok: true };
});

// Frontend (gebaut) + SPA-Fallback
const clientDir = path.resolve("dist/client");
if (fs.existsSync(clientDir)) {
  await app.register(fstatic, { root: clientDir });
  app.setNotFoundHandler((req, reply) => {
    if (req.method === "GET" && !req.url.startsWith("/api")) return reply.sendFile("index.html");
    return reply.code(404).send({ error: "Nicht gefunden" });
  });
}

await app.listen({ port: PORT, host: "0.0.0.0" });
resumeGrammar();
purgeOrphans();
prewarmAll(); // nach Neustart/Lazy-Start fehlendes Audio nachholen
