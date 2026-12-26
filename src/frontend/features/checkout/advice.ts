import { allowed } from "../../../shared/dietary";
import { offers, quoteOffer } from "../../../shared/offers";
import { familyName } from "../../../shared/recommendations";
import type { Cart } from "../../../shared/types/cart";
import type { Food } from "../../../shared/types/food";
import type { Profile } from "../../../shared/types/profile";

export function bestOffer(subtotal: number) {
  return offers
    .flatMap(({ code }) => quoteOffer(code, subtotal) ?? [])
    .sort((a, b) => b.discount - a.discount)[0];
}

function pairing(food: Food) {
  if (
    /vada|chaat|puri|custard|brownie|chikki|jamun|rasmalai|salad/i.test(
      food.name,
    )
  )
    return 2;
  return /rice|paratha|idli/i.test(food.name) ? 1 : 0;
}

// Project each change with the selected coupon, including loss of eligibility.
// No change is applied until requested, and a new server preview is mandatory.
export function checkoutAdvice(cart: Cart, menu: Food[], profile: Profile) {
  const subtotal = cart.offer?.subtotal ?? cart.total;
  const best = bestOffer(subtotal);
  const conflict = cart.items.find((d) => !allowed(d, profile) || !d.open);
  if (conflict || cart.group || cart.locked || !cart.items.length)
    return { best, conflict };
  const candidates = menu.filter(
    (d) =>
      d.open &&
      d.restaurant_id === cart.items[0].restaurant_id &&
      allowed(d, profile) &&
      !cart.items.some((i) => i.id === d.id),
  );
  const withOffer = (sum: number) =>
    sum - (cart.offer ? (quoteOffer(cart.offer.code, sum)?.discount ?? 0) : 0);
  const swaps = cart.items
    .filter((line) => line.mine)
    .flatMap((line) =>
      candidates.map((dish) => {
        const sum = subtotal + (dish.price - line.price) * line.quantity;
        const total = withOffer(sum);
        return {
          dish,
          line,
          total,
          saving: cart.total - total,
          losesOffer: !!cart.offer && !quoteOffer(cart.offer.code, sum),
        };
      }),
    )
    .filter((s) => s.saving > 0)
    .sort((a, b) => b.saving - a.saving || b.dish.rating - a.dish.rating);
  const extras = candidates
    .filter((d) => !cart.items.some((i) => familyName(i) === familyName(d)))
    .map((dish) => {
      const sum = subtotal + dish.price;
      const offer = bestOffer(sum);
      const unlock =
        offer && subtotal < offers.find((o) => o.code === offer.code)!.minimum
          ? offer
          : undefined;
      return { dish, total: withOffer(sum), unlock };
    })
    .filter((x) => x.total <= cart.budget)
    .sort(
      (a, b) =>
        Number(!!b.unlock) - Number(!!a.unlock) ||
        pairing(b.dish) - pairing(a.dish) ||
        a.total - b.total,
    );
  return { best, swap: swaps[0], extra: extras[0], conflict };
}
