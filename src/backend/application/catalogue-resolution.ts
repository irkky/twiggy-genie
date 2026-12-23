import type { Resolution } from "./nlu/entity";
import { key, distance } from "./nlu/lexical";

// Candidates must come from the scoped commerce search or displayed options.
// A lexical suggestion alone is never a resolved record.
type Candidate = { id: string; name: string; open: boolean };
type Match<T> = Resolution & { records: T[]; selected?: T };
type Criteria = {
  trustedId?: string;
  variant?: string;
  restaurantId?: string;
  cuisine?: string;
  truncated?: boolean;
};
export function resolveCatalogue<T extends Candidate>(
  text: string,
  records: readonly T[],
  criteria: Criteria = {},
): Match<T> {
  const needle = key(text);
  const variant = criteria.variant?.toLowerCase();
  const target = variant ? needle + " " + variant : needle;
  const terms = needle.split(" ");
  const ranked = records
    .slice(0, 120)
    .flatMap((record) => {
      if (criteria.trustedId && record.id !== criteria.trustedId) return [];
      if (
        criteria.restaurantId &&
        "restaurant_id" in record &&
        record.restaurant_id !== criteria.restaurantId
      )
        return [];
      if (
        criteria.cuisine &&
        "cuisine" in record &&
        key(String(record.cuisine)) !== key(criteria.cuisine)
      )
        return [];
      const name = key(record.name);
      if (variant && !name.endsWith(" " + variant)) return [];
      if (criteria.trustedId) return [{ record, score: 110 }];
      if (!needle) return [];
      if (name === target) return [{ record, score: 100 }];
      const base = name.replace(/ (regular|special|large|combo)$/, "");
      if (
        needle === "idli" &&
        name === "idli sambar" + (variant ? " " + variant : "")
      )
        return [{ record, score: 98 }];
      if (base === needle) return [{ record, score: 94 }];
      const words = base.split(" ");
      // Do not silently substitute a different numbered restaurant.
      if (
        /\d/.test(needle) &&
        needle.match(/\d+/g)?.join() !== name.match(/\d+/g)?.join()
      )
        return [];
      if (terms.every((term) => words.includes(term)))
        return [{ record, score: 85 }];
      if (terms.every((term) => words.some((w) => w.startsWith(term))))
        return [{ record, score: 74 }];
      const d = distance(needle, base);
      if (needle.length >= 4 && d <= Math.min(3, Math.floor(needle.length / 4)))
        return [{ record, score: 65 - d }];
      return [];
    })
    .sort((a, b) => b.score - a.score);
  const direct = ranked.filter((x) => x.score >= 98);
  const pool = direct.length ? direct : ranked;
  const eligible = pool.filter((x) => x.record.open);
  const choices = (eligible.length ? eligible : pool).map((x) => x.record);
  const unique =
    eligible.length === 1 &&
    eligible[0].score >= 98 &&
    !criteria.truncated &&
    records.length <= 120;
  return {
    status: !pool.length
      ? "not_found"
      : !eligible.length
        ? "unavailable"
        : unique
          ? "resolved"
          : "ambiguous",
    candidates: choices.slice(0, 5).map((x) => x.id),
    records: eligible.map((x) => x.record),
    selected: unique ? eligible[0].record : undefined,
  };
}
