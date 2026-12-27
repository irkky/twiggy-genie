import { effect } from "@/frontend/sound/effects";
import { create } from "zustand";
import type { Food } from "@/shared/types/food";
import type { Message } from "@/shared/types/message";
export type UI = {
  page: string;
  sheet: string;
  notice: string | { error: string };
  recent: string[];
  places: string[];
  selected?: Food;
  restaurant?: string;
  thread?: string;
  justPlaced?: string;
  trackingId?: string;
  messages: Message[];
  chatSession: number;
  sending?: symbol;
  prefill: string;
};
export const useUI = create<UI>(() => ({
  recent: [],
  places: [],
  page: "Genie",
  sheet: "",
  notice: "",
  messages: [],
  chatSession: 0,
  prefill: "",
}));
export const set = useUI.setState;
export const show = (sheet: string) => set({ sheet });
export const go = (page: string) => {
  const fragment = page === "Genie" ? "" : "#" + page;
  if (location.hash !== fragment || location.search)
    history.pushState(null, "", "/" + fragment);
  set({ page, sheet: "", justPlaced: undefined });
  window.scrollTo(0, 0);
};
export const fail = (e: unknown) => {
  effect("error");
  reportError(e);
};
export const reportError = (e: unknown) => {
  set({ notice: { error: e instanceof Error ? e.message : String(e) } });
};
export const fresh = () => {
  set((s) => ({
    thread: undefined,
    messages: [],
    prefill: "",
    sending: undefined,
    chatSession: s.chatSession + 1,
  }));
  localStorage.removeItem("twig-thread");
  go("Genie");
};

function remember(ids: string[], id: string) {
  return [id, ...ids.filter((x) => x !== id)].slice(0, 8);
}
export function openDish(d: Food) {
  set((s) => ({
    sheet: "Dish details",
    selected: d,
    recent: remember(s.recent, d.id),
    places: remember(s.places, d.restaurant_id),
  }));
}
export function openMenu(id: string) {
  set((s) => ({
    sheet: "Restaurant menu",
    restaurant: id,
    places: remember(s.places, id),
  }));
}
