import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const VOICE_LANG: Record<string, string> = { es: "es-CL", pt: "pt-BR", en: "en-US" };
/** Error codes that only mean "someone stopped the reading", not "this device cannot speak". */
const STOPPED_ERRORS = new Set(["interrupted", "canceled"]);
/** Chrome cuts long utterances after ~15 s, so the text is read in short pieces. */
const MAX_PIECE = 220;
/** How long to wait for the browser's voice list (Chrome loads it asynchronously). */
const VOICE_WAIT_MS = 1500;
/** Without a start event in this time the engine is silent (e.g. Linux without system voices). */
const START_WAIT_MS = 4000;
/** Chrome may drop an utterance queued in the same tick as cancel(). */
const AFTER_CANCEL_MS = 80;

/** Why nothing can be read aloud: no Web Speech API, or the API exists but has no working voice. */
export type SpeechProblem = "unsupported" | "noVoice";

/** Sentences first; a sentence longer than the limit is cut at commas or spaces. */
function splitIntoPieces(text: string): string[] {
  const sentences = text.replace(/\s+/g, " ").trim().match(/[^.!?;:]+[.!?;:]*/g) ?? [text];
  const pieces: string[] = [];
  for (const raw of sentences) {
    let rest = raw.trim();
    while (rest.length > MAX_PIECE) {
      const cut = Math.max(rest.lastIndexOf(",", MAX_PIECE), rest.lastIndexOf(" ", MAX_PIECE));
      const at = cut > MAX_PIECE / 2 ? cut + 1 : MAX_PIECE;
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) pieces.push(rest);
  }
  return pieces;
}

/** Exact locale, then any voice of the same language (local voices first), else the default. */
function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined {
  const wanted = lang.toLowerCase();
  const exact = voices.find((v) => v.lang.toLowerCase().replace("_", "-") === wanted);
  if (exact) return exact;
  const sameLanguage = voices.filter((v) => v.lang.toLowerCase().startsWith(wanted.slice(0, 2)));
  return sameLanguage.find((v) => v.localService) ?? sameLanguage[0];
}

function waitForVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const ready = synth.getVoices();
  if (ready.length > 0) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const finish = () => {
      synth.removeEventListener("voiceschanged", finish);
      window.clearTimeout(timer);
      resolve(synth.getVoices());
    };
    const timer = window.setTimeout(finish, VOICE_WAIT_MS);
    synth.addEventListener("voiceschanged", finish);
  });
}

/**
 * Read-aloud with the Web Speech API. Voices depend on the browser and the operating system:
 * when the device cannot speak, `problem` says so and the caller shows a visible note instead
 * of a button that silently does nothing. The visible text always says the same thing.
 */
export function useSpeech() {
  const { i18n } = useTranslation();
  const available =
    typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  const [speaking, setSpeaking] = useState(false);
  const [problem, setProblem] = useState<SpeechProblem | null>(available ? null : "unsupported");
  // Each reading gets an id; callbacks of an older reading are ignored.
  const reading = useRef(0);
  const timers = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);

  const stop = useCallback(() => {
    reading.current += 1;
    clearTimers();
    if (available) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [available, clearTimers]);

  const speak = useCallback(
    (text: string) => {
      if (!available) {
        setProblem("unsupported");
        return;
      }
      const synth = window.speechSynthesis;
      const id = ++reading.current;
      const lang = VOICE_LANG[i18n.language.slice(0, 2)] ?? "es-CL";
      clearTimers();
      setProblem(null);
      setSpeaking(true);

      const fail = () => {
        if (id !== reading.current) return;
        reading.current += 1;
        clearTimers();
        synth.cancel();
        setSpeaking(false);
        setProblem("noVoice");
      };

      const start = (voices: SpeechSynthesisVoice[]) => {
        if (id !== reading.current) return;
        const voice = pickVoice(voices, lang);
        const pieces = splitIntoPieces(text);
        let started = false;
        pieces.forEach((piece, index) => {
          const utterance = new SpeechSynthesisUtterance(piece);
          utterance.lang = voice?.lang ?? lang;
          if (voice) utterance.voice = voice;
          utterance.onstart = () => {
            started = true;
          };
          utterance.onerror = (event) => {
            if (!STOPPED_ERRORS.has(event.error)) fail();
          };
          if (index === pieces.length - 1) {
            utterance.onend = () => {
              if (id === reading.current) setSpeaking(false);
            };
          }
          synth.speak(utterance);
        });
        // Chrome can stay paused after the tab was in the background.
        synth.resume();
        timers.current.push(
          window.setTimeout(() => {
            if (!started) fail();
          }, START_WAIT_MS)
        );
      };

      const voices = synth.getVoices();
      if (voices.length > 0 && !synth.speaking && !synth.pending) {
        // Same tick as the tap: iPad Safari only speaks from a user gesture.
        start(voices);
        return;
      }
      synth.cancel();
      void waitForVoices(synth).then((loaded) => {
        timers.current.push(window.setTimeout(() => start(loaded), AFTER_CANCEL_MS));
      });
    },
    [available, clearTimers, i18n.language]
  );

  // Never keep talking after the component that started the voice is gone.
  useEffect(() => stop, [stop]);

  return { available, speaking, problem, speak, stop };
}
