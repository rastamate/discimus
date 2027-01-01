import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { spawn } from "node:child_process";
import { db, DATA_DIR, getSetting, setSetting } from "./db";
import { subjectConfig, type Lang } from "../shared/subjects";
import { splitSentences, dictationSpoken } from "../shared/sentences";

// Sprachausgabe: Englisch mit Kokoro (lokal, ONNX, in einem Worker-Thread), Deutsch mit Piper (lokales Programm,
// eigener Prozess). Beides blockiert den Hauptthread nicht.
const KOKORO_DIR = process.env.KOKORO_DIR ?? "/opt/kokoro";
const PIPER_BIN = process.env.PIPER_BIN ?? "/opt/piper/piper";
const VOICE_DIR = process.env.VOICE_DIR ?? "/opt/voices";
const CACHE = path.join(DATA_DIR, "tts");
fs.mkdirSync(CACHE, { recursive: true });

export type Country = "gb" | "us" | "sct" | "de" | "fr" | "it";
export type Engine = "kokoro" | "piper";
export type Voice = { id: string; label: string; desc: string; country: Country; lang: Lang; engine: Engine };

export const VOICES: Voice[] = [
  { id: "kokoro:af_heart", label: "Heart", desc: "Weiblich · amerikanisch · beste Qualität", country: "us", lang: "en", engine: "kokoro" },
  { id: "kokoro:af_bella", label: "Bella", desc: "Weiblich · amerikanisch · sehr gut", country: "us", lang: "en", engine: "kokoro" },
  { id: "kokoro:am_fenrir", label: "Fenrir", desc: "Männlich · amerikanisch", country: "us", lang: "en", engine: "kokoro" },
  { id: "kokoro:bf_emma", label: "Emma", desc: "Weiblich · britisch · gut", country: "gb", lang: "en", engine: "kokoro" },
  { id: "kokoro:bf_isabella", label: "Isabella", desc: "Weiblich · britisch", country: "gb", lang: "en", engine: "kokoro" },
  { id: "kokoro:bm_fable", label: "Fable", desc: "Männlich · britisch", country: "gb", lang: "en", engine: "kokoro" },
  // Deutsch (Hochdeutsch aus Deutschland; Piper)
  { id: "piper:de_DE-thorsten-medium", label: "Thorsten", desc: "Männlich · beste deutsche Qualität", country: "de", lang: "de", engine: "piper" },
  { id: "piper:de_DE-kerstin-low", label: "Kerstin", desc: "Weiblich · einfache Qualität", country: "de", lang: "de", engine: "piper" },
  // Französisch und Italienisch (Piper)
  { id: "piper:fr_FR-siwis-medium", label: "Siwis", desc: "Weiblich · französisch", country: "fr", lang: "fr", engine: "piper" },
  { id: "piper:it_IT-paola-medium", label: "Paola", desc: "Weiblich · italienisch", country: "it", lang: "it", engine: "piper" },
  { id: "piper:it_IT-riccardo-x_low", label: "Riccardo", desc: "Männlich · italienisch · einfache Qualität", country: "it", lang: "it", engine: "piper" },
];
export const DEFAULT_VOICES: Record<Lang, string> = {
  en: "kokoro:af_heart",
  de: "piper:de_DE-thorsten-medium",
  fr: "piper:fr_FR-siwis-medium",
  it: "piper:it_IT-paola-medium",
};
export const SAMPLES: Record<Lang, string> = {
  en: "Hello! I like learning English and I practise every day.",
  de: "Guten Tag! Ich lerne gerne Deutsch und schreibe heute ein Diktat.",
  fr: "Bonjour ! J'aime apprendre le français et je m'entraîne chaque jour.",
  it: "Ciao! Mi piace imparare l'italiano e mi alleno ogni giorno.",
};
export const SAMPLE_TEXT = SAMPLES.en;

const voiceOf = (id: string) => VOICES.find((v) => v.id === id);
export const isVoice = (v: string) => !!voiceOf(v);
export const langOf = (voice: string): Lang => voiceOf(voice)?.lang ?? "en";
const piperModel = (voice: string) => path.join(VOICE_DIR, `${voice.slice("piper:".length)}.onnx`);
export const voiceAvailable = (v: string) => {
  const voice = voiceOf(v);
  if (!voice) return false;
  return voice.engine === "kokoro"
    ? fs.existsSync(path.join(KOKORO_DIR, "onnx", "model_quantized.onnx"))
    : fs.existsSync(PIPER_BIN) && fs.existsSync(piperModel(v));
};

// Stimme und Tempo gelten pro Profil (Schlüssel mit „_u<id>“); ohne Profilwert gilt der frühere globale Wert, dann der Standard.
const settingKey = (lang: Lang, userId?: number) => (lang === "en" ? "voice" : `voice_${lang}`) + (userId ? `_u${userId}` : "");
const validFor = (v: string | undefined, lang: Lang) => (v && voiceOf(v)?.lang === lang ? v : undefined);
export const currentVoice = (lang: Lang = "en", userId?: number) =>
  (userId ? validFor(getSetting(settingKey(lang, userId)), lang) : undefined) ?? validFor(getSetting(settingKey(lang)), lang) ?? DEFAULT_VOICES[lang]; // entfernte/ungültige Stimmen fallen zurück
export function setVoice(id: string, userId?: number) {
  const v = voiceOf(id);
  if (v) setSetting(settingKey(v.lang, userId), id);
}
export const ttsAvailable = () => voiceAvailable(currentVoice("en"));
export function currentSlow(userId?: number): boolean {
  const own = userId ? getSetting(`slow_u${userId}`) : undefined;
  return (own ?? getSetting("slow")) === "1";
}
export const setSlow = (slow: boolean, userId?: number) => setSetting(userId ? `slow_u${userId}` : "slow", slow ? "1" : "0");
export const LANGS: Lang[] = ["en", "de", "fr", "it"];
/** Alle Profile mit ihren Stimmen und ihrem Tempo (für Vorab-Erzeugung und Profil-Einstellungen). */
export const userVoices = (userId: number) => ({ voices: Object.fromEntries(LANGS.map((l) => [l, currentVoice(l, userId)])) as Record<Lang, string>, slow: currentSlow(userId) });

/** Tempostufe: 0 normal, 1 langsam, 2 sehr langsam, 3 Diktiertempo (true/false = 1/0 für den Schalter „Langsamer sprechen“). */
export type Speed = number | boolean;
export const speedLevel = (s: Speed) => Math.max(0, Math.min(3, typeof s === "number" ? Math.round(s) : s ? 1 : 0));
const kokoroSpeed = (s: Speed) => [0.95, 0.7, 0.55, 0.45][speedLevel(s)];
const lengthScale = (s: Speed) => [1.05, 1.4, 1.8, 2.3][speedLevel(s)];

// Dateiname enthält Stimme und Tempo, damit Verwaistes erkennbar und aufräumbar ist
const prefix = (voice: string, slow: Speed) => `${voice.replace(/[^a-z0-9_]/gi, "_")}__${["n", "s", "s2", "s3"][speedLevel(slow)]}__`;
const file = (text: string, voice: string, slow: Speed) =>
  path.join(CACHE, prefix(voice, slow) + createHash("sha1").update(text).digest("hex") + ".wav");

/** Beim Start: Audio von entfernten Stimmen oder im alten Namensformat löschen. */
export function purgeOrphans() {
  const valid = VOICES.flatMap((v) => [0, 1, 2, 3].map((l) => prefix(v.id, l)));
  let n = 0;
  for (const f of fs.readdirSync(CACHE)) {
    if (f.endsWith(".part") || !valid.some((p) => f.startsWith(p))) {
      fs.rmSync(path.join(CACHE, f), { force: true });
      n++;
    }
  }
  if (n) console.log(`TTS-Cache: ${n} verwaiste Dateien gelöscht`);
}

/** Piper als eigener Prozess (blockiert den Hauptthread nicht). */
function runPiper(text: string, out: string, voice: string, slow: Speed): Promise<void> {
  return new Promise((resolve, reject) => {
    const tmp = out + ".part";
    const p = spawn(PIPER_BIN, ["--model", piperModel(voice), "--output_file", tmp, "--length_scale", String(lengthScale(slow))], { stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => {
      if (code === 0 && fs.existsSync(tmp)) {
        fs.renameSync(tmp, out);
        resolve();
      } else {
        fs.rmSync(tmp, { force: true });
        reject(new Error(`piper exit ${code}: ${err.slice(-200)}`));
      }
    });
    p.stdin.end(text + "\n");
  });
}

// ---- Kokoro: läuft in einem Worker-Thread (siehe kokoro-worker.ts), damit der Hauptthread frei bleibt ----
type Reply = { id: number; ok: true; audio: Float32Array; rate: number } | { id: number; ok: false; error: string };
let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { resolve: (r: { audio: Float32Array; rate: number }) => void; reject: (e: Error) => void }>();

function failAll(e: Error) {
  for (const w of waiting.values()) w.reject(e);
  waiting.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  const file = process.env.KOKORO_WORKER ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "kokoro-worker.js");
  const w = new Worker(file, { env: process.env });
  w.on("message", (m: Reply) => {
    const h = waiting.get(m.id);
    if (!h) return;
    waiting.delete(m.id);
    if (m.ok) h.resolve({ audio: m.audio, rate: m.rate });
    else h.reject(new Error(m.error));
  });
  w.on("error", (e) => {
    failAll(e instanceof Error ? e : new Error(String(e)));
    worker = null;
  });
  w.on("exit", () => {
    failAll(new Error("Kokoro-Worker beendet"));
    worker = null;
  });
  worker = w;
  return w;
}

function generate(text: string, voice: string, speed: number): Promise<{ audio: Float32Array; rate: number }> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    getWorker().postMessage({ id, text, voice, speed });
  });
}

/** 16-Bit-PCM-WAV (Float-WAV spielt nicht jeder Browser ab). */
function wavPcm16(samples: Float32Array, rate: number): Buffer {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return buf;
}

async function runKokoro(text: string, out: string, voice: string, slow: Speed) {
  const r = await generate(text, voice.slice("kokoro:".length), kokoroSpeed(slow));
  const tmp = out + ".part";
  fs.writeFileSync(tmp, wavPcm16(r.audio, r.rate));
  fs.renameSync(tmp, out);
}

// ---- Warteschlange: Jobs nacheinander (CPU schonen). Anfragen aus der App haben Vorrang vor dem Vorab-Erzeugen. ----
type Job = { out: string; start: () => Promise<void>; resolve: (p: string) => void; reject: (e: unknown) => void; high: boolean };
const highQ: Job[] = [];
const lowQ: Job[] = [];
const inflight = new Map<string, { job: Job; promise: Promise<string> }>();
let busy = false;

function pump() {
  if (busy) return;
  const job = highQ.shift() ?? lowQ.shift();
  if (!job) return;
  busy = true;
  (fs.existsSync(job.out) ? Promise.resolve() : job.start())
    .then(() => job.resolve(job.out), job.reject)
    .finally(() => {
      busy = false;
      inflight.delete(job.out);
      pump();
    });
}

/** Wartende Hintergrundjobs verwerfen (z. B. nach Stimmenwechsel); ein laufender Job darf zu Ende laufen. */
function dropBackground() {
  for (const job of lowQ.splice(0)) {
    inflight.delete(job.out);
    job.reject(new Error("verworfen"));
  }
}

/** Anzahl noch ausstehender Hintergrundjobs (für die Anzeige in den Einstellungen). */
export const ttsPending = () => lowQ.length + (busy && !highQ.length ? 1 : 0);

/** Liefert den Pfad zur WAV-Datei (aus dem Cache oder frisch erzeugt). `background`: niedrige Priorität. */
export function synthesize(raw: string, voice = currentVoice("en"), slow: Speed = currentSlow(), background = false): Promise<string> {
  const text = raw.replace(/\s+/g, " ").trim();
  const out = file(text, voice, slow);
  if (fs.existsSync(out)) return Promise.resolve(out);
  const existing = inflight.get(out);
  if (existing) {
    // Ein wartender Hintergrundjob wird hochgestuft, sobald ihn jemand wirklich braucht
    if (!background && !existing.job.high) {
      const i = lowQ.indexOf(existing.job);
      if (i >= 0) {
        lowQ.splice(i, 1);
        existing.job.high = true;
        highQ.push(existing.job);
      }
    }
    return existing.promise;
  }
  let job!: Job;
  const promise = new Promise<string>((resolve, reject) => {
    job = {
      out,
      high: !background,
      resolve,
      reject,
      start: () => (voiceOf(voice)?.engine === "piper" ? runPiper(text, out, voice, slow) : runKokoro(text, out, voice, slow)),
    };
  });
  inflight.set(out, { job, promise });
  (background ? lowQ : highQ).push(job);
  promise.catch(() => {});
  pump();
  return promise;
}

type Spoken = { text: string; lang: Lang; levels?: number[] };

/**
 * Alles, was in der App vorgelesen wird, mit Sprache (nach Fach):
 * - Fremdsprachen: Wörter (englisch ohne „to“) und Lesetexte
 * - Deutsch: Begriffe, Lesetexte, ganze Diktat-Texte und alle Diktat-Sätze mit gesprochenen Satzzeichen in allen vier Tempi
 * - Sachfächer: Begriffe und Lesetexte (sofern das Fach Sprachausgabe hat)
 */
export function spokenTexts(): Spoken[] {
  const out = new Map<string, Spoken>();
  const add = (text: string, lang: Lang, levels?: number[]) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (t && t.length <= 2000) out.set(`${lang}|${t}`, { text: t, lang, levels });
  };
  const units = db.prepare(`SELECT id, subject, texts FROM units ORDER BY id`).all() as { id: number; subject: string; texts: string }[];
  const cards = db.prepare(`SELECT en, example FROM cards WHERE unit_id = ? ORDER BY id`);
  for (const u of units) {
    const cfg = subjectConfig(u.subject);
    if (!cfg || !cfg.speech) continue;
    const lang = cfg.lang;
    const texts = (JSON.parse(u.texts) as { text: string }[]).map((t) => t.text);
    const rows = cards.all(u.id) as { en: string; example: string | null }[];
    for (const c of rows) add(lang === "en" ? c.en.replace(/^to\s+/i, "") : c.en, lang);
    for (const t of texts) add(t, lang);
    if (cfg.kind === "german") {
      for (const t of texts) for (const sent of splitSentences(t)) add(dictationSpoken(sent), lang, [0, 1, 2, 3]);
      for (const c of rows) for (const sent of splitSentences(c.example ?? "")) add(dictationSpoken(sent), lang, [0, 1, 2, 3]);
    }
  }
  return [...out.values()];
}

/**
 * Vorab-Erzeugung im Hintergrund für die aktuellen Stimmen und das aktuelle Tempo: Beispielsatz für „Probehören“
 * und alles, was in der App vorgelesen wird. Bereits Vorhandenes wird übersprungen.
 * Aufruf bei: neuer/ergänzter Einheit, Stimmen- oder Tempowechsel, Serverstart.
 */
export function prewarmAll() {
  // Stimmen und Tempi aller Profile (ohne Doppelte); ohne Profile der globale Wert
  const ids = (db.prepare(`SELECT id FROM users ORDER BY is_parent, id`).all() as { id: number }[]).map((u) => u.id);
  const configs = ids.length ? ids.map(userVoices) : [{ voices: Object.fromEntries(LANGS.map((l) => [l, currentVoice(l)])) as Record<Lang, string>, slow: currentSlow() }];
  for (const slow of new Set(configs.map((c) => c.slow)))
    for (const v of VOICES) if (voiceAvailable(v.id)) synthesize(SAMPLES[v.lang], v.id, slow, true).catch(() => {}); // „Probehören“ zuerst (kurz)
  const seen = new Set<string>();
  for (const s of spokenTexts()) {
    for (const c of configs) {
      const voice = c.voices[s.lang];
      if (!voiceAvailable(voice)) continue;
      for (const level of s.levels ?? [speedLevel(c.slow)]) {
        const k = `${voice}|${level}|${s.text}`;
        if (seen.has(k)) continue;
        seen.add(k);
        synthesize(s.text, voice, level, true).catch(() => {});
      }
    }
  }
}

/** Nach Stimmen-/Tempowechsel: Altes verwerfen und neu vorbereiten. */
export function restartPrewarm() {
  dropBackground();
  prewarmAll();
}
