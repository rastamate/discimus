import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = process.env.DATA_DIR ?? path.resolve("data");
fs.mkdirSync(DATA_DIR, { recursive: true });

// Ältere Installationen heissen noch „adjuvo.db“: weiterverwenden, neue bekommen „discimus.db“.
const legacyDb = path.join(DATA_DIR, "adjuvo.db");
const dbFile = fs.existsSync(legacyDb) ? legacyDb : path.join(DATA_DIR, "discimus.db");
export const db = new DatabaseSync(dbFile);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    grammar TEXT NOT NULL DEFAULT '[]',
    texts TEXT NOT NULL DEFAULT '[]',
    exercises TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_id INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    en TEXT NOT NULL,
    de TEXT NOT NULL,
    example TEXT,
    box INTEGER NOT NULL DEFAULT 0,
    due TEXT NOT NULL,
    correct INTEGER NOT NULL DEFAULT 0,
    wrong INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(subject, due);

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject TEXT NOT NULL,
    unit_id INTEGER,
    mode TEXT NOT NULL,
    total INTEGER NOT NULL,
    correct INTEGER NOT NULL,
    xp INTEGER NOT NULL,
    ts TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS card_progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    box INTEGER NOT NULL DEFAULT 0,
    due TEXT NOT NULL,
    correct INTEGER NOT NULL DEFAULT 0,
    wrong INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, card_id)
  );

  CREATE TABLE IF NOT EXISTS grammar_progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id INTEGER NOT NULL REFERENCES grammar_items(id) ON DELETE CASCADE,
    correct INTEGER NOT NULL DEFAULT 0,
    wrong INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, item_id)
  );

  CREATE TABLE IF NOT EXISTS grammar_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_id INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    type TEXT NOT NULL,
    prompt TEXT NOT NULL,
    hint TEXT NOT NULL DEFAULT '',
    options TEXT NOT NULL DEFAULT '[]',
    answer TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    correct INTEGER NOT NULL DEFAULT 0,
    wrong INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_grammar_unit ON grammar_items(unit_id);

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS streak_awards (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    milestone INTEGER NOT NULL,
    run_start TEXT NOT NULL,
    ts TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, milestone, run_start)
  );

  -- Fructus (Belohnungsspiel): beste Sterne/Punkte je Level und zuletzt gezeigte Freischalt-Stufe
  CREATE TABLE IF NOT EXISTS game_progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    level INTEGER NOT NULL,
    stars INTEGER NOT NULL DEFAULT 0,
    best_score INTEGER NOT NULL DEFAULT 0,
    plays INTEGER NOT NULL DEFAULT 0,
    ts TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, level)
  );
  -- Eigener Spielstand der Eltern-Vorschau (getrennt vom Live-Spiel)
  CREATE TABLE IF NOT EXISTS game_preview (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    level INTEGER NOT NULL,
    stars INTEGER NOT NULL DEFAULT 0,
    best_score INTEGER NOT NULL DEFAULT 0,
    plays INTEGER NOT NULL DEFAULT 0,
    ts TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, level)
  );
  -- Spielrunden: je Stufe (Standard 5000 Lern-XP, einstellbar) Runden; laufende Runde = Level + Versuche
  CREATE TABLE IF NOT EXISTS profile_tokens (
    token TEXT PRIMARY KEY, -- sha256 des Profil-Schlüssels
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS game_credit (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    granted_stage INTEGER NOT NULL DEFAULT 0,
    rounds INTEGER NOT NULL DEFAULT 0,
    active_level INTEGER,
    attempts INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS game_seen (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    stage INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL
  );
`);

// Migration: Grammatik-Status je Einheit (bestehende Einheiten werden beim Start nachgeneriert)
for (const col of [
  `ALTER TABLE units ADD COLUMN grammar_status TEXT NOT NULL DEFAULT 'pending'`,
  `ALTER TABLE units ADD COLUMN grammar_error TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE units ADD COLUMN due_date TEXT`,
  `ALTER TABLE units ADD COLUMN start_date TEXT`,
  `ALTER TABLE users ADD COLUMN is_parent INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE card_progress ADD COLUMN xp_day TEXT`, // Tag, an dem die Karte zuletzt volle XP gab
]) {
  try {
    db.exec(col);
  } catch {
    /* Spalte existiert bereits */
  }
}

export function getSetting(key: string): string | undefined {
  return (db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined)?.value;
}
export function setSetting(key: string, value: string) {
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, value);
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (days: number, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return dayStr(d);
};


// ---- Migration auf Profile (ohne Login): bisheriger Fortschritt gehört dem ersten Profil ----
const hasUsers = (db.prepare(`SELECT COUNT(*) AS n FROM users`).get() as { n: number }).n > 0;
if (!hasUsers) {
  db.prepare(`INSERT INTO users (name, color) VALUES (?, '#ef5a33')`).run(process.env.DEFAULT_PROFILE ?? "Mein Profil");
}
const firstUser = () => (db.prepare(`SELECT id FROM users ORDER BY id LIMIT 1`).get() as { id: number }).id;

const actCols = db.prepare(`PRAGMA table_info(activity)`).all() as { name: string }[];
if (actCols.length && !actCols.some((c) => c.name === "user_id")) {
  const uid = firstUser();
  db.exec("BEGIN");
  try {
    db.exec(`ALTER TABLE activity RENAME TO activity_old`);
    db.exec(`CREATE TABLE activity (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      day TEXT NOT NULL,
      xp INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, subject, day)
    )`);
    db.prepare(`INSERT INTO activity (user_id, subject, day, xp) SELECT ?, subject, day, xp FROM activity_old`).run(uid);
    db.exec(`DROP TABLE activity_old`);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
} else if (!actCols.length) {
  db.exec(`CREATE TABLE activity (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    day TEXT NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, subject, day)
  )`);
}

try {
  db.exec(`ALTER TABLE sessions ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0`);
  db.prepare(`UPDATE sessions SET user_id = ?`).run(firstUser());
} catch {
  /* Spalte existiert bereits */
}

// Karten- und Grammatik-Fortschritt aus den alten Spalten ins erste Profil übernehmen (einmalig)
if (!(db.prepare(`SELECT COUNT(*) AS n FROM card_progress`).get() as { n: number }).n) {
  db.prepare(
    `INSERT INTO card_progress (user_id, card_id, box, due, correct, wrong)
     SELECT ?, id, box, due, correct, wrong FROM cards WHERE box > 0 OR correct > 0 OR wrong > 0 OR due > ?`,
  ).run(firstUser(), dayStr());
}
if (!(db.prepare(`SELECT COUNT(*) AS n FROM grammar_progress`).get() as { n: number }).n) {
  db.prepare(
    `INSERT INTO grammar_progress (user_id, item_id, correct, wrong)
     SELECT ?, id, correct, wrong FROM grammar_items WHERE correct > 0 OR wrong > 0`,
  ).run(firstUser());
}

export const defaultUserId = firstUser;
export const userExists = (id: number) => !!db.prepare(`SELECT 1 FROM users WHERE id = ?`).get(id);

export function addXp(userId: number, subject: string, xp: number) {
  db.prepare(
    `INSERT INTO activity (user_id, subject, day, xp) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, subject, day) DO UPDATE SET xp = xp + excluded.xp`,
  ).run(userId, subject, dayStr(), xp);
}

export function streak(userId: number, subject: string): number {
  const rows = db
    .prepare(`SELECT day FROM activity WHERE user_id = ? AND subject = ? AND xp > 0 ORDER BY day DESC LIMIT 400`)
    .all(userId, subject) as { day: string }[];
  const days = new Set(rows.map((r) => r.day));
  let cursor = new Date();
  if (!days.has(dayStr(cursor))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (days.has(dayStr(cursor))) {
    n++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}
