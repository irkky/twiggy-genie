import type { SearchControl } from "../../../shared/schemas/chat";
import { controlText } from "../../../shared/search-control";
import type { SearchContext } from "../../../shared/types/message";
import type { Profile } from "../../../shared/types/profile";
import { check } from "../../domain/problem";
import type { Send } from "../nlu/contract";
import type { MCP, State } from "./agent-types";
import { stricterDiet } from "./preferences";
import { freshness } from "./state";
import { prepareTurn } from "./turn";

export function awaitingAction(state: State) {
  return !!(
    state.pending ||
    state.approval ||
    state.edit ||
    state.swap ||
    state.replacement ||
    state.quantityChoice ||
    state.removal ||
    state.choiceTask ||
    state.awaiting
  );
}
// Publish a small, expiring view of verified dialogue state. Never expose
// pending approvals, internal slots, addresses or the full search history.
export function searchContext(
  s: State,
  p: Profile,
  now: number,
): SearchContext | undefined {
  if (s.topic !== "offers" || !s.tracking || awaitingAction(s)) return;
  const until = s.display?.until ?? s.tracking.updated + freshness;
  if (until <= now || (s.options?.length && !s.display)) return;
  const f = s.filters;
  const focus = s.options?.find((d) => d.id === s.focus);
  return {
    until,
    budget: s.cap ?? p.budget,
    each: s.unitCap,
    qty: s.qty ?? 1,
    diet: stricterDiet(p.diet, f?.diet) ?? p.diet,
    excluded: [
      ...new Set([
        ...p.allergens,
        ...(f?.exclude_allergens ?? []),
        ...(s.omitted ?? []),
      ]),
    ],
    eta: f?.max_eta,
    spice:
      f?.min_spice === 4 ? "spicy" : f?.max_spice === 2 ? "mild" : undefined,
    focus: focus && {
      id: focus.id,
      name: focus.name,
      restaurant: focus.restaurant,
    },
  };
}

export async function prepareControl(
  action: SearchControl,
  text: string,
  hi: boolean,
  p: Profile,
  s: State,
  m: MCP,
  send: Send,
  now = Date.now(),
) {
  const expired = hi
    ? "नए विकल्प खोजें और फिर कोशिश करें।"
    : "Search again to refresh these choices.";
  check(searchContext(s, p, now), expired, 409);
  const position =
    action.kind === "dish"
      ? (s.options?.findIndex((d) => d.id === action.id) ?? -1)
      : -1;
  const dish = s.options?.[position];
  if (action.kind === "dish") check(dish && s.display, expired, 409);
  check(text === controlText(action, hi, dish?.name), expired, 409);

  // Use canonical input for slot tracking, independently of the interface language.
  const prepared = await prepareTurn(
    controlText(action, false, dish?.name),
    p,
    s,
    m,
    send,
    undefined,
    now,
    action.kind === "dish"
      ? {
          kind: "details",
          position: position + 1,
          question: action.question,
        }
      : { kind: "refine" },
  );
  prepared.readOnly = true;
  prepared.language = hi ? "hi" : "en";
  if (action.kind === "dish") return prepared;

  const { plan } = prepared;
  const draft = plan.draft;
  delete draft.spiceOffer;
  if (action.kind === "spice") {
    delete draft.casualSpice;
    if (action.value === "any") {
      delete draft.filters?.min_spice;
      delete draft.filters?.max_spice;
      plan.slots = s.tracking?.slots.filter((slot) => slot.kind !== "spice");
    }
  }
  // Remove only the relative comparison superseded by this explicit edit.
  if (draft.browse) {
    const field =
      action.kind === "spice"
        ? "spice_level"
        : action.kind === "eta"
          ? "eta"
          : "price";
    draft.browse.bounds = draft.browse.bounds.filter((b) => b.field !== field);
    if (draft.browse.style)
      prepared.personal = {
        kind: draft.browse.style,
        craving: draft.browse.craving,
        retrieval: draft.browse.retrieval,
        refine: true,
        more: false,
        forWeather: false,
        at: now,
      };
  }
  return prepared;
}
