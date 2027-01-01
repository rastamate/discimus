# Discimus

*Docendo discimus – durch Lehren lernen wir.*

Discimus ist eine kleine Lern-App für Homeschooling. Man fotografiert Seiten aus dem Schulbuch, und die App macht
daraus Lernstoff: Karteikarten, Tests, Übungen, Memory und Diktate, mit Sprachausgabe, Wiederholungsplan, Fristen und
Fortschritt pro Kind. Gedacht ist sie für den Einsatz zu Hause, ohne Cloud-Konto und ohne Login.

Discimus ist eine Untermarke von [Adjuvo](https://adjuvo.ch).

> **In English:** Discimus is a small, self-hosted learning app for homeschooling, built around the Swiss curriculum
> (Lehrplan 21). Take a photo of a textbook page and get study units: flashcards, quizzes, matching, word games,
> dictation with speech output and a maths trainer, motivated by streaks, XP, a weekly goal that parents set per
> child and Fructus, a small fruit-swapping reward game: every few thousand XP unlock new game rounds. Free software (MIT). Photos are sent to the AI provider you configure for analysis and are not stored.
> You host it yourself; there is no hosted service. The app and its exercises are in German.

## Was sie kann

- **Fotos zu Lernstoff:** Seiten per Handy-Kamera oder Mediathek hochladen (auch per QR-Code vom Computer aus). Ein KI-Modell liest
  Begriffe, Merkwissen, Texte und Aufgaben. Vor dem Speichern kann man alles korrigieren.
- **Fächer nach Lehrplan 21:** Alle Fachbereiche der Sekundarstufe I (Deutsch, Englisch, Französisch, Italienisch, Mathematik,
  Natur und Technik, RZG, WAH, ERG, Gestalten, Musik, Sport, Medien und Informatik, Berufliche Orientierung). Welche
  sichtbar sind, wählt man im Reiter „Fächer“ (ändern mit Eltern-PIN).
- **Lernmodi:** Karteikarten mit Umdrehen, Multiple Choice, **Zuordnen** (Begriffe auf die Erklärung ziehen), Tippen, Hören,
  Lückentext, **Buchstabensalat**, **Wörter-Raten**, Memory, Richtig/Falsch, Reihenfolge (in Geschichte als Zeitstrahl),
  **Einfärben** (Fälle und Wortarten im Satz), Übungen (aus dem Stoff erzeugt), ein **Diktat** mit gesprochenen Satzzeichen
  und vier Tempostufen sowie ein **Rechentrainer** für Mathematik (Aufgaben ohne KI, immer neu). Ein **Lernpfad** pro Einheit
  führt Schritt für Schritt durch die Modi.
- **Planung:** Pro Einheit Start und Frist. Der Tagesplan verteilt neue Karten gleichmässig bis zur Frist und fügt
  Wiederholungen nach Leitner-System dazu.
- **Mehrere Profile ohne Login:** XP, Streak und Lernfortschritt pro Kind. „Wer lernt heute?“ erscheint einmal pro Tag und Gerät,
  damit niemand auf dem Profil einer anderen Person weiterlernt. Ein Klick auf den eigenen Namen oben öffnet das Profilfenster:
  Profil wechseln, Farbe, Stimmen, Tempo und eigene PIN. Im Eltern-Bereich öffnet sich dasselbe Fenster mit allen Einstellungen.
- **Serie und Fortschritt:** Ein Lerntag zählt ab 50 XP (alle Fächer zusammen). Serien-Boni bei 3, 7, 10, 14, 21, 30, 50 und 100 Tagen in Folge
  (150 bis 12'000 XP, einmalig pro Serie) mit Sterne-Animation. Das Fortschritts-Dashboard zeigt Gesamt-XP, Meilensteine, den Verlauf der letzten
  30 Tage, eine 12-Wochen-Übersicht und die XP je Fach. Das Wochenende ist standardmässig Lernpause (Samstag und Sonntag unterbrechen die Serie nicht), im Eltern-Bereich abschaltbar.
- **Wochenziel und PINs:** Eltern setzen pro Kind ein Wochenziel in XP (Vorgaben 3'000 bis 10'000, eigenes Ziel bis 30'000) und
  sehen den Verlauf der letzten Wochen. Jedes Profil kann eine eigene PIN haben, Elternprofile brauchen eine. Die PIN eines
  Elternteils öffnet den Eltern-Bereich, die Fächerwahl, das Löschen und jedes Profil. Kinder lernen, legen neue Einheiten an und
  ändern im eigenen Profil Farbe, Stimmen, Tempo und PIN. Wochenziel und Spielstand sehen sie dort, ändern können sie beides nicht.
  Alle Eltern-PINs vergessen? `docker compose exec discimus node dist/reset-pins.js` entfernt sie; danach im Eltern-Bereich neu vergeben.
- **Sprachausgabe lokal:** Englisch mit Kokoro, Deutsch, Französisch und Italienisch mit Piper. Läuft im Container,
  ohne dass Texte das Gerät verlassen.
- **Fructus, das Belohnungsspiel:** Wer lernt, verdient Spielrunden (siehe unten).

## Fructus – das Belohnungsspiel

Wer lernt, verdient Spielzeit. Fructus ist ein eigenes kleines Früchte-Tauschspiel: Benachbarte Früchte tauschen,
drei gleiche in einer Reihe verschwinden. Vier ergeben eine Pfeil-Frucht, die eine Reihe oder Spalte räumt, fünf eine
Sternfrucht, die eine ganze Sorte abräumt. Jedes Level hat ein Ziel und eine begrenzte Zahl Züge. Gehen die Züge aus,
gibt es einmal eine Bonus-Frage aus den eigenen Lernkarten: richtig beantwortet bringt sie drei Züge mehr.

- **Spielrunden statt Dauerspiel:** Je erreichte Stufe (Standard 5'000 XP) gibt es 2 Runden. Eine Runde ist ein Level mit
  bis zu 3 Versuchen. Es zählen dieselben XP wie oben in der Kopfleiste (Lernen und Serien-Boni), aber keine Frucht-XP.
  Spielen erzeugt also keine neuen Runden.
- **Einstellbar:** Die Stufengrösse wählen Eltern im Eltern-Bereich (3'000 bis 20'000 XP). Eine Änderung schenkt keine
  Runden rückwirkend. Pro Profil lässt sich Fructus ausschalten, Eltern können Runden schenken.
- **Frucht-XP:** 5, 10 oder 15 je nach Sternen, beim Wiederholen nur die Differenz. Sie haben eine eigene Anzeige und
  zählen nicht zu Serie, Wochenziel oder Fortschritt.
- **13 Welten:** Hortus, Silva, Mare, Mons, Caelum, Insula, Vallis, Stella, Desertum, Glacies, Vulcanus, Flumen und
  Aurora, jede mit eigener gezeichneter Landschaft, danach geht es mit neuen Durchgängen weiter. Auf dem Desktop füllt
  das Spielfeld die ganze Fläche, auf dem Handy passt es sich an.
- **Für Eltern:** Elternprofile spielen standardmässig in der Vorschau (alle Welten offen, ohne Runden, eigener
  Spielstand). Im Profilfenster lässt sich auf **Live** umstellen, dann spielt man genau wie ein Kind.

Früchte, Landschaften und Spiellogik sind eigene Arbeit (SVG, ohne Bilder Dritter). Schrift: Fredoka (SIL Open Font License).

![Fructus: Levelkarte mit der Welt Hortus](docs/fructus-karte.jpg)
![Fructus: Spielfeld auf dem Desktop](docs/fructus-spiel.jpg)

## Voraussetzungen

| Was | Wofür | Hinweis |
|---|---|---|
| **Docker** mit Compose v2 (`docker compose`) | Bauen und Betrieb | Docker Desktop oder Docker Engine |
| **x86-64-Rechner** (Intel/AMD) | Sprachausgabe | Das Image lädt Piper und ONNX Runtime für `linux/amd64`. Auf Apple-Silicon und ARM ist es **nicht getestet**; es liefe nur mit Emulation (`--platform linux/amd64`), langsam. |
| **Arbeitsspeicher** | Betrieb | etwa 1 GB für den Container (die englische Sprachausgabe belegt ca. 0,5 GB); beim Bauen mehr |
| **Speicherplatz** | Image und Sprachmodelle | etwa 2 GB für das Image, beim Bauen kurzzeitig 5 GB und mehr |
| **Internet beim Bauen** | Sprachmodelle laden | von Hugging Face und GitHub (einmalig); danach läuft die Sprachausgabe lokal |
| **Zugang zu einem KI-Modell mit Bildverständnis** | Foto-Analyse und Aufgaben | API-Schlüssel oder ein lokaler Server, siehe unten |
| **Browser** | Nutzung | aktueller Chrome, Safari, Firefox oder Edge |
| **HTTPS** | Kamera am Handy | Browser geben die Kamera nur über HTTPS frei, z. B. mit Tailscale Serve oder einem Reverse-Proxy |
| **Node.js 22.13 oder neuer** | nur zum Entwickeln | die App nutzt `node:sqlite`; für den Betrieb im Container nicht nötig |

Gedacht ist der Betrieb in einem privaten Netz (siehe „Datenschutz und Sicherheit“).

## KI-Anbieter

Discimus braucht ein KI-Modell für zwei Aufgaben: die **Fotos der Buchseiten lesen** (Vision) und daraus **Übungen erzeugen**
(Text). Es nutzt die verbreitete OpenAI-kompatible Schnittstelle (`/chat/completions`), jeder Anbieter mit dieser
Schnittstelle funktioniert grundsätzlich. Eingestellt wird er in der `.env`:

| Variable | Bedeutung |
|---|---|
| `LLM_API_KEY` | Schlüssel des Anbieters (bei lokalen Servern leer lassen) |
| `LLM_BASE_URL` | Adresse der Schnittstelle, ohne `/chat/completions` |
| `LLM_MODEL` | Modell für Text (Übungen) |
| `LLM_VISION_MODEL` | optional: anderes Modell für Fotos, Standard ist `LLM_MODEL` |
| `LLM_JSON_MODE` | `off`, wenn der Anbieter keinen JSON-Modus kennt |

Beispiele für `LLM_BASE_URL` (Modellnamen und Preise findest du beim Anbieter; das Modell **muss Bilder verstehen**):

| Anbieter | `LLM_BASE_URL` |
|---|---|
| DeepSeek (Standard, **getestet**) | `https://api.deepseek.com`, Modell `deepseek-flash` |
| OpenAI | `https://api.openai.com/v1` |
| Google Gemini (OpenAI-kompatibler Zugang) | `https://generativelanguage.googleapis.com/v1beta/openai` |
| Mistral | `https://api.mistral.ai/v1` |
| Anthropic (Claude, OpenAI-kompatibler Zugang) | `https://api.anthropic.com/v1`, dazu `LLM_JSON_MODE=off` (die Schnittstelle ignoriert `response_format`); `temperature` wird bei Anthropic nicht gesendet |
| OpenRouter (viele Modelle über einen Zugang) | `https://openrouter.ai/api/v1` |
| Lokal mit Ollama oder LM Studio | `http://host.docker.internal:11434/v1` (Ollama), ein Vision-Modell nötig |

Nur DeepSeek wurde bisher getestet. Die Adressen der anderen Anbieter habe ich **nicht ausprobiert**, bitte gegen deren
Dokumentation prüfen. Rückmeldungen sind willkommen. Mit einem Mock-Server ist geprüft, dass nur Standardfelder gesendet werden
(`thinking` nur bei DeepSeek, der JSON-Modus ist abschaltbar, lokale Server laufen ohne Schlüssel). Die Qualität der
Texterkennung hängt vom Modell ab, vergleiche am besten mit echten Seiten.
Ein lokales Vision-Modell braucht viel Rechenleistung. Auf einem Rechner ohne Grafikkarte dauert eine Seite mehrere Minuten.
Unter Linux erreicht der Container den Rechner über `host.docker.internal` nur mit `extra_hosts: ["host.docker.internal:host-gateway"]`
in der `compose.yaml`.

## Datenschutz und Sicherheit

- Die **Fotos** werden nicht gespeichert. Sie gehen für die Analyse an den von dir konfigurierten KI-Anbieter. Wähle den Anbieter
  danach, wo deine Daten verarbeitet werden sollen, oder nutze ein lokales Modell.
- Alles andere (Einheiten, Fortschritt, Audio) liegt lokal in einer SQLite-Datei und einem Docker-Volume. Die Sprachausgabe
  läuft im Container.
- **Es gibt bewusst keinen Login.** Betreibe die App nur in einem privaten Netz (z. B. Heimnetz oder Tailscale), nicht offen im
  Internet. Jeder, der die Adresse erreicht, kann Profile und Einheiten verändern und löst Kosten beim KI-Anbieter aus
  (begrenzt durch `DAILY_ANALYSIS_LIMIT`).

## Starten

Auf GitHub liegt nur der Quellcode. Es gibt keine fertigen Docker-Images, man baut sie selbst.

```sh
cp .env.example .env        # LLM_API_KEY eintragen (und bei Bedarf Anbieter und Modell)
docker compose build        # lädt die Sprachmodelle, dauert beim ersten Mal einige Minuten
docker compose up -d
open http://127.0.0.1:3000
```

Die Kamera des Handys braucht HTTPS. Im Heimnetz geht das z. B. mit [Tailscale Serve](https://tailscale.com/kb/1312/serve)
oder einem Reverse-Proxy mit Zertifikat. `PUBLIC_URL` in der `.env` bestimmt die Adresse im QR-Code.

## Konfiguration (`.env`)

Alle Einstellungen mit Erklärung stehen in `.env.example`. Dazu kommen die KI-Variablen (siehe oben):

| Variable | Bedeutung |
|---|---|
| `DAILY_ANALYSIS_LIMIT` | Analysen pro Tag (Standard 40) |
| `PUBLIC_URL` | Adresse für QR-Codes (leer = Adresse des Browsers) |
| `HOST_PORT` | Port auf dem Rechner (Standard 3000, nur 127.0.0.1) |
| `DATA_VOLUME` | Name des Docker-Volumes für die Daten |
| `DEFAULT_PROFILE` | Name des ersten Profils |

Das Lehrmittel eines Fachs trägt man im Reiter „Fächer“ ein. Es dient nur als Hinweis für die KI.

## Entwicklung

```sh
npm install
npm run dev:server   # Fastify auf :3000 (liest .env)
npm run dev:client   # Vite auf :5173, leitet /api an :3000
npm run typecheck
npm run build
```

Aufbau: `server/` (Fastify, SQLite über `node:sqlite`, Sprachausgabe), `src/` (React, eigenes CSS), `shared/`
(Fächer-Konfiguration, Typen). Ein neues Fach ist ein Eintrag in `shared/subjects.ts`. Mehr zur Technik steht in den
Kommentaren der jeweiligen Dateien.

## Unterstützen

Discimus ist freie Software und entsteht in der Freizeit. Wer mag, kann die Arbeit über
[GitHub Sponsors](https://github.com/sponsors/rastamate) unterstützen. Das ist freiwillig und ohne Gegenleistung oder
Support-Anspruch. Heute betreibst du Discimus selbst; es gibt keinen gehosteten Dienst.

*Support is voluntary, with no support contract or entitlement. You host Discimus yourself; there is no hosted service.*

## Lizenz

MIT, siehe `LICENSE`. Drittkomponenten und Stimmen: `NOTICE.md`.
