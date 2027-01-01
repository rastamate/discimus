import type { Settings } from "./api";
import { Flag } from "./Flag";
import { Ic } from "./icons";
import { speak } from "./util";

const LANG_LABEL: Record<string, string> = { en: "Englisch", de: "Deutsch (Hochdeutsch aus Deutschland)", fr: "Französisch", it: "Italienisch" };

/** Kompakte Stimmauswahl je Sprache: Karte wählt, Lautsprecher spielt eine Hörprobe. */
export function VoicePicker({
  voices,
  samples,
  value,
  slow,
  onPick,
}: {
  voices: Settings["voices"];
  samples: Record<string, string>;
  value: Record<string, string>;
  slow: boolean;
  onPick: (lang: string, id: string) => void;
}) {
  const langs = (["en", "de", "fr", "it"] as const).filter((l) => voices.some((v) => v.lang === l));
  return (
    <>
      {langs.map((lang) => (
        <div key={lang}>
          <h3 className="voice-group">{LANG_LABEL[lang]}</h3>
          <div className="voices">
            {voices.filter((v) => v.lang === lang).map((v) => {
              const on = v.id === value[lang];
              return (
                <div key={v.id} className={"card voice" + (on ? " active" : "") + (v.available ? "" : " disabled")}>
                  <button className="voice-main" disabled={!v.available} onClick={() => onPick(lang, v.id)} title={v.desc} aria-pressed={on}>
                    <span className="flag-box"><Flag country={v.country} width={28} /></span>
                    <span className="voice-text">
                      <strong>{v.label}</strong>
                      <span className="muted small">{v.desc}</span>
                    </span>
                    {on && <span className="voice-check"><Ic name="check" size={14} stroke={3} /></span>}
                  </button>
                  <button
                    className="icon-btn voice-play"
                    disabled={!v.available}
                    aria-label={`${v.label} probehören`}
                    title="Probehören"
                    onClick={() => speak(samples[lang], true, { voice: v.id, slow, lang })}
                  >
                    <Ic name="volume" size={17} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}
