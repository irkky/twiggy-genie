import { resolvedInput, type Operation } from "./operation";
import { replacementRequest } from "./replacement-request";
import type { Cart } from "../../../shared/types/cart";
import { recall, remember } from "./adaptation";
import type { MCP, State } from "./agent-types";
import { isMemory, personalRequest } from "../nlu/personal";
import type { Weather } from "../../../shared/recommendations";
import type { Craving } from "../../../shared/constants/recommendations";
import type { PersonalRequest } from "../nlu/personal";
import { expire, type Outcome } from "./state";
import { planTurn, transition } from "./transition";
import { interpretMessage } from "./input";
import { slotReply } from "./slots";
import { changeRequest } from "../nlu/changes";
import type { Interpreter, Send } from "../nlu/contract";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { Tool } from "../../../shared/contracts/mcp-tools";
import { Problem } from "../../domain/problem";

export type ComposeSuggestion = (
  foods: NonNullable<Message["foods"]>,
) => Promise<string | undefined>;
export type PersonalTurn = {
  kind: PersonalRequest;
  craving?: Craving;
  retrieval?: NonNullable<State["browse"]>["retrieval"];
  like?: string;
  weather?: Weather | null;
  at: number;
  more: boolean;
  refine: boolean;
  forWeather: boolean;
};

export async function prepareTurn(
  text: string,
  p: Profile,
  state: State,
  m: MCP,
  send: Send,
  interpret?: Interpreter,
  now = Date.now(),
  operation?: Operation,
  cartSnapshot?: Cart,
) {
  const requestedOrder =
    /^track order #([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i
      .exec(text.trim())?.[1]
      .toLowerCase();
  if (requestedOrder) {
    text = "track my order";
    interpret = undefined;
  }
  const previous = expire(state, p.city, now);
  if (!operation) {
    const request = replacementRequest(text, previous);
    if (request) operation = { kind: "replace", request };
  }
  if (operation?.kind === "replace" && !cartSnapshot)
    cartSnapshot = (await m.call("view_cart")).cart;
  const command = operation
    ? undefined
    : changeRequest(text, {
        ...previous,
        query: previous.filters?.query,
        cart: previous.topic === "cart",
      });
  const answer = operation || command ? undefined : slotReply(text, previous);
  const request =
    operation || command || answer ? undefined : personalRequest(text);
  const adapted =
    operation || command || answer || request
      ? undefined
      : recall(text, previous, now);
  const input = operation
    ? resolvedInput(text, operation, previous, p.city, cartSnapshot)
    : await interpretMessage(
        command?.query ??
          answer?.query ??
          request?.query ??
          (adapted ? "show me " + adapted.dish : text),
        p,
        previous,
        m,
        send,
        command || answer || request || adapted ? undefined : interpret,
      );
  const plan: ReturnType<typeof planTurn> = operation
    ? {
        draft: structuredClone(previous),
        goal:
          operation.kind === "refine" || operation.kind === "discover"
            ? "discover"
            : operation.kind === "confirm" || operation.kind === "review"
              ? "checkout"
              : operation.kind === "track" ||
                  operation.kind === "history" ||
                  operation.kind === "receipt"
                ? "track"
                : operation.kind === "compare" || operation.kind === "details"
                  ? "compare"
                  : "cart",
      }
    : planTurn(previous, input.turn, now, command?.kind, command?.target);
  if (!plan.reply && input.turn.validation === "valid") {
    if (command?.omit) {
      const omitted = [...new Set([...(previous.omitted ?? []), command.omit])];
      if (omitted.length > 12) {
        plan.operation = "clarify";
        plan.reply = {
          role: "assistant",
          phase: "clarify",
          text: "Too many excluded dishes. Reset the search to start again.",
        };
      } else plan.draft.omitted = omitted;
    }
    if (answer?.qty) plan.draft.qty = answer.qty;
  }
  if (
    !operation &&
    input.turn.objectives.length === 1 &&
    input.turn.primary === "edit" &&
    previous.topic === "offers" &&
    !previous.options?.length &&
    input.turn.action.quantity != null &&
    !input.turn.entities.dish &&
    !previous.edit &&
    !previous.swap &&
    !answer
  ) {
    plan.operation = "clarify";
    plan.reply = {
      role: "assistant",
      phase: "clarify",
      text: "Which dish should I change? I haven’t changed your cart.",
    };
  }
  if (command?.kind === "quantity" && command.quantity) {
    plan.goal = previous.tracking?.goal;
    plan.draft.qty = command.quantity;
    plan.slots = previous.tracking?.slots.map((x) =>
      x.kind === "quantity" ? { ...x, value: command.quantity! } : x,
    );
    plan.reply = {
      role: "assistant",
      text:
        "I’ll use " + command.quantity + " portions. Which dish should I add?",
      phase: "clarify",
      foods: previous.options,
    };
  }
  if (command?.kind === "quantity" && command.prior) {
    const cart = (await m.call("view_cart")).cart;
    const owned = cart.items.filter((x) => x.mine);
    if (owned.length !== 1 || owned[0].quantity !== command.prior) {
      plan.operation = "clarify";
      plan.reply = {
        role: "assistant",
        text: "Which cart line should I change? Please check its current quantity.",
        phase: "clarify",
      };
    } else input.snapshot = cart;
  }
  const { turn } = input;
  let personal: PersonalTurn | undefined;
  if (
    !operation &&
    !plan.reply &&
    turn.validation === "valid" &&
    turn.objectives.length === 1
  ) {
    const unqualified =
      !turn.entities.dish &&
      !turn.entities.cuisine &&
      !turn.restaurant &&
      !turn.action.quantity &&
      !turn.inferred &&
      !turn.rank;
    const broad =
      unqualified &&
      turn.primary === "search" &&
      turn.objectives[0].id === "recommend" &&
      /\b(suggest|recommend)\b/.test(turn.canonical) &&
      !turn.reference &&
      !turn.limits.servingCounts.length &&
      !turn.limits.removeBudget &&
      !turn.limits.removeTime &&
      !answer &&
      !command;
    if (request && isMemory(request.kind)) {
      // Memory questions leave the current search and its restrictions in place.
      plan.draft = structuredClone(previous);
      plan.draft.awaiting = undefined;
      plan.goal = previous.tracking?.goal ?? "information";
      plan.suspended = previous.tracking?.suspended;
      plan.operation = "update";
      plan.slots = previous.tracking?.slots;
    }
    const more =
      /^(?:show (?:me )?)?more(?: options| choices| dishes)?[.!? ]*$/.test(
        turn.canonical,
      );
    const follow =
      previous.topic === "offers" &&
      previous.browse?.style &&
      unqualified &&
      (turn.objectives[0].id === "refine" || command?.omit || more || answer)
        ? previous.browse.style
        : undefined;
    if (request || broad || follow || turn.craving || turn.retrieval)
      personal = {
        kind:
          request?.kind ??
          (broad || turn.craving || turn.retrieval
            ? "personal"
            : (follow ?? "personal")),
        retrieval:
          turn.retrieval ??
          (follow && !request && !turn.craving
            ? previous.browse?.retrieval
            : undefined),
        craving:
          turn.craving ??
          (follow && !request && !turn.retrieval
            ? previous.browse?.craving
            : undefined),
        more,
        refine: !!follow && !more && !request,
        forWeather: /\bweather\b|मौसम/i.test(text),
        like: request?.like,
        at: now,
      };
  }
  return {
    language: undefined as
      import("../nlu/proposal").Proposal["language"] | undefined,
    operation,
    readOnly: false,
    localized: operation?.kind === "replace",
    requestedOrder,
    adapted,
    compose: undefined as ComposeSuggestion | undefined,
    personal,
    previous,
    plan,
    ...input,
    refine: !!answer || !!command?.omit,
    omitted: command?.omit,
    preparedAt: now,
  };
}
export type Prepared = Awaited<ReturnType<typeof prepareTurn>>;

export function readOnlyTool(tool: string) {
  return [
    "view_cart",
    "get_menu",
    "get_recommendations",
    "search_restaurants",
    "get_order_history",
    "track_order",
  ].includes(tool);
}
export async function runTurn(
  state: State,
  prepared: Prepared,
  m: MCP,
  execute: (draft: State, tools: MCP) => Promise<Message>,
  now = Date.now(),
) {
  const { previous, plan, turn } = prepared;
  const events: Outcome[] = [];
  const observed: MCP = {
    call: async <T extends Tool>(
      tool: T,
      args: Record<string, unknown> = {},
    ) => {
      if (
        (prepared.readOnly ||
          turn.source === "hybrid" ||
          prepared.adapted ||
          turn.fuzzy ||
          prepared.compose ||
          prepared.personal?.retrieval) &&
        !readOnlyTool(tool)
      )
        throw new Problem("Please choose a dish or review your cart first.");
      const target =
        typeof args.dish_id === "string" ? args.dish_id : undefined;
      try {
        const result = await m.call(tool, args);
        events.push({
          tool,
          status:
            "requires_second_confirmation" in result &&
            result.requires_second_confirmation
              ? "challenge"
              : "ok",
          target,
        });
        return result;
      } catch (e) {
        events.push({ tool, status: "failed", target });
        throw e;
      }
    },
  };
  let msg: Message;
  try {
    if (
      (previous.approval && previous.approval.until <= now) ||
      (previous.display && previous.display.until <= now && turn.reference)
    ) {
      plan.operation = "clarify";
      plan.draft = expire(previous, previous.city!, now);
      msg = {
        role: "assistant",
        phase: "clarify",
        text: "That context expired. Please review your cart or request fresh choices.",
      };
    } else msg = plan.reply ?? (await execute(plan.draft, observed));
  } catch (e) {
    if (!(e instanceof Problem)) throw e;
    msg = { role: "assistant", phase: "blocked", text: e.message };
  }
  const next = transition(previous, turn, plan, msg, events, now);
  remember(previous, next, turn, msg, prepared.adapted, now);
  if (prepared.personal?.kind === "forget") delete next.learning;
  for (const k of Object.keys(state) as (keyof State)[]) delete state[k];
  Object.assign(state, next);
  return msg;
}
