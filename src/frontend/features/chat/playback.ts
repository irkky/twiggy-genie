import { speechActive } from "../../sound/effects";
import { spokenText } from "./voice-text";

export type Playback = { index: number; error?: string };
export function speechParts(text: string) {
  const hindi = /[\u0900-\u097f]/.test(text);
  const words = spokenText(text, hindi).split(/\s+/);
  const parts: string[] = [];
  let part = "";
  for (const word of words) {
    if (
      part &&
      (part.length + word.length >= 175 ||
        (part.length > 72 && /[.!?।]$/.test(part)))
    ) {
      parts.push(part);
      part = "";
    }
    part += (part ? " " : "") + word;
  }
  if (part) parts.push(part);
  return { locale: hindi ? "hi-IN" : "en-IN", parts };
}

// Only one utterance may own the speaker. Callbacks from a cancelled read
// must never restart audio over a recording or the next reply.
let cancelCurrent: (() => void) | undefined;
export function stopPlayback() {
  cancelCurrent?.();
}
export function playReply(
  text: string,
  index: number,
  notify: (p?: Playback) => void,
) {
  stopPlayback();
  const synth = window.speechSynthesis;
  const { locale, parts } = speechParts(text);
  const hi = locale === "hi-IN";
  const error = hi
    ? "हिंदी आवाज़ नहीं चल पाई। डिवाइस की आवाज़ सेटिंग जाँचें और फिर से सुनें।"
    : "Couldn’t play this reply. Check your device voices and try Replay.";
  if (!synth || !parts.length) return notify({ index, error });
  let timer: number | undefined,
    utterance: SpeechSynthesisUtterance | undefined,
    part = 0,
    retried = false;
  function detach() {
    window.clearTimeout(timer);
    synth.removeEventListener?.("voiceschanged", ready);
    if (utterance)
      utterance.onstart = utterance.onend = utterance.onerror = null;
    utterance = undefined;
  }
  function close(failed = false) {
    if (cancelCurrent !== cancel) return;
    cancelCurrent = undefined;
    speechActive(false);
    detach();
    try {
      synth.cancel();
    } catch {}
    notify(failed ? { index, error } : undefined);
  }
  function cancel() {
    close();
  }
  cancelCurrent = cancel;
  speechActive(true);
  notify({ index });
  const lang = locale.slice(0, 2);
  const tag = (v: SpeechSynthesisVoice) =>
    v.lang.replaceAll("_", "-").toLowerCase();
  const rank = (v: SpeechSynthesisVoice) =>
    (tag(v) === locale.toLowerCase() ? 2 : 0) + (v.localService ? 1 : 0);
  function compatible() {
    return synth
      .getVoices()
      .filter((v) => tag(v).split("-")[0] === lang)
      .sort((a, b) => rank(b) - rank(a));
  }
  function attempt() {
    if (cancelCurrent !== cancel) return;
    detach();
    const retry = (reason: string) => {
      performance.mark("genie.speech.failure", { detail: { locale, reason } });
      if (retried) return close(true);
      retried = true;
      detach();
      try {
        synth.cancel();
      } catch {}
      timer = window.setTimeout(attempt, 150);
    };
    try {
      const voices = compatible();
      const voice = (retried && voices[1]) || voices[0];
      if (!voice && !retried) return retry("missing");
      if (!voices.length && (hi || synth.getVoices().length))
        return close(true);
      const u = new SpeechSynthesisUtterance(parts[part]);
      utterance = u;
      u.lang = locale;
      if (voice) u.voice = voice;
      u.rate = 0.96;
      u.onstart = () => {
        if (utterance !== u) return;
        window.clearTimeout(timer);
        performance.mark("genie.speech.start", { detail: { locale, retried } });
        timer = window.setTimeout(
          () => {
            if (utterance === u) {
              performance.mark("genie.speech.failure", {
                detail: { locale, reason: "end-timeout" },
              });
              close(true);
            }
          },
          Math.max(16000, u.text.length * 230),
        );
      };
      u.onend = () => {
        if (utterance !== u) return;
        if (++part === parts.length) {
          performance.mark("genie.speech.end");
          close();
          return;
        }
        detach();
        retried = false;
        timer = window.setTimeout(attempt, 0);
      };
      u.onerror = (e) => {
        if (utterance === u) retry(e.error);
      };
      timer = window.setTimeout(() => {
        if (utterance === u) retry("start-timeout");
      }, 2500);
      if (synth.paused) synth.resume();
      synth.speak(u);
    } catch {
      retry("unavailable");
    }
  }
  function ready() {
    if (cancelCurrent !== cancel) return;
    try {
      if (compatible().length) attempt();
    } catch {
      close(true);
    }
  }
  try {
    synth.addEventListener?.("voiceschanged", ready);
    timer = window.setTimeout(attempt, 1300);
    ready();
  } catch {
    close(true);
  }
}
