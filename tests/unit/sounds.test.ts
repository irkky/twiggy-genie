import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  configure,
  mountSounds,
  useSounds,
  effect,
  previewSound,
  orderSound,
  beginCapture,
  endCapture,
  speechActive,
} from "../../src/frontend/sound/effects";

const started = vi.fn(),
  ramp = vi.fn(),
  stop = vi.fn(),
  close = vi.fn(async () => {});
const param = {
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: ramp,
  exponentialRampToValueAtTime: vi.fn(),
};
class Audio {
  state = "running";
  currentTime = 0;
  close = close;
  createGain() {
    return { gain: param, connect() {} };
  }
  createOscillator() {
    return {
      connect() {},
      frequency: param,
      start: () => started("tone"),
      stop,
    };
  }
  createBufferSource() {
    return { connect() {}, start: () => started("clip"), stop };
  }
  async decodeAudioData() {
    return {};
  }
}
let unmount: () => void;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("AudioContext", Audio);
  let saved = "broken";
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_: string, data: string) => {
      saved = data;
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array([0]))),
  );
  unmount = mountSounds();
});
afterEach(() => {
  endCapture(false);
  speechActive(false);
  unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("defaults to silent and persists volume and category choices without autoplay", () => {
  effect("genie");
  expect(fetch).not.toHaveBeenCalled();
  configure({ enabled: true, volume: 40, rewards: false });
  effect("favourite");
  unmount();
  expect(close).toHaveBeenCalledOnce();
  unmount = mountSounds();
  expect(useSounds.getState().settings).toMatchObject({
    volume: 40,
    enabled: true,
    rewards: false,
  });
  expect(started).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("click"));
  effect("add");
  expect(ramp.mock.calls[0][0]).toBeCloseTo(0.036);
  configure({ enabled: false });
  expect(stop).toHaveBeenLastCalledWith();
  effect("PREPARING");
  expect(started).toHaveBeenCalledOnce();
});
it("previews without changing preferences and caches the decoded asset", async () => {
  previewSound("genie");
  await vi.waitFor(() => expect(started).toHaveBeenCalledWith("clip"));
  previewSound("genie");
  await vi.waitFor(() => expect(started).toHaveBeenCalledTimes(2));
  expect(fetch).toHaveBeenCalledOnce();
  expect(useSounds.getState().settings.enabled).toBe(false);
});
it("deduplicates confirmed order transitions and coalesces lower priority cues", () => {
  configure({ enabled: true, theme: "Minimal" });
  const update = { order_id: "a", status: "PLACED" } as const;
  orderSound(update);
  orderSound(update);
  effect("genie");
  effect("add");
  expect(started).toHaveBeenCalledOnce();
  orderSound({ ...update, status: "ACCEPTED" });
  expect(started).toHaveBeenCalledTimes(2);
  expect(fetch).not.toHaveBeenCalled();
});
it("discards pending audio on speech, mute, or a higher priority cue", async () => {
  configure({ enabled: true });
  effect("genie");
  speechActive(true);
  effect("DELIVERED");
  await new Promise((r) => setTimeout(r, 10));
  expect(started).not.toHaveBeenCalled();
  speechActive(false);
  effect("DELIVERED");
  configure({ enabled: false });
  await new Promise((r) => setTimeout(r, 10));
  expect(started).not.toHaveBeenCalled();
  configure({ enabled: true });
  effect("genie");
  effect("add");
  await new Promise((r) => setTimeout(r, 10));
  expect(started.mock.calls).toEqual([["tone"]]);
});
it("finishes the start sound before recording, suppresses cues until release", async () => {
  vi.useFakeTimers();
  configure({ enabled: true });
  const ready = vi.fn();
  const pending = beginCapture(new AbortController().signal).then(ready);
  await vi.advanceTimersByTimeAsync(150);
  expect(ready).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(30);
  await pending;
  effect("PREPARING");
  previewSound("genie");
  expect(started).toHaveBeenCalledOnce();
  endCapture(true);
  expect(started).toHaveBeenCalledTimes(2);
});
it("handles an unavailable device, blocked storage, and failed asset loading", async () => {
  vi.stubGlobal("localStorage", undefined);
  vi.stubGlobal("AudioContext", undefined);
  configure({ enabled: true });
  expect(useSounds.getState().warning).toMatch(/couldn/);
  vi.stubGlobal("AudioContext", Audio);
  vi.mocked(fetch).mockRejectedValueOnce(Error("offline"));
  previewSound("reward");
  await vi.waitFor(() => expect(started).toHaveBeenCalledWith("tone"));
  configure({ volume: 0 });
  previewSound("add");
  expect(started).toHaveBeenCalledOnce();
});
