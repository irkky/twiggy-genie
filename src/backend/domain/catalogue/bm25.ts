import { searchName } from "../../../shared/constants/food-search";
import type { Food } from "../../../shared/types/food";

// One document per dish family. Portion variants and repeated restaurants
// should not change how rare a query term is.
export function bm25(menu: Food[], terms: string[]) {
  if (!menu.length) return () => 0;
  const docs = new Map<string, string[]>();
  for (const d of menu) {
    const name = searchName(d);
    if (!docs.has(name)) docs.set(name, name.split(/\s+/));
  }
  const documents = [...docs.values()];
  const average =
    documents.reduce((sum, words) => sum + words.length, 0) / documents.length;
  const weights = [...new Set(terms)].map((term) => {
    const df = documents.filter((words) => words.includes(term)).length;
    return {
      term,
      idf: Math.log1p((documents.length - df + 0.5) / (df + 0.5)),
    };
  });
  const k = 1.2,
    b = 0.75;
  const scores = new Map<string, number>();
  for (const [name, words] of docs) {
    let score = 0;
    for (const { term, idf } of weights) {
      const count = words.filter((word) => word === term).length;
      score +=
        (idf * count * (k + 1)) /
        (count + k * (1 - b + (b * words.length) / average));
    }
    scores.set(name, score);
  }
  return (dish: Food) => scores.get(searchName(dish)) ?? 0;
}
