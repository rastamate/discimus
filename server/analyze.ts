import type { Draft } from "../shared/types";
import { subjectOrDefault, type SubjectConfig } from "../shared/subjects";
import { analyzeParts } from "../shared/limits";
import { getSetting } from "./db";
import { complete } from "./llm";

const JSON_SHAPE = `Antworte ausschliesslich mit einem JSON-Objekt dieser Form:
{"title": string, "vocab": [{"en": string, "de": string, "example": string?}], "grammar": [{"rule": string, "examples": string[]}], "texts": [{"title": string?, "text": string}], "exercises": [{"prompt": string, "answer": string}]}`;

const COMMON = `Aufgabe: Lies alle Seiten sorgfältig und erstelle strukturierten Lernstoff als JSON.
Nur Inhalte verwenden, die auf den Seiten sichtbar sind. Nichts erfinden, nichts aus anderen Büchern ergänzen. Ist etwas unleserlich, lass es weg statt zu raten.`;

/** Prompt je Fachart. Das Lehrmittel (`book`) ist nur ein Hinweis, keine Logik. */
export function systemPrompt(cfg: SubjectConfig, book: string): string {
  const ctx = `Sekundarstufe I, 7. Klasse, Kanton Bern, Lehrplan 21, deutschsprachige Lernende`;
  const src = book ? `aus dem Lehrmittel "${book}" ` : "";
  if (cfg.kind === "foreign") {
    return `Du analysierst fotografierte Seiten ${src}für das Fach ${cfg.label} (${ctx}, Lernstufe A1/A2).
${COMMON}

Regeln:
- vocab: Wörter und Wendungen mit der Form in der Fremdsprache (en) und der deutschen Übersetzung (de). Steht die Übersetzung nicht auf der Seite, liefere eine kurze, kindgerechte deutsche Übersetzung.${cfg.lang === "en" ? ' Verben im Infinitiv mit "to ".' : ""} Einen Beispielsatz (example) NUR angeben, wenn er genau so auf den Seiten steht und das Wort enthält; sonst weglassen. Keine eigenen Beispielsätze erfinden.
- grammar: Grammatikregeln, die auf der Seite erklärt werden, kurz auf Deutsch zusammengefasst (rule). examples nur mit Sätzen, die auf der Seite stehen (sonst leere Liste).
- texts: Lese- oder Hörtexte in Originalwortlaut (text) mit optionalem Titel.
- exercises: Übungsaufgaben als Lückensätze oder Fragen. prompt enthält die Aufgabe (Lücken als "___"), answer die Lösung. Nur wenn die Lösung eindeutig ableitbar ist.
- title: kurzer Titel der Lerneinheit.

${JSON_SHAPE}`;
  }
  if (cfg.kind === "german") {
    return `Du analysierst fotografierte Seiten ${src}für das Fach Deutsch (${ctx}).
${COMMON}

Regeln:
- Schweizer Rechtschreibung: Texte und Wörter genau so übernehmen wie im Buch (kein ß, immer "ss"). Gross-/Kleinschreibung, Umlaute und Satzzeichen exakt erhalten.
- vocab: Fachbegriffe und Merkwörter, die gelernt werden sollen (z. B. "Nomen", "Akkusativ", "Wortfamilie", "Präteritum", "wörtliche Rede" oder Wörter aus Rechtschreib-Wortlisten). en = der Begriff oder das Wort genau wie im Buch; de = kurze, kindgerechte Erklärung (höchstens 12 Wörter; steht im Buch eine Erklärung, kürze sie; bei Rechtschreibwörtern der Hinweis, z. B. "Dehnungs-h"); example = ein Beispielsatz NUR wenn er genau so im Buch steht, sonst weglassen.
- grammar: Merkwissen und Regeln (Kästen wie "Merke", "Wissen"), kurz in einfachen Worten zusammengefasst (rule); examples nur mit Sätzen, die auf der Seite stehen (sonst leere Liste).
- texts: Lese- und Diktattexte im exakten Wortlaut (text) mit optionalem Titel. Keine Aufgabenstellungen als Text aufnehmen.
- exercises: Übungsaufgaben mit eindeutiger Lösung als Lückensätze (Lücke als "___") oder Fragen. prompt enthält die Aufgabe, answer die Lösung.
- title: kurzer Titel der Lerneinheit, z. B. "Die vier Fälle".

${JSON_SHAPE}`;
  }
  return `Du analysierst fotografierte Seiten ${src}für das Fach ${cfg.label} (${ctx}). Typische Themen des Fachs: ${cfg.focus}.
${COMMON}

Regeln:
- Schweizer Rechtschreibung (kein ß, immer "ss").
- vocab: Fachbegriffe, Namen, Formeln und Merkwörter, die gelernt werden sollen. en = der Begriff (oder die Formel) genau wie im Buch; de = kurze, kindgerechte Erklärung (höchstens 15 Wörter; steht im Buch eine Erklärung oder Definition, kürze sie; bei Formeln ein Satz, wann man sie braucht); example = ein Beispiel NUR wenn es genau so im Buch steht (bei Mathematik gern eine Beispielrechnung aus dem Buch), sonst weglassen.
- grammar: Merkwissen, Regeln, Zusammenfassungen und Kästen ("Merke", "Wichtig"), kurz in einfachen Worten (rule); examples nur aus dem Buch (sonst leere Liste).
- texts: Informationstexte, Quellen und Lesetexte im exakten Wortlaut (text) mit optionalem Titel. Keine Aufgabenstellungen als Text aufnehmen.
- exercises: Aufgaben mit eindeutiger Lösung (Rechenaufgaben, Lückensätze mit "___", Fragen mit kurzer Antwort). prompt enthält die Aufgabe, answer die Lösung. Nur wenn die Lösung eindeutig ist.
- title: kurzer Titel der Lerneinheit.

${JSON_SHAPE}`;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function normalizeDraft(raw: any): Draft {
  const vocab = (Array.isArray(raw?.vocab) ? raw.vocab : [])
    .map((v: any) => ({ en: str(v?.en), de: str(v?.de), example: str(v?.example) || undefined }))
    .filter((v: { en: string; de: string }) => v.en && v.de);
  const grammar = (Array.isArray(raw?.grammar) ? raw.grammar : [])
    .map((g: any) => ({
      rule: str(g?.rule),
      examples: (Array.isArray(g?.examples) ? g.examples : []).map(str).filter(Boolean),
    }))
    .filter((g: { rule: string }) => g.rule);
  const texts = (Array.isArray(raw?.texts) ? raw.texts : [])
    .map((t: any) => ({ title: str(t?.title) || undefined, text: str(t?.text) }))
    .filter((t: { text: string }) => t.text);
  const exercises = (Array.isArray(raw?.exercises) ? raw.exercises : [])
    .map((e: any) => ({ prompt: str(e?.prompt), answer: str(e?.answer) }))
    .filter((e: { prompt: string; answer: string }) => e.prompt && e.answer);
  return { title: str(raw?.title) || "Neue Lerneinheit", vocab, grammar, texts, exercises };
}

function parseJson(content: string): unknown {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(cleaned);
}

/** Einfacher Text-Aufruf mit JSON-Antwort (ohne Bilder). */
export async function chatJson(system: string, user: string, maxTokens = 8000): Promise<unknown> {
  const text = await complete(
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    { temperature: 0.4, maxTokens },
  );
  return parseJson(text);
}

type Image = { mime: string; data: Buffer };

/** Viele Seiten: in Paketen parallel analysieren und zusammenführen (ohne Doppelte). Wenige: ein Aufruf. */
export async function analyzeImages(images: Image[], subject = "english"): Promise<Draft> {
  const parts = analyzeParts(images.length);
  if (parts === 1) return analyzeBatch(images, subject);
  const size = Math.ceil(images.length / parts);
  const chunks = Array.from({ length: parts }, (_, i) => images.slice(i * size, (i + 1) * size)).filter((c) => c.length);
  const settled = await Promise.allSettled(chunks.map((c, i) => analyzeBatch(c, subject, { part: i + 1, of: chunks.length })));
  const ok = settled.filter((r): r is PromiseFulfilledResult<Draft> => r.status === "fulfilled").map((r) => r.value);
  if (!ok.length) throw (settled[0] as PromiseRejectedResult).reason;
  if (ok.length < settled.length) {
    const failed = settled.map((r, i) => (r.status === "rejected" ? i : -1)).filter((i) => i >= 0);
    const pages = failed.map((i) => `${i * size + 1}–${Math.min(images.length, (i + 1) * size)}`).join(", ");
    throw new Error(`Seiten ${pages} konnten nicht gelesen werden. Bitte nochmal versuchen.`);
  }
  return mergeDrafts(ok);
}

const key = (s: string) => s.toLowerCase().replace(/^to\s+/, "").replace(/\s+/g, " ").trim();
function mergeDrafts(drafts: Draft[]): Draft {
  const uniq = <T>(items: T[], k: (x: T) => string) => {
    const seen = new Set<string>();
    return items.filter((x) => {
      const id = key(k(x));
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };
  return {
    title: drafts.find((d) => d.title !== "Neue Lerneinheit")?.title ?? drafts[0].title,
    vocab: uniq(drafts.flatMap((d) => d.vocab), (v) => v.en),
    grammar: uniq(drafts.flatMap((d) => d.grammar), (g) => g.rule),
    texts: uniq(drafts.flatMap((d) => d.texts), (t) => t.text.slice(0, 200)),
    exercises: uniq(drafts.flatMap((d) => d.exercises), (e) => e.prompt),
  };
}

async function analyzeBatch(images: Image[], subject: string, part?: { part: number; of: number }): Promise<Draft> {
  const cfg = subjectOrDefault(subject);
  const where = part ? ` (Teil ${part.part} von ${part.of} eines Kapitels; die übrigen Seiten werden separat analysiert)` : "";
  const content: unknown[] = [
    { type: "text", text: `Analysiere diese ${images.length} Buchseite(n)${where} und erstelle den Lernstoff.` },
    ...images.map((img) => ({
      type: "image_url",
      image_url: { url: `data:${img.mime};base64,${img.data.toString("base64")}`, detail: "high" },
    })),
  ];
  const text = await complete(
    [
      { role: "system", content: systemPrompt(cfg, getSetting(`book_${subject}`) ?? cfg.defaultBook) },
      { role: "user", content },
    ],
    { vision: true, temperature: 0.2, maxTokens: 16000 },
  );
  return normalizeDraft(parseJson(text));
}
