# Drittkomponenten und Lizenzen

Discimus selbst steht unter der MIT-Lizenz (siehe `LICENSE`). Beim Bauen des Docker-Images werden Sprachmodelle
heruntergeladen. Sie gehören **nicht** zum Repository und haben eigene Lizenzen. Wer ein fertiges Docker-Image
öffentlich weitergibt, verteilt diese Modelle mit und muss die Lizenzen selbst prüfen. Dieses Projekt veröffentlicht
**nur den Quellcode**, keine Docker-Images: Beim eigenen Bauen lädt Docker die Modelle direkt von den Quellen.

## Sprachausgabe

| Komponente | Verwendung | Lizenz |
|---|---|---|
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (ONNX-Fassung von onnx-community) | Englische Stimmen | Apache-2.0 |
| [kokoro-js](https://github.com/hexgrad/kokoro) | Anbindung an Kokoro | Apache-2.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Ausführung der Modelle | MIT |
| [Piper](https://github.com/rhasspy/piper) (Release 2023.11.14-2) | Deutsche, französische, italienische Stimmen | MIT |

### Piper-Stimmen (Modellkarten im Repository `rhasspy/piper-voices`, Tag `v1.0.0`)

| Stimme | Datensatz-Lizenz laut Modellkarte |
|---|---|
| Thorsten (de_DE, medium) | CC0 |
| Kerstin (de_DE, low) | CC0 |
| Siwis (fr_FR, medium) | CC-BY 4.0 (Datensatz: University of Edinburgh, SIWIS) – Namensnennung erforderlich |
| Paola (it_IT, medium) | **nicht angegeben** („See URL“, Datensatz `paolapersico1/Voice-Dataset-Italian`) – vor einer Weitergabe prüfen |
| Riccardo (it_IT, x_low) | M-AILABS-Datensatz, Lizenz laut Modellkarte „See URL“ – vor einer Weitergabe prüfen |

Die französische Stimme „Tom“ (AGPL-3.0) ist bewusst nicht enthalten.

## KI-Dienst

Foto-Analyse und Aufgaben-Erzeugung nutzen einen KI-Anbieter mit OpenAI-kompatibler Schnittstelle, den du selbst in der `.env`
einträgst (Standard-Voreinstellung: [DeepSeek](https://www.deepseek.com)). Es gelten die Nutzungsbedingungen des gewählten
Anbieters. Die Fotos der Buchseiten werden dorthin gesendet. Es ist kein Dienst und kein Schlüssel im Repository enthalten.

## Schrift und Spielgrafik

Das Belohnungsspiel Fructus nutzt die Schrift [Fredoka](https://fonts.google.com/specimen/Fredoka) (Latin-Teil,
`public/fonts/fredoka-latin.woff2`) unter der [SIL Open Font License 1.1](https://openfontlicense.org). Die
Frucht-Grafiken sind eigene SVG-Zeichnungen.

## Bibliotheken

Fastify, React, Vite, qrcode und weitere npm-Pakete stehen unter MIT-, ISC- oder ähnlichen Lizenzen. Die Liste steht
in `package.json` und `package-lock.json`.

## Lehrmittel

Das Repository enthält keine Inhalte aus Schulbüchern. Die Seiten fotografiert man selbst, die Auswertung liegt
ausschliesslich in der eigenen Datenbank. Für die Nutzung der eigenen Lehrmittel gelten deren Bedingungen.
