import type { FastifyInstance, FastifyRequest } from "fastify";
import { db, addXp, dayStr, getSetting, setSetting } from "./db";
import { ATTEMPTS_PER_ROUND, GAME_STAGE_XP, LEVELS_PER_WORLD, ROUNDS_PER_STAGE, WELCOME_ROUNDS, XP_FOR_STARS, levelById, starsFor, worldName } from "../shared/game-levels";
import type { GameSummary } from "../shared/types";

/** Frucht-XP stehen unter diesem Pseudo-Fach: eigene Anzeige, zählen nicht zum Total, zur Serie, zum Wochenziel oder zu den Stufen. */
export const GAME = "_game";
export const BONUS = "_bonus";

const sum = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;

/** Reine Lern-XP: ohne Serien-Boni und ohne Frucht-XP. */
export const learnXp = (userId: number) =>
  sum(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject NOT IN (?, ?)`, userId, BONUS, GAME);
export const fruitXp = (userId: number) => sum(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject = ?`, userId, GAME);

/** Pro Profil ausschaltbar (Profil-Einstellungen). Standard: an. */
export const gameEnabled = (userId: number) => getSetting(`game_off_${userId}`) !== "1";

/** Lern-XP pro Stufe (Eltern-Bereich), Standard GAME_STAGE_XP. */
export const STAGE_MIN = 3000;
export const STAGE_MAX = 20000;
export const stageXp = () => {
  const v = Number(getSetting("game_stage_xp"));
  return Number.isFinite(v) && v >= STAGE_MIN && v <= STAGE_MAX ? v : GAME_STAGE_XP;
};
/**
 * Stufengrösse ändern, ohne rückwirkend Runden auszulösen: Guthaben und gezeigte Stufe
 * aller Profile werden auf die Stufe nach neuer Grösse gesetzt.
 */
export function setStageXp(v: number) {
  setSetting("game_stage_xp", String(v));
  for (const { id } of db.prepare(`SELECT id FROM users`).all() as { id: number }[]) {
    const stage = Math.floor(learnXp(id) / v);
    db.prepare(`UPDATE game_credit SET granted_stage = ? WHERE user_id = ?`).run(stage, id);
    db.prepare(`UPDATE game_seen SET stage = ? WHERE user_id = ?`).run(stage, id);
  }
}

const isParentUser = (userId: number) => !!(db.prepare(`SELECT is_parent FROM users WHERE id = ?`).get(userId) as { is_parent: number } | undefined)?.is_parent;
/** Elternprofil spielt „live“ wie ein Kind (Runden, Frucht-XP). Standard: Vorschau. */
export const isLive = (userId: number) => getSetting(`game_live_${userId}`) === "1";

/** Elternprofile spielen (ohne Live) im Vorschau-Modus: ohne Runden, alle benannten Welten offen, keine Frucht-XP, eigener Spielstand. */
export const PREVIEW_WORLDS = 13; // alle benannten Welten (Landschaften ansehen)
export const isPreview = (userId: number) => isParentUser(userId) && !isLive(userId);
const table = (preview: boolean) => (preview ? "game_preview" : "game_progress");

/** Einmalig: Sterne, die Eltern bisher in der Vorschau gespielt haben, in den Vorschau-Stand verschieben. */
function splitPreviewProgress() {
  if (getSetting("game_preview_split") === "1") return;
  const parents = `SELECT id FROM users WHERE is_parent = 1`;
  db.exec(`INSERT OR IGNORE INTO game_preview (user_id, level, stars, best_score, plays, ts)
    SELECT user_id, level, stars, best_score, plays, ts FROM game_progress WHERE user_id IN (${parents})`);
  db.exec(`DELETE FROM game_progress WHERE user_id IN (${parents})`);
  setSetting("game_preview_split", "1");
}

/** Elternprofil zwischen Vorschau und Live umschalten. Beim ersten Live-Start: Willkommens-Runden ab der aktuellen Stufe. */
export function setLive(userId: number, live: boolean) {
  if (live && getSetting(`game_live_welcomed_${userId}`) !== "1") {
    const { stage } = credit(userId);
    db.prepare(`UPDATE game_credit SET granted_stage = ?, rounds = ?, active_level = NULL, attempts = 0 WHERE user_id = ?`).run(stage, WELCOME_ROUNDS, userId);
    db.prepare(`INSERT INTO game_seen (user_id, stage) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET stage = excluded.stage`).run(userId, stage);
    setSetting(`game_live_welcomed_${userId}`, "1");
  }
  setSetting(`game_live_${userId}`, live ? "1" : "0");
}

type Credit = { granted: number; rounds: number; active: number | null; attempts: number };

/**
 * Runden-Guthaben nachführen: je neu erreichte 5000er-Stufe ROUNDS_PER_STAGE Runden.
 * Neues Guthaben startet bei der aktuellen Stufe (mit WELCOME_ROUNDS, falls schon ≥ 1 Stufe).
 * Ist Fructus ausgeschaltet, verfallen die Runden dieser Zeit (die Stufe wird nur mitgezogen).
 */
function credit(userId: number): Credit & { stage: number; learn: number } {
  const learn = learnXp(userId);
  const stage = Math.floor(learn / stageXp());
  let c = db.prepare(`SELECT granted_stage AS granted, rounds, active_level AS active, attempts FROM game_credit WHERE user_id = ?`).get(userId) as Credit | undefined;
  if (!c) {
    c = { granted: stage, rounds: stage >= 1 && gameEnabled(userId) ? WELCOME_ROUNDS : 0, active: null, attempts: 0 };
    db.prepare(`INSERT INTO game_credit (user_id, granted_stage, rounds) VALUES (?, ?, ?)`).run(userId, c.granted, c.rounds);
  } else if (stage > c.granted) {
    if (gameEnabled(userId)) c.rounds += (stage - c.granted) * ROUNDS_PER_STAGE;
    // ausgeschaltet: Runden verfallen, und es gibt später auch kein Popup für diese Stufen
    else db.prepare(`INSERT INTO game_seen (user_id, stage) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET stage = MAX(stage, excluded.stage)`).run(userId, stage);
    c.granted = stage;
    db.prepare(`UPDATE game_credit SET granted_stage = ?, rounds = ? WHERE user_id = ?`).run(c.granted, c.rounds, userId);
  }
  return { ...c, stage, learn };
}
const saveCredit = (userId: number, c: Pick<Credit, "rounds" | "active" | "attempts">) =>
  db.prepare(`UPDATE game_credit SET rounds = ?, active_level = ?, attempts = ? WHERE user_id = ?`).run(c.rounds, c.active, c.attempts, userId);

const seenStage = (userId: number) => (db.prepare(`SELECT stage FROM game_seen WHERE user_id = ?`).get(userId) as { stage: number } | undefined)?.stage;

function progressOf(userId: number, preview = isPreview(userId)): Map<number, { stars: number; best: number }> {
  const rows = db.prepare(`SELECT level, stars, best_score AS best FROM ${table(preview)} WHERE user_id = ?`).all(userId) as { level: number; stars: number; best: number }[];
  return new Map(rows.map((r) => [r.level, { stars: r.stars, best: r.best }]));
}

/** Freigespielt: erstes Level oder Vorgänger bestanden (Welten haben keine eigene Sperre). Vorschau: erste Welten komplett. */
const reached = (level: number, prog: Map<number, { stars: number }>, preview = false) =>
  !!levelById(level) && (level === 1 || (prog.get(level - 1)?.stars ?? 0) > 0 || (preview && level <= PREVIEW_WORLDS * LEVELS_PER_WORLD));

export function gameSummary(userId: number): GameSummary {
  const c = credit(userId);
  const preview = isPreview(userId);
  const prog = progressOf(userId, preview);
  const enabled = gameEnabled(userId);
  const seen = seenStage(userId);
  const size = stageXp();
  return {
    enabled,
    preview,
    parent: isParentUser(userId),
    stage: c.stage,
    learnXp: c.learn,
    nextAt: (c.stage + 1) * size,
    stageXp: size,
    roundsPerStage: ROUNDS_PER_STAGE,
    rounds: c.rounds,
    activeLevel: c.active,
    attemptsLeft: c.active ? ATTEMPTS_PER_ROUND - c.attempts : 0,
    fruitXp: fruitXp(userId),
    unseen: enabled && !preview && c.stage >= 1 && c.stage > (seen ?? 0) ? c.stage : 0,
    first: seen === undefined,
    levelsDone: [...prog.values()].filter((p) => p.stars > 0).length,
    stars: [...prog.values()].reduce((n, p) => n + p.stars, 0),
  };
}

export function resetGame(userId: number) {
  for (const t of ["game_progress", "game_preview", "game_seen", "game_credit"]) db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(userId);
}

type UserOf = (req: FastifyRequest) => number;

export function registerGame(app: FastifyInstance, userOf: UserOf) {
  const off = { error: "Fructus ist für dieses Profil ausgeschaltet.", code: "game_off" };
  splitPreviewProgress();

  /** Elternprofil wählt selbst Vorschau oder Live (das Profil ist mit der eigenen PIN geöffnet). */
  app.put("/api/game/mode", async (req, reply) => {
    const uid = userOf(req);
    if (!isParentUser(uid)) return reply.code(403).send({ error: "Nur Elternprofile können den Modus wählen." });
    setLive(uid, !!(req.body as { live?: boolean } | null)?.live);
    return gameSummary(uid);
  });

  app.get("/api/game", async (req) => {
    const uid = userOf(req);
    const s = gameSummary(uid);
    const prog = progressOf(uid, s.preview);
    // Welten bis zur Front (erstes nicht geschafftes Level) plus eine als Ausblick
    let front = 1;
    while (reached(front + 1, prog) && front < 10000) front++;
    const lastWorld = Math.max(Math.ceil(front / LEVELS_PER_WORLD) + 1, s.preview ? PREVIEW_WORLDS : 0);
    const worlds = Array.from({ length: lastWorld }, (_, i) => {
      const w = i + 1;
      return {
        world: w,
        name: worldName(w),
        levels: Array.from({ length: LEVELS_PER_WORLD }, (_, j) => {
          const id = (w - 1) * LEVELS_PER_WORLD + j + 1;
          const p = prog.get(id);
          return { id, stars: p?.stars ?? 0, best: p?.best ?? 0, reached: reached(id, prog, s.preview) };
        }),
      };
    });
    return { ...s, worlds };
  });

  app.post("/api/game/seen", async (req) => {
    const uid = userOf(req);
    const { stage } = credit(uid);
    db.prepare(`INSERT INTO game_seen (user_id, stage) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET stage = MAX(stage, excluded.stage)`).run(uid, stage);
    return { ok: true };
  });

  /** Versuch starten: neue Runde reservieren oder nächsten Versuch der laufenden Runde zählen. */
  app.post("/api/game/start", async (req, reply) => {
    const uid = userOf(req);
    if (!gameEnabled(uid)) return reply.code(403).send(off);
    const level = Number((req.body as { level?: number } | null)?.level);
    const preview = isPreview(uid);
    if (!reached(level, progressOf(uid, preview), preview)) return reply.code(400).send({ error: "Dieses Level ist noch gesperrt." });
    if (preview) return { attempt: 1, attemptsLeft: ATTEMPTS_PER_ROUND, rounds: 0, preview: true }; // Vorschau: keine Runden
    const c = credit(uid);
    if (c.active === level) {
      if (c.attempts >= ATTEMPTS_PER_ROUND) return reply.code(400).send({ error: "Keine Versuche mehr in dieser Runde." });
      c.attempts++;
    } else if (c.active) {
      return reply.code(409).send({ error: `Zuerst Level ${c.active} fertig spielen.`, activeLevel: c.active });
    } else {
      if (c.rounds <= 0) return reply.code(403).send({ error: "Keine Spielrunden mehr. Lerne weiter, dann gibt es neue.", code: "no_rounds" });
      c.rounds--;
      c.active = level;
      c.attempts = 1;
    }
    saveCredit(uid, c);
    return { attempt: c.attempts, attemptsLeft: ATTEMPTS_PER_ROUND - c.attempts, rounds: c.rounds };
  });

  /** Ergebnis eines Versuchs. Sterne rechnet der Server aus den Punkten; Frucht-XP nur für neue Sterne. */
  app.post("/api/game/result", async (req, reply) => {
    const uid = userOf(req);
    if (!gameEnabled(uid)) return reply.code(403).send(off);
    const b = (req.body ?? {}) as { level?: number; score?: number; goalMet?: boolean };
    const level = Number(b.level);
    const lv = levelById(level);
    const preview = isPreview(uid);
    const c = credit(uid);
    if (!lv || (preview ? !reached(level, progressOf(uid, true), true) : c.active !== level)) return reply.code(400).send({ error: "Für dieses Level läuft keine Runde." });
    const won = !!b.goalMet;
    const done = preview || won || c.attempts >= ATTEMPTS_PER_ROUND;
    if (done && !preview) saveCredit(uid, { rounds: c.rounds, active: null, attempts: 0 });
    if (!won) return { stars: 0, newBest: false, xp: 0, roundOver: !preview && done, attemptsLeft: preview ? ATTEMPTS_PER_ROUND : done ? 0 : ATTEMPTS_PER_ROUND - c.attempts, rounds: c.rounds, preview };
    const score = Math.max(0, Math.min(100000, Math.round(Number(b.score) || 0)));
    const stars = starsFor(lv, score, true);
    const before = progressOf(uid, preview).get(level)?.stars ?? 0;
    const xp = preview ? 0 : Math.max(0, XP_FOR_STARS[stars] - XP_FOR_STARS[before]); // Vorschau: keine Frucht-XP
    db.prepare(
      `INSERT INTO ${table(preview)} (user_id, level, stars, best_score, plays) VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(user_id, level) DO UPDATE SET plays = plays + 1, ts = datetime('now'),
         stars = MAX(stars, excluded.stars), best_score = MAX(best_score, excluded.best_score)`,
    ).run(uid, level, stars, score);
    if (xp > 0) addXp(uid, GAME, xp);
    return { stars, newBest: stars > before, xp, roundOver: !preview, attemptsLeft: 0, rounds: c.rounds, preview };
  });

  /** Bonus-Frage: eine zufällige fällige (sonst beliebige) Karte mit vier Antworten. Verändert den Lernplan nicht. */
  app.get("/api/game/bonus-card", async (req, reply) => {
    const uid = userOf(req);
    if (!gameEnabled(uid)) return reply.code(403).send(off);
    const today = dayStr();
    const sql = (where: string) =>
      `SELECT c.id, c.subject, c.en, c.de FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ? WHERE ${where} ORDER BY RANDOM() LIMIT 1`;
    type Row = { id: number; subject: string; en: string; de: string };
    const card = (db.prepare(sql(`p.card_id IS NOT NULL AND p.due <= ?`)).get(uid, today) as Row | undefined) ?? (db.prepare(sql(`1 = 1`)).get(uid) as Row | undefined);
    if (!card) return reply.code(404).send({ error: "Noch keine Karten vorhanden." });
    const wrong = db.prepare(`SELECT DISTINCT de FROM cards WHERE subject = ? AND de != ? ORDER BY RANDOM() LIMIT 3`).all(card.subject, card.de) as { de: string }[];
    const options = [card.de, ...wrong.map((w) => w.de)].sort(() => Math.random() - 0.5);
    return { id: card.id, subject: card.subject, prompt: card.en, answer: card.de, options };
  });

  /** Elternbereich (PIN): Fructus pro Profil ein/aus, Runden schenken. */
  app.put("/api/parent/fructus", async (req, reply) => {
    const b = (req.body ?? {}) as { userId?: number; enabled?: boolean; gift?: number; live?: boolean };
    const uid = Number(b.userId);
    if (!db.prepare(`SELECT 1 FROM users WHERE id = ?`).get(uid)) return reply.code(400).send({ error: "Unbekanntes Profil." });
    if (b.enabled !== undefined) {
      credit(uid); // Stufe vor dem Umschalten nachführen (Runden der Pause verfallen)
      setSetting(`game_off_${uid}`, b.enabled ? "0" : "1");
    }
    if (b.live !== undefined) {
      if (!isParentUser(uid)) return reply.code(400).send({ error: "Live/Vorschau gibt es nur für Elternprofile." });
      setLive(uid, !!b.live);
    }
    const gift = Math.round(Number(b.gift) || 0);
    if (gift) {
      const c = credit(uid);
      saveCredit(uid, { ...c, rounds: Math.max(0, Math.min(50, c.rounds + gift)) });
    }
    return parentGameInfo(uid);
  });
}

/** Kurzinfo für den Elternbereich. */
export function parentGameInfo(userId: number) {
  const s = gameSummary(userId);
  return { enabled: s.enabled, live: s.parent && !s.preview, stageXp: s.stageXp, rounds: s.rounds, activeLevel: s.activeLevel, fruitXp: s.fruitXp, levelsDone: s.levelsDone, nextAt: s.nextAt, learnXp: s.learnXp };
}
