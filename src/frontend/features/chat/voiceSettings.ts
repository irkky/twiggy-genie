import { stopPlayback } from "./playback";
import { create } from "zustand";
import { fail } from "@/frontend/store/ui-store";
export const useVoiceSettings = create(() => ({
  hi: false,
  speech: false,
  recording: false,
}));
export function toggleLanguage() {
  const { hi, recording } = useVoiceSettings.getState();
  if (recording) return;
  stopPlayback();
  localStorage.setItem("twig-lang", hi ? "en-IN" : "hi-IN");
  useVoiceSettings.setState({ hi: !hi });
}
export function toggleSpeech() {
  const { hi, speech } = useVoiceSettings.getState();
  if (!window.speechSynthesis)
    return fail(
      hi
        ? "इस ब्राउज़र में आवाज़ उपलब्ध नहीं है।"
        : "Speech playback isn’t supported here.",
    );
  if (speech) stopPlayback();
  else window.speechSynthesis.getVoices();
  useVoiceSettings.setState({ speech: !speech });
}
