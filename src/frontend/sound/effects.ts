import { create } from "zustand";
import { z } from "zod";
import type { Order } from "@/shared/types/order";

export const groups = {
  chat: "Chat responses",
  cart: "Cart interactions",
  orders: "Order updates",
  voice: "Voice interactions",
  rewards: "Rewards and group activity",
};
type Group = keyof typeof groups;
// Group, label, length in seconds, frequency contour for the minimal theme.
export const cues = {
  genie: ["chat", "Genie reply", 0.5, [660, 990]],
  add: ["cart", "Add to cart", 0.12, [330, 620]],
  remove: ["cart", "Remove from cart", 0.15, [550, 290]],
  PLACED: ["orders", "Order placed", 0.8, [520, 780]],
  ACCEPTED: ["orders", "Order accepted", 0.35, [700, 880]],
  PREPARING: ["orders", "Preparing food", 0.3, [740]],
  OUT_FOR_DELIVERY: ["orders", "Out for delivery", 0.6, [494, 622, 740]],
  DELIVERED: ["orders", "Delivered", 1, [523, 659, 784]],
  CANCELLED: ["orders", "Order cancelled", 0.4, [554, 415]],
  error: ["orders", "Action failed", 0.35, [350, 310]],
  start: ["voice", "Start listening", 0.15, [405, 540]],
  stop: ["voice", "Stop listening", 0.15, [540, 405]],
  favourite: ["rewards", "Favourite saved", 0.25, [830, 1046]],
  reward: ["rewards", "Offer applied", 0.4, [660, 830]],
  join: ["rewards", "Group member joined", 0.25, [440, 587]],
} as const satisfies Record<
  string,
  readonly [Group, string, number, readonly number[]]
>;
export type Cue = keyof typeof cues;
const clips: Partial<Record<Cue, string>> = {
  genie: "genie",
  PLACED: "placed",
  DELIVERED: "delivered",
  reward: "reward",
};
const schema = z.object({
  enabled: z.boolean(),
  volume: z.number().int().min(0).max(100),
  theme: z.enum(["Genie", "Minimal"]),
  chat: z.boolean(),
  cart: z.boolean(),
  orders: z.boolean(),
  voice: z.boolean(),
  rewards: z.boolean(),
});
type Settings = z.infer<typeof schema>;
const defaults: Settings = {
  enabled: false,
  volume: 70,
  theme: "Genie",
  chat: true,
  cart: true,
  orders: true,
  voice: true,
  rewards: true,
};
const key = "twig-sounds-v1";
export const useSounds = create(() => ({ settings: defaults, warning: "" }));

let context: AudioContext | undefined;
const decoded = new Map<string, Promise<AudioBuffer>>();
let active: AudioScheduledSourceNode | undefined;
let ticket = 0,
  priority = 0,
  until = 0;
let capture = false,
  speaking = false;
const heard = new Set<string>();

function stop() {
  ticket++;
  try {
    active?.stop();
  } catch {
    /* Already ended. */
  }
  active = undefined;
  priority = until = 0;
}
function unavailable() {
  useSounds.setState({
    warning:
      "Sound couldn’t start. Check browser audio settings or try Preview.",
  });
}
async function unlock() {
  try {
    const ctx = (context ??= new AudioContext());
    if (ctx.state !== "running") await ctx.resume();
    if (ctx === context && ctx.state === "running") {
      useSounds.setState({ warning: "" });
      return ctx;
    }
  } catch {
    unavailable();
  }
}
export function configure(change: Partial<Settings>) {
  const settings = { ...useSounds.getState().settings, ...change };
  stop();
  useSounds.setState({ settings, warning: "" });
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    /* private browsing */
  }
  if (settings.enabled && settings.volume) void unlock();
}
export function mountSounds() {
  function restore() {
    let settings = defaults;
    try {
      settings = schema.parse(JSON.parse(localStorage.getItem(key) ?? "null"));
    } catch {
      /* use defaults */
    }
    stop();
    useSounds.setState({ settings });
  }
  restore();
  const sync = (e: StorageEvent) => {
    if (e.key === key || e.key === null) restore();
  };
  const wake = () => {
    const { enabled, volume } = useSounds.getState().settings;
    if (enabled && volume && context?.state !== "running") void unlock();
  };
  window.addEventListener("storage", sync);
  window.addEventListener("click", wake, true);
  window.addEventListener("keydown", wake, true);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener("click", wake, true);
    window.removeEventListener("keydown", wake, true);
    stop();
    heard.clear();
    decoded.clear();
    void context?.close().catch(() => {});
    context = undefined;
  };
}

function clip(ctx: AudioContext, name: string) {
  let data = decoded.get(name);
  if (!data) {
    data = fetch("/sounds/" + name + ".wav")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.arrayBuffer();
      })
      .then((bytes) => ctx.decodeAudioData(bytes));
    decoded.set(name, data);
    data.catch(() => decoded.delete(name));
  }
  return data;
}
function tone(
  ctx: AudioContext,
  cue: Cue,
  gain: GainNode,
  level: number,
  seconds: number,
) {
  const oscillator = ctx.createOscillator();
  const notes = cues[cue][3];
  const glide = seconds <= 0.15;
  const step = glide ? seconds : seconds / notes.length;
  const start = ctx.currentTime;
  for (let i = 0; i < (glide ? 1 : notes.length); i++) {
    const t = start + i * step;
    oscillator.frequency.setValueAtTime(notes[i], t);
    if (glide)
      oscillator.frequency.exponentialRampToValueAtTime(
        notes[1]!,
        t + step * 0.7,
      );
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09 * level, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + step * 0.98);
  }
  return oscillator;
}

// A new cue can invalidate an earlier download. Never play stale audio over the mic.
async function play(cue: Cue, preview = false) {
  const { settings } = useSounds.getState();
  const [group, , duration] = cues[cue];
  const rank = preview
    ? 5
    : group === "voice"
      ? 4
      : group === "orders" || cue === "error"
        ? 3
        : group === "chat"
          ? 1
          : 2;
  const now = performance.now();
  if (
    capture ||
    speaking ||
    !settings.volume ||
    (!preview && (!settings.enabled || !settings[group])) ||
    (!preview &&
      (rank < priority || (rank === priority && rank < 3)) &&
      now < until)
  )
    return false;
  stop();
  const id = ticket;
  priority = rank;
  const file = settings.theme === "Genie" && clips[cue];
  const seconds =
    settings.theme === "Minimal" ? Math.min(0.22, duration) : duration;
  until = now + seconds * 1000;
  try {
    const ctx = preview ? await unlock() : context;
    if (!ctx || ctx.state !== "running" || ticket !== id) return false;
    const buffer = file
      ? await clip(ctx, file).catch(() => undefined)
      : undefined;
    if (
      ticket !== id ||
      capture ||
      speaking ||
      ctx.state !== "running" ||
      (!preview && performance.now() - now > 750)
    )
      return false;
    const level = settings.volume / 100;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    let source: AudioScheduledSourceNode;
    if (buffer) {
      const player = ctx.createBufferSource();
      player.buffer = buffer;
      gain.gain.setValueAtTime(level, ctx.currentTime);
      source = player;
    } else {
      source = tone(ctx, cue, gain, level, seconds);
    }
    active = source;
    until = performance.now() + seconds * 1000;
    source.connect(gain);
    source.start();
    source.stop(ctx.currentTime + seconds);
    return true;
  } catch {
    if (ticket === id) {
      stop();
      unavailable();
    }
    return false;
  }
}
export function effect(cue: Cue) {
  void play(cue);
}
export function previewSound(cue: Cue) {
  void play(cue, true);
}
export function orderSound(order: Pick<Order, "status" | "order_id">) {
  const id = order.order_id + "/" + order.status;
  if (heard.has(id)) return;
  if (heard.size >= 128) heard.delete(heard.values().next().value!);
  heard.add(id);
  effect(order.status);
}

export function speechActive(value: boolean) {
  speaking = value;
  if (value) stop();
}

export async function beginCapture(signal: AbortSignal) {
  stop();
  const played = await play("start");
  if (played) await new Promise((resolve) => setTimeout(resolve, 170));
  if (signal.aborted) return;
  stop();
  capture = true;
}
export function endCapture(finished: boolean) {
  capture = false;
  if (finished) effect("stop");
}
