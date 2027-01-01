import type { FastifyInstance, FastifyRequest } from "fastify";
import { db, addXp, dayStr, getSetting, setSetting } from "./db";
import { GAME_DAILY_XP, GAME_STAGE_XP, LEVELS_PER_WORLD, XP_FOR_STARS, levelById, starsFor, worldName } from "../shared/game-levels";
import type { GameSummary } from "../shared/types";

/** Frucht-XP stehen unter diesem Pseudo-Fach: eigene Anzeige, zählen nicht zum Total, zur Serie, zum Wochenziel oder zu den Stufen. */
export const GAME = "_game";
export const BONUS = "_bonus";

/** Vorschau (Elternbereich): alle Profile sehen Welt 1, auch unter 5000 Lern-XP. */
export const gamePreview = () => getSetting("game_preview") === "1";

const sum = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;

/** Reine Lern-XP: ohne Serien-Boni und ohne Frucht-XP. */
export const learnXp = (userId: number) =>
  sum(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject NOT IN (?, ?)`, userId, BONUS, GAME);

export const fruitXp = (userId: number) => sum(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject = ?`, userId, GAME);
const fruitToday = (userId: number) => sum(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject = ? AND day = ?`, userId, GAME, dayStr());

/** Erreichte Stufe = Anzahl freigeschalteter Welten. */
export function stageOf(userId: number): { stage: number; real: number; learn: number } {
  const learn = learnXp(userId);
  const real = Math.floor(learn / GAME_STAGE_XP);
  return { stage: Math.max(real, gamePreview() ? 1 : 0), real, learn };
}

const seenStage = (userId: number) => (db.prepare(`SELECT stage FROM game_seen WHERE user_id = ?`).get(userId) as { stage: number } | undefined)?.stage ?? 0;

function progressOf(userId: number): Map<number, { stars: number; best: number }> {
  const rows = db.prepare(`SELECT level, stars, best_score AS best FROM game_progress WHERE user_id = ?`).all(userId) as { level: number; stars: number; best: number }[];
  return new Map(rows.map((r) => [r.level, { stars: r.stars, best: r.best }]));
}

/** Spielbar: Welt freigeschaltet und (erstes Level oder Vorgänger bestanden). */
function playable(level: number, stage: number, prog: Map<number, { stars: number }>): boolean {
  const lv = levelById(level);
  if (!lv || lv.world > stage) return false;
  return level === 1 || (prog.get(level - 1)?.stars ?? 0) > 0;
}

export function gameSummary(userId: number): GameSummary {
  const { stage, real, learn } = stageOf(userId);
  const prog = progressOf(userId);
  const seen = seenStage(userId);
  return {
    stage,
    learnXp: learn,
    nextAt: (real + 1) * GAME_STAGE_XP,
    stageXp: GAME_STAGE_XP,
    fruitXp: fruitXp(userId),
    fruitToday: fruitToday(userId),
    dailyCap: GAME_DAILY_XP,
    preview: gamePreview(),
    unseen: stage > seen ? stage : 0,
    levelsDone: [...prog.values()].filter((p) => p.stars > 0).length,
    stars: [...prog.values()].reduce((n, p) => n + p.stars, 0),
  };
}

export function resetGame(userId: number) {
  db.prepare(`DELETE FROM game_progress WHERE user_id = ?`).run(userId);
  db.prepare(`DELETE FROM game_seen WHERE user_id = ?`).run(userId);
}

type UserOf = (req: FastifyRequest) => number;

export function registerGame(app: FastifyInstance, userOf: UserOf) {
  app.get("/api/game", async (req) => {
    const uid = userOf(req);
    const s = gameSummary(uid);
    const prog = progressOf(uid);
    // freigeschaltete Welten plus eine gesperrte als Ausblick
    const worlds = Array.from({ length: Math.max(1, s.stage) + 1 }, (_, i) => {
      const w = i + 1;
      return {
        world: w,
        name: worldName(w),
        unlocked: w <= s.stage,
        needXp: w * GAME_STAGE_XP,
        levels: Array.from({ length: LEVELS_PER_WORLD }, (_, j) => {
          const id = (w - 1) * LEVELS_PER_WORLD + j + 1;
          const p = prog.get(id);
          return { id, stars: p?.stars ?? 0, best: p?.best ?? 0, playable: playable(id, s.stage, prog) };
        }),
      };
    });
    return { ...s, worlds };
  });

  app.post("/api/game/seen", async (req) => {
    const uid = userOf(req);
    const { stage } = stageOf(uid);
    db.prepare(`INSERT INTO game_seen (user_id, stage) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET stage = MAX(stage, excluded.stage)`).run(uid, stage);
    return { ok: true };
  });

  /** Ergebnis eines Levels. Sterne rechnet der Server aus den Punkten; XP nur für neue Sterne, höchstens GAME_DAILY_XP pro Tag. */
  app.post("/api/game/result", async (req, reply) => {
    const uid = userOf(req);
    const b = (req.body ?? {}) as { level?: number; score?: number; goalMet?: boolean };
    const level = Number(b.level);
    const lv = levelById(level);
    const { stage } = stageOf(uid);
    const prog = progressOf(uid);
    if (!lv || !playable(level, stage, prog)) return reply.code(400).send({ error: "Dieses Level ist noch gesperrt." });
    const score = Math.max(0, Math.min(100000, Math.round(Number(b.score) || 0)));
    const stars = starsFor(lv, score, !!b.goalMet);
    const before = prog.get(level)?.stars ?? 0;
    const earned = Math.max(0, XP_FOR_STARS[stars] - XP_FOR_STARS[before]);
    const room = Math.max(0, GAME_DAILY_XP - fruitToday(uid));
    const xp = Math.min(earned, room);
    db.prepare(
      `INSERT INTO game_progress (user_id, level, stars, best_score, plays) VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(user_id, level) DO UPDATE SET plays = plays + 1, ts = datetime('now'),
         stars = MAX(stars, excluded.stars), best_score = MAX(best_score, excluded.best_score)`,
    ).run(uid, level, stars, score);
    // Sterne bleiben immer; ist das Tageslimit erreicht, verfallen nur die XP.
    if (xp > 0) addXp(uid, GAME, xp);
    return { stars, newBest: stars > before, xp, capped: xp < earned, fruitToday: fruitToday(uid), dailyCap: GAME_DAILY_XP };
  });

  /** Bonus-Frage: eine zufällige fällige (sonst beliebige) Karte mit vier Antworten. Verändert den Lernplan nicht. */
  app.get("/api/game/bonus-card", async (req, reply) => {
    const uid = userOf(req);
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

  /** Elternbereich: Vorschau an/aus, Freischalt-Popup für alle Profile erneut zeigen. */
  app.put("/api/parent/fructus", async (req) => {
    const b = (req.body ?? {}) as { preview?: boolean; replay?: boolean };
    if (b.preview !== undefined) setSetting("game_preview", b.preview ? "1" : "0");
    if (b.preview || b.replay) db.prepare(`DELETE FROM game_seen`).run();
    return { preview: gamePreview() };
  });
}
