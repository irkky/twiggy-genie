import { injection, type Parsed } from "./parse";
import { names } from "./actions";
import { registry, type IntentName } from "./registry";
import type { SearchContext } from "./contract";
import type { segment } from "./segments";

type Part = ReturnType<typeof segment>[number];
const operation =
  /\b(?:remove|removed|clear|cleared|empty|add|added|delete|deleted|cancel|cancelled|order|buy|checkout|reorder|repeat|make it|make that|increase|decrease|replace|change|swap|confirm|hata)\b|हटा|जोड़|खाली|रद्द/;
const information =
  /^(?:(?:please )?(?:tell me |explain )?(?:how (?:can|do|would|to|could)|can|could|may|should|would|is it possible|am i able|what (?:if|happens)|whether|are you able|kya)\b|क्या|अगर.*क्या)|\b(?:possible to|allowed to|able to|can be|could be|can i)\b/;
const hypothetical =
  /\b(?:if|unless|when|depending on|in case|provided|assuming|maybe|might|suppose|imagine|hypothetically|agar|would happen|only when|as long as)\b|अगर|यदि/;
const negation =
  /\b(?:do not|don['’]?t|never|mat|nahi[n]? (?:kar|add|order|hata)|not to|without (?:adding|removing|placing|clearing)|not (?:add|remove|clear|cancel|order))\b|मत |नहीं कर/;
const unavailable =
  /\b(?:refund|book a table|reservation|change (?:my |the )?address|pay using|send money|transfer money|another user|someone else's|other user|log in as)\b/;

function identify(p: Parsed, c: SearchContext): IntentName {
  const t = p.canonical,
    raw = p.normalized.toLowerCase();
  if (injection.test(raw)) return "policy";
  if (p.primary === "unsupported" || unavailable.test(t)) return "unsupported";
  if (
    (operation.test(t) || operation.test(raw)) &&
    (p.question ||
      information.test(t) ||
      information.test(raw) ||
      /\b(?:removed|deleted|cancelled)\b/.test(t)) &&
    !["history", "track"].includes(p.primary)
  )
    return "capability";
  if (c.editing && p.primary === "select") return "edit";
  if (p.primary === "affirm" && c.pending) return "confirm";
  if (/^do it[.! ]*$/.test(t)) return "affirm";
  if (
    p.primary === "repeat" &&
    /\b(order|add|get me|reorder|repeat|same as last|i.ll have)\b/.test(t) &&
    !/\b(show|what|suggest|which)\b/.test(t)
  )
    return "reorder";
  if (p.limits.removeBudget || p.limits.removeTime) return "refine";
  if (
    /\b(?:restaurants?|eateries)\b/.test(t) &&
    /compare|versus|\bvs\b/.test(t)
  )
    return "restaurantCompare";
  if (
    (p.primary === "search" &&
      (p.restaurant || /\b(?:restaurants?|menu)\b/.test(t))) ||
    (p.primary === "unknown" && /\brestaurants?\b/.test(t))
  )
    return "restaurants";
  if (
    p.primary === "search" &&
    /\b(?:recommend|suggest|dinner|breakfast|lunch|ideas)\b/.test(t)
  )
    return "recommend";
  if (p.primary === "edit" && p.action.swap) return "replace";
  if (/\b(remove|hata|delete)\b/.test(t) && !p.question) return "remove";
  if (
    p.primary === "search" &&
    !p.entities.dish &&
    !p.entities.cuisine &&
    !p.restaurant &&
    (c.previousSearch || c.choices?.length) &&
    (p.limits.amount != null ||
      p.limits.minutes ||
      p.limits.exclude.length ||
      p.limits.diet ||
      p.limits.spicy ||
      p.limits.mild)
  )
    return "refine";
  if (p.primary === "unknown" && /^(actually|i meant|instead)\b/.test(t))
    return "correct";
  return p.primary;
}

export function classify(parts: Part[], ctx: SearchContext) {
  const nodes = parts.map(({ parsed: p, text, link }, i) => {
    const id = identify(p, ctx),
      policy = registry[id];
    const raw = text.toLowerCase();
    const conditional =
      hypothetical.test(raw) || hypothetical.test(p.canonical);
    const negative = negation.test(raw) || p.issues.includes("negated action");
    const status: "negated" | "conditional" | "affirmative" | "superseded" =
      negative ? "negated" : conditional ? "conditional" : "affirmative";
    const targets = Array.from(
      p.canonical.matchAll(new RegExp(names.source, "g")),
      (m) => m[0],
    );
    const implicit =
      !!p.reference ||
      /^(?:affirm|select|confirm|refine|correct)$/.test(id) ||
      !/\b(?:add|order|remove|show|find|track|cancel|suggest|compare|clear|replace|review|help|search)\b|दिखा|जोड़|हटा|dikhao|hata/.test(
        raw,
      );
    return {
      id,
      ...policy,
      segment: text,
      link,
      role: i ? "secondary" : "primary",
      status: status as typeof status | "superseded",
      relation: "independent" as
        | "independent"
        | "sequential"
        | "conditional"
        | "correction"
        | "conflict",
      dependsOn: [] as number[],
      explicit: !implicit,
      targets,
      entities: p.entities,
      limits: p.limits,
      reference: p.reference,
      exclusions: p.exclusions,
      issues: [...p.issues],
      parsed: p,
    };
  });
  const multi = nodes.length > 1;
  for (const [i, node] of nodes.entries()) {
    const { id, parsed: p, link } = node;
    const prev = nodes[i - 1];
    const issues = node.issues;
    if (p.fuzzy && multi && nodes.some((n) => n.execution === "write"))
      issues.push("unresolved target");
    if (!node.supported) issues.push("unsupported");
    if (node.status === "negated" && (node.execution !== "read" || multi))
      issues.push("negated action");
    if (id === "capability" && node.status === "affirmative") issues.length = 0;
    if (
      id === "affirm" &&
      ((!ctx.choices?.length && !ctx.cart.length && ctx.topic !== "cart") ||
        /^do it/.test(p.canonical))
    )
      issues.push("missing goal");
    if (
      node.execution === "write" &&
      id !== "replace" &&
      node.targets.length > 1
    )
      issues.push("multiple dishes");
    if (
      node.execution === "write" &&
      /\b(?:later|not now|on condition|only if|perhaps|possibly|would like to know|explain|wondering|pretend|simulate|hypothetical|example|for example|imagine|not yet|wait)\b|["“”]/i.test(
        node.segment,
      )
    )
      issues.push("uncertain request");
    if (
      id === "reorder" &&
      /^same as before/i.test(node.segment) &&
      (ctx.choices?.length || ctx.topic === "cart")
    )
      issues.push("missing goal");
    if (
      id === "remove" &&
      p.entities.dish &&
      !/^(?:please )?remove (?:the |my )?ITEM(?: from (?:my |the )?cart)?(?: please)?[.! ]*$/.test(
        p.canonical.replace(names, "ITEM"),
      )
    )
      issues.push("missing target");
    if (
      node.execution === "write" &&
      /\b(?:extra|customize|substitute|except for|without paying|or else)\b/.test(
        p.canonical,
      )
    )
      issues.push("partial request");
    if (id === "correct") issues.push("missing correction");
    if (
      id === "remove" &&
      !p.entities.dish &&
      p.index == null &&
      !/^(?:please )?(?:remove|hata) (?:it|that|this|the item|my item)(?: please)?[.! ]*$/.test(
        p.canonical,
      )
    )
      issues.push("missing target");
    if (
      node.execution === "write" &&
      /\b(?:and|then|aur|also|but)\s*$/i.test(node.segment)
    )
      issues.push("partial request");
    if (prev && prev.supported && node.supported) {
      if (
        /^(actually|instead|i meant)\b/i.test(node.segment) ||
        (node.status === "negated" && prev.id === id)
      ) {
        prev.status = "superseded";
        node.relation = "correction";
        issues.push("correction");
      } else if (
        link === "after" ||
        (link === "before" && nodes.length > 2) ||
        nodes
          .slice(0, i)
          .some(
            (n) =>
              n.execution === "write" &&
              node.execution === "write" &&
              (n.id === "clear" ||
                id === "clear" ||
                n.targets.some((x) => node.targets.includes(x))),
          )
      ) {
        node.relation = "conflict";
        issues.push("conflicting actions");
      } else if (
        node.status === "conditional" ||
        p.reference ||
        /then|before|phir|फिर/.test(link) ||
        node.execution === "write" ||
        (id === "cart" &&
          nodes.slice(0, i).some((n) => n.execution === "write"))
      ) {
        node.dependsOn = [i - 1];
        node.relation =
          node.status === "conditional" ? "conditional" : "sequential";
      }
    }
    if (
      multi &&
      node.reference &&
      id === "add" &&
      (!prev || prev.id !== "search")
    )
      issues.push("missing selection");
    if (node.status === "conditional" && (multi || node.execution !== "read")) {
      if (!(
        id === "add" &&
        prev?.id === "search" &&
        /^add (?:it|that) (?:only )?if (?:the )?(?:delivery|it arrives) (?:is )?within \d+ min(?:ute)?s?[.! ]*$/.test(
          p.canonical,
        ) &&
        p.limits.minutes
      )) {
        issues.push("condition");
      } else node.issues = issues.filter((x) => x !== "uncertain request");
    }
    if (
      multi &&
      (node.execution === "confirmation" ||
        id === "affirm" ||
        id === "cancel" ||
        id === "decline")
    )
      node.issues.push("separate confirmation");
  }

  return nodes;
}
export type Objective = ReturnType<typeof classify>[number];
