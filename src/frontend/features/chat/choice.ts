import type { Message } from "@/shared/types/message";

// Compare only offers on this card, with no claim about the rest of the menu.
export function featuredChoice(msg: Message, hi: boolean) {
  const foods = msg.foods ?? [];
  const food = foods.find((d) => d.id === msg.choiceId);
  if (!food?.open || msg.phase !== "suggest") return;
  const others = foods.filter((d) => d.id !== food.id && d.open);
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const saving = Math.min(...others.map((d) => d.price)) - food.price;
  const faster = Math.min(...others.map((d) => d.eta)) - food.eta;
  let reason = "";
  if (others.length && saving > 0)
    reason = tr(
      "₹" + saving + " less than the next cheapest",
      "अगले सस्ते विकल्प से ₹" + saving + " कम",
    );
  else if (others.length && faster > 0)
    reason = tr(
      faster + " min faster than the next fastest",
      "अगले विकल्प से " + faster + " मिनट जल्दी",
    );
  else if (others.length && others.every((d) => d.rating < food.rating))
    reason = tr("Highest rating of these picks", "इनमें सबसे अच्छी रेटिंग");
  else if (msg.search && food.price * msg.search.qty <= msg.search.budget) {
    const total = food.price * msg.search.qty;
    reason = tr(
      "₹" + total + " of your ₹" + msg.search.budget + " budget",
      "₹" + msg.search.budget + " के बजट में ₹" + total,
    );
  } else
    reason = tr(
      "Rated " + food.rating.toFixed(1) + "/5 · " + food.eta + " min ETA",
      "रेटिंग " + food.rating.toFixed(1) + "/5 · " + food.eta + " मिनट",
    );
  return { id: food.id, label: tr("Genie’s choice", "जीनी की पसंद"), reason };
}
