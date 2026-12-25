import { afterEach, expect, it, vi } from "vitest";
import {
  playReply,
  stopPlayback,
  speechParts,
} from "../../src/frontend/features/chat/playback";
const hindi = { lang: "hi_IN", name: "Hindi", localService: true };
const english = { lang: "en-IN", name: "English", localService: true };
function browser(voices = [english, hindi]) {
  vi.useFakeTimers();
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    cancel: vi.fn(),
    speak: vi.fn<(u: SpeechSynthesisUtterance) => void>(),
  });
  vi.stubGlobal("window", { speechSynthesis: synth, setTimeout, clearTimeout });
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(public text: string) {}
    },
  );
  const notify = vi.fn();
  const say = (text = "डोसा ₹200") => playReply(text, 1, notify);
  const last = () => synth.speak.mock.calls.at(-1)![0];
  return { synth, notify, say, last };
}
afterEach(() => {
  stopPlayback();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("waits for a delayed local voice and uses the actual reply language", () => {
  const voices = [english];
  const b = browser(voices);
  b.say();
  expect(b.synth.speak).not.toHaveBeenCalled();
  voices.push(hindi);
  b.synth.dispatchEvent(new Event("voiceschanged"));
  expect(b.last()).toMatchObject({
    lang: "hi-IN",
    voice: hindi,
    text: "डोसा 200 रुपये",
  });
  b.say("Dosa ₹200 hai. Aur kuch?");
  expect(b.last()).toMatchObject({
    lang: "en-IN",
    voice: english,
    text: "Dosa 200 rupees hai. Aur kuch?",
  });
});
it("retries a silent start once with another voice then shows an actionable error", () => {
  const alternate = { ...hindi, name: "Alternate", localService: false };
  const b = browser([alternate, hindi]);
  b.say();
  expect(b.last().voice).toBe(hindi);
  vi.advanceTimersByTime(2700);
  expect(b.last().voice).toBe(alternate);
  vi.advanceTimersByTime(8000);
  expect(b.synth.speak).toHaveBeenCalledTimes(2);
  expect(b.notify).toHaveBeenLastCalledWith({
    index: 1,
    error: expect.stringContaining("फिर से"),
  });
});
it("keeps the compatible local voice on retry when only one is available", () => {
  const b = browser();
  b.say();
  b.last().onerror?.({
    error: "synthesis-failed",
  } as SpeechSynthesisErrorEvent);
  vi.advanceTimersByTime(160);
  expect(b.synth.speak).toHaveBeenCalledTimes(2);
  expect(b.last().voice).toBe(hindi);
  b.last().onend?.({} as SpeechSynthesisEvent);
  expect(b.notify).toHaveBeenLastCalledWith(undefined);
});
it("does not pronounce Hindi with an English-only device voice", () => {
  const b = browser([english]);
  b.say();
  vi.advanceTimersByTime(1500);
  expect(b.synth.speak).not.toHaveBeenCalled();
  expect(b.notify).toHaveBeenLastCalledWith({
    index: 1,
    error: expect.any(String),
  });
});
it("stops a queued recovery when the microphone takes over", () => {
  const b = browser();
  b.say();
  b.last().onerror?.({
    error: "voice-unavailable",
  } as SpeechSynthesisErrorEvent);
  stopPlayback();
  vi.advanceTimersByTime(5000);
  expect(b.synth.speak).toHaveBeenCalledTimes(1);
  expect(b.notify).toHaveBeenLastCalledWith(undefined);
});
it("reads complete chunks in sequence and stops stale callbacks", () => {
  const b = browser();
  const text = "Dosa available at ₹200, rated 4.5/5. ".repeat(9);
  const chunks = speechParts(text).parts;
  expect(chunks.length).toBeGreaterThan(1);
  b.say(text);
  for (const part of chunks) {
    const u = b.last();
    expect(u.text).toBe(part);
    u.onstart?.({} as SpeechSynthesisEvent);
    u.onend?.({} as SpeechSynthesisEvent);
    vi.advanceTimersByTime(10);
  }
  expect(b.synth.speak).toHaveBeenCalledTimes(chunks.length);
  expect(b.notify).toHaveBeenLastCalledWith(undefined);
});

it("does not fall back to an unknown default voice for Hindi", () => {
  const b = browser([]);
  b.say();
  vi.advanceTimersByTime(2000);
  expect(b.synth.speak).not.toHaveBeenCalled();
  expect(b.notify).toHaveBeenLastCalledWith({
    index: 1,
    error: expect.any(String),
  });
});
