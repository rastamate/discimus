export type Vocab = { en: string; de: string; example?: string };
export type Grammar = { rule: string; examples: string[] };
export type TextBlock = { title?: string; text: string };
export type Exercise = { prompt: string; answer: string };

export type Draft = {
  title: string;
  vocab: Vocab[];
  grammar: Grammar[];
  texts: TextBlock[];
  exercises: Exercise[];
};

export type Card = {
  id: number;
  unit_id: number;
  en: string;
  de: string;
  example: string | null;
  box: number;
  correct: number;
  wrong: number;
};

export type UnitSummary = {
  id: number;
  title: string;
  created_at: string;
  cards: number;
  mastered: number;
  startDate: string | null; // frühester Beginn (YYYY-MM-DD); davor „geplant“ und nicht im Tagesplan
  dueDate: string | null; // Frist (YYYY-MM-DD), von der Lehrperson gesetzt
  today: number; // Karten, die heute aus dieser Einheit anstehen
  unseen: number; // noch nie geübte Karten
};

export type Overview = {
  xp: number;
  xpToday: number;
  streak: number;
  due: number;
  units: UnitSummary[];
  weak: Card[];
  recent: { id: number; mode: string; total: number; correct: number; xp: number; ts: string; title: string | null }[];
  analysesLeft: number;
  book: string;
  grammarItems: number;
};

export type UnitDetail = Draft & {
  id: number;
  created_at: string;
  cards: Card[];
  startDate: string | null;
  dueDate: string | null;
  grammarStatus: GrammarStatus;
  grammarError: string;
  grammarTopics: { topic: string; count: number }[];
  exerciseKinds: { truefalse: number; order: number; classify: number };
  doneModes: string[]; // Lernmodi dieser Einheit, die das Profil schon mit mindestens 60 % abgeschlossen hat
};

/** Neuer Serientag erreicht (days = Länge der Serie); bonus > 0, wenn ein Meilenstein dazukommt. */
export type StreakEvent = { days: number; bonus: number; milestone: number | null };

export type Stats = {
  total: number;
  today: number;
  bonusTotal: number;
  streak: {
    current: number;
    best: number;
    todayDone: boolean;
    minXp: number;
    weekendPause: boolean;
    next: { days: number; bonus: number; left: number } | null;
    milestones: { days: number; bonus: number; earned: boolean }[];
    awardsEver: number;
  };
  history: { day: string; xp: number; ok: boolean }[];
  subjects: { id: string; xp: number }[];
  recent: { subject: string; mode: string; total: number; correct: number; xp: number; ts: string }[];
  game: GameSummary;
};

/** Fructus (Belohnungsspiel): alle stageXp (Standard 5000) XP gibt es Spielrunden (1 Runde = 1 Level, bis 3 Versuche). */
export type GameSummary = {
  enabled: boolean; // pro Profil ausschaltbar (Profil-Einstellungen)
  preview: boolean; // Elternprofil im Vorschau-Modus: ohne Runden und ohne Frucht-XP, eigener Spielstand
  parent: boolean; // Elternprofil (kann zwischen Vorschau und Live wählen)
  stage: number; // erreichte Stufen (XP ÷ stageXp)
  learnXp: number; // XP wie oben angezeigt (Lernen + Serien-Boni), ohne Frucht-XP
  nextAt: number; // XP für die nächsten Runden
  stageXp: number;
  roundsPerStage: number;
  rounds: number; // verfügbare Runden (ohne die laufende)
  activeLevel: number | null; // laufende Runde
  attemptsLeft: number; // Versuche der laufenden Runde
  fruitXp: number;
  unseen: number; // 0 = nichts Neues, sonst die neu erreichte Stufe (Popup)
  first: boolean; // Popup zum ersten Mal
  levelsDone: number;
  stars: number;
};

export type StudyMode = "flash" | "quiz" | "type" | "listen" | "cloze" | "grammar" | "memory" | "dictation" | "truefalse" | "order" | "match" | "classify" | "scramble" | "guess";

/** Teil eines Satzes zum Einfärben: `l` ist die richtige Kategorie oder null (nicht gefragt). */
export type Segment = { t: string; l: string | null };

export type GrammarStatus = "pending" | "generating" | "ready" | "none" | "error";

export type GrammarItem = {
  id: number;
  unit_id: number;
  topic: string;
  type: "gap" | "choice" | "question" | "order" | "classify"; // question: Frage zu einem Textausschnitt (Kontext in `hint`)
  prompt: string;
  hint: string;
  options: string[];
  answer: string;
  explanation: string;
  correct: number;
  wrong: number;
};
