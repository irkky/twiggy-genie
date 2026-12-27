import { beginCapture, endCapture } from "@/frontend/sound/effects";
import { playReply, stopPlayback, type Playback } from "./playback";
import {
  useVoiceSettings,
  toggleLanguage,
  toggleSpeech,
} from "./voiceSettings";
import { useEffect, useRef, useState } from "react";
import { appendSpeech, dishSuggestion, incomplete } from "./voice-text";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: {
    results: ArrayLike<
      ArrayLike<{ transcript: string; confidence?: number }> & {
        isFinal?: boolean;
      }
    >;
  }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
};
type Capture = { cancel: () => void; stop?: () => void };
type Phase = "idle" | "asking" | "recording" | "processing" | "native";

// Monitor the same stream used for recording. Sample even with reduced motion.
function meter(stream: MediaStream) {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let measured = 0,
    audible = 0;
  const timer = window.setInterval(() => {
    if (context.state !== "running") return;
    measured++;
    analyser.getFloatTimeDomainData(samples);
    if (samples.some((value) => Math.abs(value) > 0.001)) audible++;
  }, 35);
  return {
    analyser,
    silent: () => measured >= 3 && audible < 2,
    close() {
      window.clearInterval(timer);
      void context.close();
    },
  };
}

export function useVoice(draft: string, update: (value: string) => void) {
  const { hi, speech } = useVoiceSettings();
  const [phase, phaseTo] = useState<Phase>("idle");
  const [analyser, setAnalyser] = useState<AnalyserNode>();
  const [interim, setInterim] = useState("");
  const [review, setReview] = useState<{
    draft: string;
    partial: boolean;
    uncertain: boolean;
    correction?: ReturnType<typeof dishSuggestion>;
  }>();
  const [error, setError] = useState("");
  const active = useRef<Capture | null>(null);
  const mounted = useRef(false);

  const lang = hi ? "hi-IN" : "en-IN";
  useEffect(() => {
    mounted.current = true;
    const close = () => {
      active.current?.cancel();
      stopPlayback();
    };
    window.addEventListener("pagehide", close);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", close);
      close();
    };
  }, []);
  useEffect(() => {
    useVoiceSettings.setState({ recording: phase !== "idle" });
    return () => useVoiceSettings.setState({ recording: false });
  }, [phase]);
  const [playback, setPlayback] = useState<Playback>();
  function speak(text: string, index: number, manual = false) {
    if (
      !mounted.current ||
      active.current ||
      (!manual && !useVoiceSettings.getState().speech)
    )
      return;
    playReply(text, index, (p) => {
      if (mounted.current) setPlayback(p);
    });
  }
  const denied = hi
    ? "ब्राउज़र और डिवाइस की सेटिंग में माइक्रोफ़ोन की अनुमति दें।"
    : "Allow microphone access in site permissions and your device settings.";
  const silent = hi
    ? "आवाज़ नहीं मिली। माइक जाँचकर फिर बोलें।"
    : "No speech detected. Check the input device and try again.";
  const unavailable = hi
    ? "आवाज़ को टेक्स्ट में बदलना संभव नहीं हुआ। फिर कोशिश करें या लिखें।"
    : "Transcription unavailable. Retry or type your message.";
  const recognition = (typeof window === "undefined"
    ? {}
    : window) as unknown as Record<string, new () => Recognition>;
  const Native =
    recognition.SpeechRecognition || recognition.webkitSpeechRecognition;
  async function start(native = false) {
    if (active.current) return;
    stopPlayback();
    setError("");
    const controller = new AbortController();
    let media: MediaStream | undefined;
    let monitor: ReturnType<typeof meter> | undefined;
    let recorder: MediaRecorder | undefined;
    let recognizer: Recognition | undefined;
    let timer: number | undefined;
    let interrupted = false;
    let listening = false;
    setInterim("");
    function release() {
      window.clearTimeout(timer);
      monitor?.close();
      monitor = undefined;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      media?.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      media = undefined;
    }
    function finish(message = "", transcript = "", uncertain = false) {
      if (active.current !== session) return;
      active.current = null;
      controller.abort();
      release();
      recognizer?.abort();
      endCapture(listening && mounted.current && !message);
      listening = false;
      if (!mounted.current) return;
      phaseTo("idle");
      setAnalyser(undefined);
      setInterim("");
      const next = appendSpeech(draft, transcript);
      if (next.length > 1500)
        return setError(
          hi ? "कृपया छोटा संदेश बोलें।" : "Please record a shorter message.",
        );
      if (transcript.trim()) {
        const partial = interrupted || incomplete(next);
        uncertain ||= review?.draft === draft && review.uncertain;
        const suggestion = dishSuggestion(transcript.trim(), draft);
        const corrected = suggestion
          ? appendSpeech(draft, suggestion.text)
          : "";
        const correction =
          suggestion && corrected.length <= 1500 && !partial && !uncertain
            ? { ...suggestion, text: corrected }
            : undefined;
        setReview({ draft: next, partial, uncertain, correction });
        update(next);
      }
      setError(message);
    }
    const session: Capture = { cancel: () => finish() };
    active.current = session;
    phaseTo("asking");
    try {
      if (!window.isSecureContext)
        return finish(
          hi
            ? "माइक के लिए HTTPS पर खोलें।"
            : "Open this site over HTTPS to use the mic.",
        );
      const mime =
        typeof MediaRecorder !== "undefined" &&
        [
          "audio/webm;codecs=opus",
          "audio/mp4",
          "audio/ogg;codecs=opus",
          "audio/webm",
        ].find((m) => MediaRecorder.isTypeSupported(m));
      if (native || !mime || !navigator.mediaDevices?.getUserMedia) {
        if (!Native)
          return finish(
            hi
              ? "इस ब्राउज़र में माइक उपलब्ध नहीं है।"
              : "Recording unsupported. Try Chrome or Edge.",
          );
        const mic = (recognizer = new Native());
        mic.lang = lang;
        mic.interimResults = true;
        mic.continuous = true;
        let result = "",
          pending = false,
          lowConfidence = false,
          stopping = false;
        mic.onresult = (e) => {
          if (active.current !== session) return;
          const all = Array.from(e.results);
          const text = all
            .map((r) => r[0].transcript.trim())
            .filter(Boolean)
            .join(" ");
          if (text) {
            result = text;
            pending = all.some((r) => r.isFinal === false);
            lowConfidence = all.some((r) => (r[0].confidence ?? 1) < 0.6);
            setInterim(result.slice(-100));
          }
        };
        mic.onerror = (e) => {
          if (["not-allowed", "service-not-allowed"].includes(e.error))
            return finish(denied);
          interrupted = true;
          if (result) return finish("", result);
          finish(e.error === "no-speech" ? silent : unavailable);
        };
        mic.onend = () => {
          interrupted ||= pending;
          finish(result ? "" : silent, result, lowConfidence);
        };
        session.stop = () => {
          if (stopping || controller.signal.aborted) return;
          stopping = true;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            interrupted = true;
            finish(result ? "" : silent, result);
          }, 1500);
          try {
            mic.stop();
          } catch {
            interrupted = true;
            finish(result ? "" : unavailable, result);
          }
        };
        await beginCapture(controller.signal);
        if (controller.signal.aborted) return;
        phaseTo("native");
        timer = window.setTimeout(() => {
          interrupted = true;
          session.stop?.();
        }, 30000);
        mic.start();
        listening = true;
        return;
      }
      media = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (controller.signal.aborted) return release();
      const audio = (recorder = new MediaRecorder(media, {
        mimeType: mime,
        audioBitsPerSecond: 64000,
      }));
      const parts: Blob[] = [];
      audio.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      // Recorder errors and lost input devices can still deliver a final chunk.
      audio.onerror = () => {
        if (controller.signal.aborted) return;
        interrupted = true;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => finish(unavailable), 1500);
      };
      media.getAudioTracks().forEach((track) => {
        track.onended = () => {
          interrupted = true;
          session.stop?.();
        };
      });
      audio.onstop = async () => {
        if (controller.signal.aborted) return;
        const quiet = monitor?.silent();
        release();
        endCapture(true);
        listening = false;
        setAnalyser(undefined);
        phaseTo("processing");
        const blob = new Blob(parts, { type: mime });
        if (!blob.size || quiet) return finish(silent);
        if (controller.signal.aborted) return;
        try {
          const r = await fetch("/api/voice?language=" + (hi ? "hi" : "en"), {
            method: "POST",
            body: blob,
            signal: controller.signal,
          });
          if (!r.ok)
            return finish(
              r.status === 422
                ? silent
                : r.status === 429
                  ? hi
                    ? "एक मिनट बाद फिर कोशिश करें।"
                    : "Voice limit reached. Try again in a minute."
                  : unavailable,
            );
          const { text, review } = await r.json();
          if (typeof text !== "string") return finish(unavailable);
          finish(text.trim() ? "" : silent, text, review === true);
        } catch {
          finish(unavailable);
        }
      };
      await beginCapture(controller.signal);
      if (controller.signal.aborted) return release();
      audio.start(1000);
      listening = true;
      try {
        monitor = meter(media);
        setAnalyser(monitor.analyser);
      } catch {
        /* The browser can still record without Web Audio. */
      }
      phaseTo("recording");
      session.stop = () => {
        if (audio.state !== "inactive") audio.stop();
      };
      timer = window.setTimeout(() => {
        interrupted = true;
        session.stop?.();
      }, 30000);
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      finish(
        name === "NotAllowedError" || name === "SecurityError"
          ? denied
          : name === "NotFoundError"
            ? hi
              ? "माइक्रोफ़ोन नहीं मिला।"
              : "No microphone found. Connect one and retry."
            : name === "NotReadableError"
              ? hi
                ? "माइक व्यस्त है। दूसरे ऐप बंद करें।"
                : "Microphone busy. Close other recording apps."
              : unavailable,
      );
    }
  }
  const current =
    phase === "idle" && review?.draft === draft ? review : undefined;
  const notice = current?.partial
    ? hi
      ? "बात अधूरी लग रही है। माइक दबाकर आगे बोलें या संदेश बदलें।"
      : "That may be incomplete. Tap the mic to continue or edit the draft."
    : current?.uncertain
      ? hi
        ? "कुछ शब्द साफ़ नहीं थे। भेजने से पहले जाँच लें।"
        : "Some words were unclear. Check your draft before sending."
      : current?.correction
        ? hi
          ? "क्या आपका मतलब यह था?"
          : "Did you mean"
        : "";
  const status = {
    asking: hi ? "माइक की अनुमति दें…" : "Waiting for microphone permission…",
    recording: hi
      ? "सुन रहा हूँ। रोकने पर या 30 सेकंड में ऑडियो Groq को भेजा जाएगा।"
      : "Listening. Audio goes to Groq on stop or after 30 seconds.",
    processing: hi ? "आवाज़ को टेक्स्ट में बदल रहा हूँ…" : "Transcribing…",
    native:
      interim ||
      (hi ? "ब्राउज़र से सुन रहा हूँ…" : "Listening with browser dictation…"),
    idle: error || notice,
  }[phase];
  return {
    hi,
    toggleLanguage: () => {
      toggleLanguage();
      setError("");
    },
    speech,
    toggleSpeech,
    speak,
    playback,
    stopPlayback,
    source: current ? ("voice" as const) : undefined,
    uncertain: current ? current.partial || current.uncertain : undefined,
    analyser,
    status,
    correction: current?.correction,
    applyCorrection: () => {
      if (current?.correction) {
        update(current.correction.text);
        setReview(undefined);
      }
    },
    clearReview: () => {
      setReview(undefined);
      setError("");
    },
    active: phase !== "idle",
    recording: phase === "recording" || phase === "native",
    toggle: () => (active.current ? active.current.stop?.() : start()),
    cancel: () => active.current?.cancel(),
    retry: error && Native ? () => start(true) : undefined,
  };
}
