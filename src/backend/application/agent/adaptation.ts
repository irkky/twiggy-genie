import { cravingFor } from "../nlu/craving";
import { parseTurn } from "../nlu/parse";
import { dishTerms } from "../../../shared/constants/dish-terms";
import type { Message } from "../../../shared/types/message";
import { hash } from "../../infrastructure/security/digest";
import type { Understanding } from "../nlu/understand";
import { freshness, type State } from "./state";

// Only a standalone, unknown nickname can be learned. Never replay a command.
function nickname(text: string) {
  const name = text
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/[.!?।]+$/, "")
    .replace(/^(?:show me|find|show|mujhe) /, "")
    .replace(/ dikhao$/, "");
  if (!/^[\p{L}\p{M}]{4,32}$/u.test(name)) return;
  const p = parseTurn(name);
  if (
    !cravingFor(p) &&
    p.primary === "unknown" &&
    !p.issues.length &&
    !p.reference &&
    !p.negated &&
    !p.retrieval &&
    !p.action.quantity &&
    !p.limits.exclude.length
  )
    return hash(name);
}
export type Adaptation = {
  key: string;
  dish: string;
  kind: "corrected" | "reused";
};
export function recall(
  text: string,
  s: State,
  now: number,
): Adaptation | undefined {
  const history = s.learning;
  if (!history || s.pending || s.edit || s.swap || s.awaiting || s.approval)
    return;
  const correction = text
    .trim()
    .toLowerCase()
    .match(
      /^(?:i meant|i mean|no[,]? i meant|mera matlab|मेरा मतलब) ([a-z ]+?)(?: tha| था)?[.!?।]*$/u,
    )?.[1];
  if (
    correction &&
    history.miss?.learnable &&
    history.miss.until > now &&
    dishTerms.includes(correction)
  ) {
    return { kind: "corrected", key: history.miss.key, dish: correction };
  }
  const key = nickname(text);
  const entry = history.aliases.find((x) => x.key === key);
  if (entry && dishTerms.includes(entry.dish))
    return { ...entry, kind: "reused" };
}
export function verified(
  adapted: Adaptation | undefined,
  msg: Message,
): adapted is Adaptation {
  return !!(
    adapted &&
    msg.phase === "suggest" &&
    msg.foods?.some((d) => d.name.toLowerCase().includes(adapted.dish))
  );
}
export function remember(
  previous: State,
  next: State,
  turn: Understanding,
  msg: Message,
  adapted: Adaptation | undefined,
  now: number,
) {
  if (next.tracking?.operation === "reset" || turn.primary === "reset") {
    delete next.learning;
    return;
  }
  const aliases = previous.learning?.aliases ?? [];
  if (verified(adapted, msg)) {
    next.learning = {
      aliases: [
        ...aliases.filter((a) => a.key !== adapted.key),
        { key: adapted.key, dish: adapted.dish },
      ].slice(-8),
    };
    return;
  }
  const unknown =
    turn.primary === "unknown" &&
    turn.objectives[0]?.id === "unknown" &&
    turn.issues.length === 1 &&
    turn.issues[0] === "uncertain request";
  const miss =
    (msg.phase === "clarify" && unknown) ||
    (msg.phase === "alternative" &&
      !msg.foods?.length &&
      turn.primary === "search");
  if (
    !adapted &&
    miss &&
    turn.objectives.length === 1 &&
    !turn.negated &&
    !previous.pending &&
    !previous.edit &&
    !previous.swap &&
    !previous.awaiting
  ) {
    const alias =
      unknown || turn.inferred?.query ? nickname(turn.original) : undefined;
    const key = alias ?? hash(turn.normalized.toLowerCase());
    const prior = previous.learning?.miss;
    next.learning = {
      aliases,
      miss: {
        key,
        learnable: !!alias,
        until: now + freshness,
        repeated: prior?.key === key && prior.until > now,
      },
    };
  } else if (aliases.length) next.learning = { aliases };
  else delete next.learning;
}
