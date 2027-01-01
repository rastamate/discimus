import { db, addXp, dayStr, getSetting } from "./db";
import type { StreakEvent, Stats } from "../shared/types";
import { GAME, gameSummary, resetGame } from "./game";

/** Ein Lerntag zählt, wenn an diesem Tag mindestens so viele XP verdient wurden (über alle Fächer). */
export const STREAK_MIN_XP = 50;
/** Serien-Boni: einmalig pro Serie bei Erreichen der Tage. */
export const MILESTONES: [days: number, bonus: number][] = [[3, 150], [7, 400], [10, 700], [14, 1200], [21, 2000], [30, 3500], [50, 6000], [100, 12000]];
/** Bonus-XP werden unter diesem „Fach“ gebucht, zählen nicht zum Lerntag und nicht zu den Fächern. */
const BONUS = "_bonus";
// Frucht-XP (GAME) zählen weder zum Lerntag noch zu den Fächern noch zum Total: eigene Anzeige.

/** Standard: an. Nur wenn in den Einstellungen ausdrücklich ausgeschaltet („0“), unterbricht das Wochenende die Serie. */
export const weekendPause = () => getSetting("weekend_pause") !== "0";
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

const dayXp = (userId: number, day: string) =>
  (db.prepare(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND day = ? AND subject NOT IN (?, ?)`).get(userId, day, BONUS, GAME) as { n: number }).n;

function qualified(userId: number): Set<string> {
  const rows = db
    .prepare(`SELECT day FROM activity WHERE user_id = ? AND subject NOT IN (?, ?) GROUP BY day HAVING SUM(xp) >= ?`)
    .all(userId, BONUS, GAME, STREAK_MIN_XP) as { day: string }[];
  return new Set(rows.map((r) => r.day));
}

/** Aktuelle und beste Serie. Optional zählt das Wochenende als Pause (ohne die Serie zu brechen). */
export function streakNow(userId: number): { current: number; best: number; runStart: string | null; todayDone: boolean } {
  const q = qualified(userId);
  const pause = weekendPause();
  const today = dayStr();

  let current = 0;
  let runStart: string | null = null;
  const d = new Date();
  for (let i = 0; i < 800; i++) {
    const ds = dayStr(d);
    if (q.has(ds)) {
      current++;
      runStart = ds;
    } else if (ds === today) {
      /* heute noch offen: bricht die Serie nicht */
    } else if (pause && isWeekend(d)) {
      /* Wochenende: Pause */
    } else break;
    d.setDate(d.getDate() - 1);
  }

  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const ds of [...q].sort()) {
    const cur = parse(ds);
    let connected = false;
    if (prev) {
      const g = new Date(prev);
      connected = true;
      for (g.setDate(g.getDate() + 1); g < cur; g.setDate(g.getDate() + 1)) {
        if (!(pause && isWeekend(g))) {
          connected = false;
          break;
        }
      }
    }
    run = connected ? run + 1 : 1;
    best = Math.max(best, run);
    prev = cur;
  }
  return { current, best: Math.max(best, current), runStart, todayDone: q.has(today) };
}

/** Bonus für neu erreichte Meilensteine der laufenden Serie buchen (je Serie nur einmal). */
function awardMilestones(userId: number, current: number, runStart: string | null): { milestone: number; bonus: number }[] {
  if (!runStart) return [];
  const out: { milestone: number; bonus: number }[] = [];
  for (const [days, bonus] of MILESTONES) {
    if (current < days) continue;
    const r = db.prepare(`INSERT OR IGNORE INTO streak_awards (user_id, milestone, run_start) VALUES (?, ?, ?)`).run(userId, days, runStart);
    if (Number(r.changes) > 0) {
      addXp(userId, BONUS, bonus);
      out.push({ milestone: days, bonus });
    }
  }
  return out;
}

/**
 * XP verbuchen. Überschreitet der Tag dabei erstmals die Schwelle, ist ein neuer Serientag erreicht:
 * dann kommt ein Ereignis zurück (für die Animation), mit Bonus, wenn ein Meilenstein dazukommt.
 */
export function earn(userId: number, subject: string, xp: number): StreakEvent | null {
  const day = dayStr();
  const before = dayXp(userId, day);
  addXp(userId, subject, xp);
  if (before >= STREAK_MIN_XP || before + xp < STREAK_MIN_XP) return null;
  const s = streakNow(userId);
  const awards = awardMilestones(userId, s.current, s.runStart);
  return {
    days: s.current,
    bonus: awards.reduce((n, a) => n + a.bonus, 0),
    milestone: awards.length ? Math.max(...awards.map((a) => a.milestone)) : null,
  };
}

export function resetProgress(userId: number) {
  db.prepare(`DELETE FROM streak_awards WHERE user_id = ?`).run(userId);
  resetGame(userId);
}

export function statsFor(userId: number): Stats {
  const today = dayStr();
  const total = (db.prepare(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject != ?`).get(userId, GAME) as { n: number }).n;
  const todayXp = dayXp(userId, today);
  const s = streakNow(userId);
  const earned = new Set(
    s.runStart ? (db.prepare(`SELECT milestone FROM streak_awards WHERE user_id = ? AND run_start = ?`).all(userId, s.runStart) as { milestone: number }[]).map((r) => r.milestone) : [],
  );
  const nextM = MILESTONES.find(([d]) => d > s.current) ?? null;

  const hist = new Map(
    (db.prepare(`SELECT day, SUM(xp) AS xp FROM activity WHERE user_id = ? AND subject NOT IN (?, ?) GROUP BY day`).all(userId, BONUS, GAME) as { day: string; xp: number }[]).map((r) => [r.day, r.xp]),
  );
  const history: Stats["history"] = [];
  const d = new Date();
  d.setDate(d.getDate() - 83); // 12 Wochen
  for (let i = 0; i < 84; i++) {
    const ds = dayStr(d);
    const xp = hist.get(ds) ?? 0;
    history.push({ day: ds, xp, ok: xp >= STREAK_MIN_XP });
    d.setDate(d.getDate() + 1);
  }

  return {
    total,
    today: todayXp,
    bonusTotal: (db.prepare(`SELECT COALESCE(SUM(xp),0) AS n FROM activity WHERE user_id = ? AND subject = ?`).get(userId, BONUS) as { n: number }).n,
    streak: {
      current: s.current,
      best: s.best,
      todayDone: s.todayDone,
      minXp: STREAK_MIN_XP,
      weekendPause: weekendPause(),
      next: nextM ? { days: nextM[0], bonus: nextM[1], left: nextM[0] - s.current } : null,
      milestones: MILESTONES.map(([days, bonus]) => ({ days, bonus, earned: earned.has(days) })),
      awardsEver: (db.prepare(`SELECT COUNT(*) AS n FROM streak_awards WHERE user_id = ?`).get(userId) as { n: number }).n,
    },
    history,
    subjects: (db.prepare(`SELECT subject AS id, SUM(xp) AS xp FROM activity WHERE user_id = ? AND subject NOT IN (?, ?) GROUP BY subject ORDER BY xp DESC`).all(userId, BONUS, GAME) as { id: string; xp: number }[]),
    recent: db
      .prepare(`SELECT subject, mode, total, correct, xp, ts FROM sessions WHERE user_id = ? ORDER BY id DESC LIMIT 8`)
      .all(userId) as Stats["recent"],
    game: gameSummary(userId),
  };
}
