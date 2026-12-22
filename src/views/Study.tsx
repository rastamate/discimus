import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { fold, matches, matchesMath, matchesStrict, modeLabel, shuffle, speak, wordGameTerm } from "../util";
import { Dictation } from "./Dictation";
import { Match } from "./Match";
import { Ic } from "../icons";
import { Memory } from "./Memory";
import { subjectOrDefault, type SubjectConfig } from "../../shared/subjects";
import type { Card, GrammarItem, Segment, StudyMode } from "../../shared/types";

export type Q = {
  ref?: { kind: "card" | "grammar"; id: number }; // Diktat hat keine Karte
  example?: string;
  explain?: string;
  topic?: string;
  kind: "flip" | "choice" | "text" | "order" | "scramble" | "guess" | "classify";
  letters?: string[];
  segments?: Segment[];
  labels?: string[];
  label: string;
  prompt: string;
  hint?: string;
  context?: string; // Textausschnitt bei Fragen zum Text
  speak?: string;
  autoSpeak?: boolean;
  options?: string[];
  answer: string;
};

const MAX = 15;
const GRAMMAR_MAX = 12;
const MAX_MISS = 6;
const LABEL_COLORS = ["#ef5a33", "#14a394", "#8b6cf0", "#e0a100", "#4f9dff"];
const bare = (en: string) => en.replace(/^to\s+/i, "").trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function buildQuestions(mode: StudyMode, all: Card[], cfg: SubjectConfig, keepOrder = false): Q[] {
  const de = cfg.kind !== "foreign";
  const sp = (t: string) => (cfg.speech ? t : undefined);
  let pool = keepOrder ? [...all] : shuffle(all); // „Heute dran“ kommt schon nach Frist sortiert vom Server
  if (mode === "cloze") {
    pool = pool.filter((c) => c.example && new RegExp(`\\b${escapeRe(bare(c.en))}\\b`, "i").test(c.example));
  }
  if (mode === "scramble") pool = pool.filter((c) => { const w = wordGameTerm(c.en); return !!w && !w.includes(" "); });
  if (mode === "guess") pool = pool.filter((c) => wordGameTerm(c.en));
  pool = pool.slice(0, MAX);
  if (keepOrder) pool = shuffle(pool); // innerhalb der Runde mischen

  return pool.map((card): Q => {
    const ref = { kind: "card" as const, id: card.id };
    const example = card.example ?? undefined;
    switch (mode) {
      case "flash":
        return { ref, example, kind: "flip", label: cfg.frontLabel, prompt: card.en, speak: sp(card.en), hint: card.example ?? undefined, answer: card.de };
      case "quiz": {
        const toBack = Math.random() < 0.5;
        const answer = toBack ? card.de : card.en;
        const others = shuffle(all.filter((c) => c.id !== card.id).map((c) => (toBack ? c.de : c.en)).filter((t) => t !== answer));
        const options = shuffle([answer, ...Array.from(new Set(others)).slice(0, 3)]);
        const label = de
          ? toBack ? "Was bedeutet der Begriff?" : "Welcher Begriff ist gemeint?"
          : toBack ? "Was heisst das auf Deutsch?" : `Wie heisst das auf ${cfg.langName}?`;
        return { ref, example, kind: "choice", label, prompt: toBack ? card.en : card.de, speak: toBack ? sp(card.en) : undefined, options, answer };
      }
      case "type":
        return {
          ref, example, kind: "text",
          label: de ? "Welcher Begriff ist gemeint? Schreibe ihn." : `Schreibe auf ${cfg.langName}`,
          prompt: card.de, answer: card.en,
        };
      case "listen":
        return { ref, example, kind: "text", label: "Höre zu und schreibe das Wort", prompt: "🔊", speak: card.en, autoSpeak: true, hint: card.de, answer: card.en };
      case "cloze": {
        const word = bare(card.en);
        const re = new RegExp(`\\b${escapeRe(word)}\\b`, "i");
        return { ref, example, kind: "text", label: "Ergänze das fehlende Wort", prompt: card.example!.replace(re, "_____"), hint: card.de, answer: word };
      }
      case "scramble": {
        const w = wordGameTerm(card.en)!;
        let letters = shuffle([...w]);
        for (let k = 0; k < 6 && letters.join("") === w; k++) letters = shuffle([...w]);
        return { ref, example, kind: "scramble", label: "Bringe die Buchstaben in die richtige Reihenfolge", prompt: card.de, letters, speak: sp(w), answer: w };
      }
      case "guess":
        return { ref, example, kind: "guess", label: "Errate das Wort", prompt: card.de, answer: wordGameTerm(card.en)!, speak: sp(wordGameTerm(card.en)!) };
      default:
        throw new Error(`Unbekannter Modus: ${mode}`);
    }
  });
}

const isTrueFalse = (g: GrammarItem) => g.type === "choice" && g.options.length === 2 && g.options.includes("Richtig") && g.options.includes("Falsch");

function buildGrammar(items: GrammarItem[], cfg: SubjectConfig, mode: StudyMode): Q[] {
  const de = cfg.kind !== "foreign";
  const wanted = mode === "truefalse" ? items.filter(isTrueFalse) : mode === "order" ? items.filter((g) => g.type === "order") : mode === "classify" ? items.filter((g) => g.type === "classify") : items;
  // Schwächere Aufgaben (mehr Fehler) bevorzugen, sonst zufällig
  const pool = shuffle(wanted)
    .sort((a, b) => b.wrong - b.correct - (a.wrong - a.correct) + (Math.random() - 0.5) * 2)
    .slice(0, GRAMMAR_MAX);
  return shuffle(pool).map((g): Q => {
    const base = { ref: { kind: "grammar" as const, id: g.id }, topic: g.topic, explain: g.explanation || undefined, prompt: g.prompt, answer: g.answer };
    if (g.type === "classify") {
      let segments: Segment[] = [];
      try { segments = JSON.parse(g.answer) as Segment[]; } catch { /* kaputte Aufgabe: leer */ }
      return { ...base, kind: "classify", label: "Färbe den Satz ein", segments, labels: g.options, answer: g.answer };
    }
    if (g.type === "order") {
      return { ...base, kind: "order", label: "Bringe die Einträge in die richtige Reihenfolge", options: ((o) => { let x = shuffle(o); for (let k = 0; k < 6 && x.join("|") === o.join("|"); k++) x = shuffle(o); return x; })(g.options), answer: g.options.join(" | ") };
    }
    if (isTrueFalse(g)) {
      return { ...base, kind: "choice", label: "Stimmt die Aussage?", options: ["Richtig", "Falsch"] };
    }
    const choice = g.type === "choice" || g.type === "question";
    const label =
      g.type === "question"
        ? "Lies den Ausschnitt und beantworte die Frage"
        : g.type === "choice"
          ? de ? "Wähle die richtige Lösung" : "Wähle die richtige Form"
          : de ? "Ergänze die Lücke" : "Setze die richtige Form ein";
    return {
      ...base,
      kind: choice ? "choice" : "text",
      label,
      context: g.type === "question" ? g.hint : undefined,
      hint: g.type === "question" ? undefined : g.hint || undefined,
      options: choice ? shuffle(g.options) : undefined,
    };
  });
}

const GRAMMAR_MODES: StudyMode[] = ["grammar", "truefalse", "order", "classify"];

export function Study({ subject, mode, unitId, scope, topic }: { subject: string; mode: StudyMode; unitId: number | null; scope?: "due" | "weak"; topic?: string | null }) {
  const cfg = subjectOrDefault(subject);
  const [data, setData] = useState<Card[] | GrammarItem[] | null>(null);
  const [err, setErr] = useState("");
  const isExercise = GRAMMAR_MODES.includes(mode);

  useEffect(() => {
    if (mode === "dictation") return;
    const load: Promise<Card[] | GrammarItem[]> = isExercise
      ? api.grammar(subject, { unit: unitId ?? undefined, topic: topic ?? undefined })
      : api.cards(subject, { unit: unitId ?? undefined, scope });
    load.then(setData).catch((e) => setErr(e.message));
  }, [subject, unitId, scope, mode, topic]); // eslint-disable-line

  const questions = useMemo(() => {
    if (!data || mode === "memory" || mode === "match" || mode === "dictation") return [];
    if (isExercise) return buildGrammar(data as GrammarItem[], cfg, mode);
    return buildQuestions(mode, data as Card[], cfg, scope === "due");
  }, [data, mode, scope, cfg]); // eslint-disable-line

  const back = unitId ? `#/${subject}/unit/${unitId}` : `#/${subject}`;
  if (mode === "dictation") return unitId ? <Dictation subject={subject} unitId={unitId} back={back} /> : <p className="error">Das Diktat gehört zu einer Einheit.</p>;

  if (err) return <p className="error">{err}</p>;
  if (!data) return <p className="muted">Lädt …</p>;

  if (mode === "memory") return <Memory subject={subject} unitId={unitId} cards={data as Card[]} back={back} />;
  if (mode === "match") return <Match subject={subject} unitId={unitId} cards={data as Card[]} back={back} />;
  if (questions.length === 0)
    return (
      <div className="card empty">
        <p>{scope === "due" ? "Heute ist nichts dran. Gut gemacht!" : "Dafür gibt es noch kein Material."}</p>
        <a className="btn primary" href={back}>Zurück</a>
      </div>
    );

  return <Session subject={subject} cfg={cfg} mode={mode} unitId={unitId} questions={questions} back={back} />;
}

export function Session({ subject, cfg, mode, unitId, questions, back }: { subject: string; cfg: SubjectConfig; mode: StudyMode; unitId: number | null; questions: Q[]; back: string }) {
  const [i, setI] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; given?: string } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [score, setScore] = useState({ correct: 0, xp: 0 });
  const [bonus, setBonus] = useState(0);
  const [built, setBuilt] = useState<number[]>([]);
  const [guessed, setGuessed] = useState<string[]>([]);
  const [assign, setAssign] = useState<Record<number, string>>({});
  const [active, setActive] = useState<string | null>(null);
  const [orderList, setOrderList] = useState<string[]>(questions[0]?.kind === "order" ? questions[0].options ?? [] : []);
  const [dragRow, setDragRow] = useState<number | null>(null);
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const saved = useRef(false);
  const q = questions[i];
  const done = i >= questions.length;
  const say = (t: string) => speak(t, false, { lang: cfg.lang });
  const check = (given: string, expected: string) =>
    cfg.strict ? matchesStrict(given, expected) : cfg.id === "math" ? matchesMath(given, expected) : matches(given, expected);

  useEffect(() => {
    if (!done && q.autoSpeak) say(q.speak!);
  }, [i]); // eslint-disable-line

  // Das Feld ist beim Prüfen gesperrt (verliert den Fokus): nach jeder neuen Frage wieder in die Eingabe springen
  const inputRef = useRef<HTMLInputElement>(null);

  // Reihenfolge: Liste pro Frage neu setzen
  useEffect(() => {
    if (!done && q.kind === "order") setOrderList(q.options ?? []);
  }, [i]); // eslint-disable-line

  // Wörter-Raten: Tastatur
  const wordLetters = q?.kind === "guess" ? new Set([...q.answer].map(fold).filter((c) => /[A-Z]/.test(c))) : null;
  const misses = wordLetters ? guessed.filter((g) => !wordLetters.has(g)).length : 0;
  const revealed = wordLetters ? [...wordLetters].every((c) => guessed.includes(c)) : false;
  const guessKey = (k: string) => {
    if (!q || q.kind !== "guess" || result || guessed.includes(k)) return;
    const next = [...guessed, k];
    setGuessed(next);
    const wrong = next.filter((g) => !wordLetters!.has(g)).length;
    if ([...wordLetters!].every((c) => next.includes(c))) answer(true, q.answer);
    else if (wrong >= MAX_MISS) answer(false, q.answer);
  };
  useEffect(() => {
    if (!q || q.kind !== "guess" || result) return;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = fold(e.key);
      if (e.key.length === 1 && /^[A-Z]$/.test(k)) guessKey(k);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }); // eslint-disable-line

  // Reihenfolge: Ziehen (Zeiger) und Verschieben per Pfeilen
  const moveRow = (from: number, to: number) =>
    setOrderList((l) => {
      if (to < 0 || to >= l.length) return l;
      const c = [...l];
      c.splice(to, 0, c.splice(from, 1)[0]);
      return c;
    });
  useEffect(() => {
    if (dragRow === null) return;
    let cur = dragRow;
    const move = (e: PointerEvent) => {
      const idx = rows.current.findIndex((r) => r && e.clientY < r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2);
      const to = idx === -1 ? rows.current.length - 1 : Math.max(0, idx > cur ? idx - 1 : idx);
      if (to !== cur) {
        moveRow(cur, to);
        cur = to;
        setDragRow(to);
      }
    };
    const up = () => setDragRow(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragRow !== null]); // eslint-disable-line
  useEffect(() => {
    if (!done && q.kind === "text" && !result) inputRef.current?.focus();
  }, [i, result]); // eslint-disable-line

  useEffect(() => {
    if (!done || saved.current) return;
    saved.current = true;
    api.session(subject, { mode, unitId, total: questions.length, correct: score.correct, xp: score.xp }).then((r) => setBonus(r.bonus)).catch(() => {});
  }, [done]); // eslint-disable-line

  function answer(ok: boolean, given?: string) {
    setResult({ ok, given });
    const r = q.ref!;
    (r.kind === "grammar" ? api.grammarReview(r.id, ok) : api.review(r.id, ok, mode)).then((x) => setScore((s) => ({ correct: s.correct + (ok ? 1 : 0), xp: s.xp + x.xp }))).catch(() => {});
  }

  function next() {
    setResult(null);
    setFlipped(false);
    setText("");
    setPicked([]);
    setBuilt([]);
    setGuessed([]);
    setAssign({});
    setActive(null);
    setI((n) => n + 1);
  }

  function pick(o: string) {
    if (result || picked.includes(o)) return;
    const now = [...picked, o];
    setPicked(now);
    if (now.length === q.options!.length) answer(now.join(" | ") === q.answer, now.join(" | "));
  }

  if (done) {
    const pct = Math.round((score.correct / questions.length) * 100);
    return (
      <div className="card result">
        <span className="tile big" style={{ ["--c" as string]: pct >= 80 ? "#e0a100" : pct >= 50 ? "#14a394" : "#4f9dff" }}>
          <Ic name={pct >= 80 ? "trophy" : pct >= 50 ? "star" : "flame"} size={34} />
        </span>
        <h1>{pct >= 80 ? "Stark!" : pct >= 50 ? "Gut gemacht" : "Dranbleiben"}</h1>
        <p className="big">{score.correct} / {questions.length}</p>
        <p className="muted">+{score.xp + bonus} XP{bonus ? ` (inkl. ${bonus} Bonus)` : ""}</p>
        <div className="row gap center">
          <a className="btn" href={back}>Fertig</a>
          <button className="btn primary" onClick={() => location.reload()}>Nochmal</button>
        </div>
      </div>
    );
  }

  const title = mode === "grammar" ? cfg.exercisesLabel : modeLabel[mode];
  const exercise = GRAMMAR_MODES.includes(mode);

  return (
    <div className="study">
      <div className="study-top">
        <a className="back" href={back}><Ic name="x" size={16} /> Beenden</a>
        <span className="muted">{title} · {i + 1}/{questions.length}</span>
      </div>
      <div className="bar"><div style={{ width: `${(i / questions.length) * 100}%` }} /></div>

      <div className={"card q" + (q.kind === "flip" ? " flipmode" : "")}>
        {q.kind !== "flip" && (
          <>
            {q.topic && <span className="topic-chip">{q.topic}</span>}
            <p className="q-label">{q.label}</p>
            {q.context && <blockquote className="context">{q.context}</blockquote>}
            <div className={"q-prompt" + (exercise ? " sentence" : "")}>
              {q.prompt === "🔊" ? <Ic name="headphones" size={54} /> : q.prompt}
              {q.speak && (
                <button className="speak big" aria-label="Anhören" onClick={() => say(q.speak!)}>
                  <Ic name="volume" size={26} />
                </button>
              )}
            </div>
            {q.hint && mode === "cloze" && <p className="muted">Hinweis: {q.hint}</p>}
            {q.hint && exercise && <p className="muted gram-hint">{q.hint}</p>}
          </>
        )}

        {q.kind === "flip" && (
          <>
            <div
              className={"flipcard" + (flipped ? " flipped" : "")}
              role="button"
              tabIndex={0}
              aria-label="Karte umdrehen"
              onClick={() => setFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  setFlipped((f) => !f);
                }
              }}
            >
              <div className="flip-inner">
                <div className="face front">
                  <p className="q-label">{cfg.frontLabel}</p>
                  <div className="q-prompt">
                    {q.prompt}
                    {q.speak && (
                      <button
                        className="speak big"
                        aria-label="Anhören"
                        onClick={(e) => {
                          e.stopPropagation();
                          say(q.speak!);
                        }}
                      >
                        <Ic name="volume" size={26} />
                      </button>
                    )}
                  </div>
                  <p className="tap-hint"><Ic name="refresh" size={15} /> Tippen zum Umdrehen</p>
                </div>
                <div className="face back">
                  <p className="q-label">{cfg.backLabel}</p>
                  <div className="reveal">{q.answer}</div>
                  {q.hint && <p className="muted flip-example">{q.hint}</p>}
                  <p className="tap-hint"><Ic name="refresh" size={15} /> Zurückdrehen</p>
                </div>
              </div>
            </div>
            {flipped && !result && (
              <div className="row gap rate">
                <button className="btn wide" onClick={() => answer(false)}>Nochmal</button>
                <button className="btn primary wide" onClick={() => answer(true)}>Gewusst</button>
              </div>
            )}
            {result && <button className="btn primary wide" onClick={next} autoFocus>Weiter</button>}
            {i === 0 && !result && (
              <p className="muted small" style={{ textAlign: "center" }}>
                Karteikarten sind zum Üben – XP gibt’s vor allem bei Multiple Choice, Tippen und Diktat.
              </p>
            )}
          </>
        )}

        {q.kind === "choice" && (
          <div className={"options" + (q.options!.length === 2 && q.options!.includes("Richtig") ? " tf" : "")}>
            {q.options!.map((o) => {
              const state = result ? (o === q.answer ? "right" : o === result.given ? "wrong" : "") : "";
              return (
                <button key={o} className={"option " + state} disabled={!!result} onClick={() => answer(o === q.answer, o)}>
                  {o}
                </button>
              );
            })}
          </div>
        )}

        {q.kind === "order" && (
          <>
            <p className="muted small">Ziehe die Einträge am Griff in die richtige Reihenfolge, oder nutze die Pfeile.</p>
            <ol className={"sortlist" + (subject === "rzg" ? " timeline" : "")}>
              {orderList.map((o, n) => (
                <li key={o} ref={(el) => { rows.current[n] = el; }} className={"sortrow" + (dragRow === n ? " drag" : "")}>
                  <span className="sort-no">{n + 1}</span>
                  <span className="sort-text">{o}</span>
                  {!result && (
                    <span className="sort-ctl">
                      <button type="button" aria-label="Nach oben" disabled={n === 0} onClick={() => moveRow(n, n - 1)}><Ic name="back" size={14} /></button>
                      <button type="button" aria-label="Nach unten" disabled={n === orderList.length - 1} onClick={() => moveRow(n, n + 1)} style={{ transform: "rotate(180deg)" }}><Ic name="back" size={14} /></button>
                      <span className="sort-handle" onPointerDown={(e) => { e.preventDefault(); setDragRow(n); }} title="Ziehen">⠿</span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
            {!result && <button className="btn primary wide" onClick={() => answer(orderList.join(" | ") === q.answer, orderList.join(" | "))}>Prüfen</button>}
          </>
        )}

        {q.kind === "scramble" && (
          <>
            <div className="scr-word" aria-live="polite">
              {q.letters!.map((_, n) => <span key={n} className={"scr-slot" + (built[n] !== undefined ? " on" : "")}>{built[n] !== undefined ? q.letters![built[n]] : ""}</span>)}
            </div>
            <div className="scr-tiles">
              {q.letters!.map((c, n) => (
                <button key={n} className="scr-tile" disabled={!!result || built.includes(n)} onClick={() => {
                  const nb = [...built, n];
                  setBuilt(nb);
                  if (nb.length === q.letters!.length) { const w = nb.map((x) => q.letters![x]).join(""); answer(check(w, q.answer), w); }
                }}>{c}</button>
              ))}
            </div>
            {!result && built.length > 0 && <button className="btn small" onClick={() => setBuilt((b) => b.slice(0, -1))}><Ic name="back" size={15} /> Zurück</button>}
          </>
        )}

        {q.kind === "guess" && (
          <>
            <div className="hearts" aria-label={`${MAX_MISS - misses} Leben übrig`}>
              {Array.from({ length: MAX_MISS }, (_, n) => <span key={n} className={n < MAX_MISS - misses ? "on" : ""}><Ic name="heart" size={22} /></span>)}
            </div>
            <div className="guess-word">
              {[...q.answer].map((ch, n) => {
                const letter = /\p{L}/u.test(ch);
                const shown = !letter || guessed.includes(fold(ch)) || !!result;
                return <span key={n} className={"guess-ch" + (letter ? "" : " sep") + (result && letter && !guessed.includes(fold(ch)) ? " miss" : "")}>{shown ? ch : ""}</span>;
              })}
            </div>
            <div className="keyboard">
              {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((k) => (
                <button key={k} disabled={!!result || guessed.includes(k)} className={guessed.includes(k) ? (wordLetters!.has(k) ? "hit" : "miss") : ""} onClick={() => guessKey(k)}>{k}</button>
              ))}
            </div>
          </>
        )}

        {q.kind === "classify" && (
          <>
            <p className="muted small">Wähle unten eine Farbe und tippe dann die Satzteile an, die dazu gehören.</p>
            <div className="palette">
              {q.labels!.map((l, n) => (
                <button key={l} className={"pal" + (active === l ? " on" : "")} style={{ ["--c" as string]: LABEL_COLORS[n % 5] }} disabled={!!result} onClick={() => setActive(active === l ? null : l)}>{l}</button>
              ))}
            </div>
            <div className="seg-sentence">
              {q.segments!.map((sg, n) => {
                const color = (l: string | null) => (l ? LABEL_COLORS[q.labels!.indexOf(l) % 5] : "#aaa");
                const shown = result ? sg.l : assign[n] ?? null;
                const wrongOne = !!result && sg.l !== null && assign[n] !== sg.l;
                return sg.l === null ? (
                  <span key={n} className="seg fixed">{sg.t}</span>
                ) : (
                  <button key={n} className={"seg pick" + (shown ? " on" : "") + (wrongOne ? " wrong" : "")} style={{ ["--c" as string]: color(shown) }} disabled={!!result}
                    onClick={() => active && setAssign((a) => (a[n] === active ? Object.fromEntries(Object.entries(a).filter(([k]) => Number(k) !== n)) : { ...a, [n]: active }))}>{sg.t}</button>
                );
              })}
            </div>
            {!result && (
              <button className="btn primary wide" disabled={q.segments!.some((sg, n) => sg.l !== null && !assign[n])}
                onClick={() => answer(q.segments!.every((sg, n) => sg.l === null || assign[n] === sg.l), JSON.stringify(assign))}>Prüfen</button>
            )}
          </>
        )}

        {q.kind === "text" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!result) answer(check(text, q.answer), text);
              else next();
            }}
          >
            <input
              ref={inputRef}
              className="answer-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={!!result}
              autoFocus
              autoCapitalize={cfg.strict ? "sentences" : "off"}
              autoCorrect="off"
              spellCheck={false}
              inputMode={cfg.id === "math" ? "text" : undefined}
              placeholder="Antwort eingeben"
            />
            {!result && <button className="btn primary wide" type="submit" disabled={!text.trim()}>Prüfen</button>}
          </form>
        )}

        {result && q.kind !== "flip" && (
          <div className={"feedback " + (result.ok ? "ok" : "bad")}>
            <strong className="fb-title"><Ic name={result.ok ? "check" : "x"} size={18} stroke={3} /> {result.ok ? "Richtig" : "Nicht ganz"}</strong>
            {!result.ok && <span> Richtig wäre: <b>{q.kind === "order" ? q.answer.split(" | ").map((x, k) => `${k + 1}. ${x}`).join("  ") : q.kind === "classify" ? q.segments!.filter((x) => x.l).map((x) => `${x.t} = ${x.l}`).join("; ") : q.answer}</b></span>}
            {q.explain && <div className="explain">{q.explain}</div>}
            {q.example && <div className="muted small">{q.example}</div>}
            <button className="btn primary wide" onClick={next} autoFocus>Weiter</button>
          </div>
        )}
      </div>
    </div>
  );
}
