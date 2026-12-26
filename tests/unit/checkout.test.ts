import type { Order } from "../../src/shared/types/order";
import {
  filterOrders,
  isActive,
  reconcileOrders,
} from "../../src/frontend/features/orders/orderState";
import { expect, it } from "vitest";
import { quoteOffer } from "../../src/shared/offers";
import {
  checkoutAdvice,
  bestOffer,
} from "../../src/frontend/features/checkout/advice";
import { profileSchema } from "../../src/shared/schemas/profile";
import type { Cart } from "../../src/shared/types/cart";
import type { Food } from "../../src/shared/types/food";
import { demoCheckout, feedback } from "../../src/shared/schemas/order";
it("enforces offer thresholds, rounding and caps", () => {
  expect(quoteOffer("GENIE10", 249)).toBeUndefined();
  expect(quoteOffer("GENIE10", 259)?.discount).toBe(25);
  expect(quoteOffer("GENIE10", 800)?.discount).toBe(50);
  expect(quoteOffer("FLAT60", 599)).toBeUndefined();
  expect(quoteOffer("FLAT60", 600)?.discount).toBe(60);
  expect(quoteOffer("unknown", 800)).toBeUndefined();
});
it("only accepts bounded order feedback", () => {
  for (const rating of [0, 1.5, 6])
    expect(feedback.safeParse({ rating }).success).toBe(false);
  expect(
    feedback.safeParse({ rating: 5, comment: "a".repeat(301) }).success,
  ).toBe(false);
  expect(feedback.parse({ rating: 5, comment: " nice " })).toEqual({
    rating: 5,
    comment: "nice",
  });
});

const profile = profileSchema.parse({
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
});
const meal: Food = {
  id: "main",
  name: "Dosa",
  restaurant_id: "A",
  restaurant: "Cafe",
  open: true,
  veg_type: "veg",
  jain_friendly: false,
  allergens: [],
  rating: 4,
  price: 300,
  eta: 30,
  prep_minutes: 10,
  spice_level: 2,
  cuisine: "South Indian",
};
const cart: Cart = {
  host: true,
  group: false,
  locked: false,
  address: "Home",
  version: 2,
  budget: 600,
  eta: 30,
  total: 300,
  items: [{ ...meal, quantity: 1, mine: true, by: "Guest", member: "me" }],
};
const side: Food = { ...meal, id: "side", name: "Medu Vada", price: 115 };
it("shows only eligible options and computes savings after losing a coupon", () => {
  const basket = { ...cart, offer: quoteOffer("GENIE10", 300), total: 270 };
  const menu = [
    { ...side, price: 10, allergens: ["peanut"] },
    { ...side, price: 20, veg_type: "egg" as const },
    { ...side, restaurant_id: "B", price: 30 },
    { ...side, price: 40, open: false },
    side,
  ];
  const tips = checkoutAdvice(basket, menu, profile);
  expect(tips.swap).toMatchObject({
    dish: side,
    saving: 155,
    total: 115,
    losesOffer: true,
  });
  expect(tips.extra?.total).toBe(374);
  expect(
    checkoutAdvice({ ...basket, group: true }, menu, profile).swap,
  ).toBeUndefined();
  expect(
    checkoutAdvice({ ...basket, budget: 350 }, menu, profile).extra,
  ).toBeUndefined();
  expect(
    checkoutAdvice({ ...basket, locked: true }, menu, profile).extra,
  ).toBeUndefined();
});
it("rejects a cheaper sticker price that raises the final bill", () => {
  const twice = {
    ...cart,
    total: 540,
    offer: quoteOffer("FLAT60", 600),
    items: [{ ...cart.items[0], quantity: 2 }],
  };
  expect(
    checkoutAdvice(twice, [{ ...side, price: 295 }], profile).swap,
  ).toBeUndefined();
  expect(checkoutAdvice(twice, [side], profile).swap?.total).toBe(230);
});
it("shows a newly unlocked offer and compares discounts", () => {
  expect(bestOffer(249)).toBeUndefined();
  expect(bestOffer(600)?.code).toBe("FLAT60");
  const tips = checkoutAdvice(cart, [{ ...side, price: 300 }], profile);
  expect(tips.extra?.unlock).toEqual(quoteOffer("FLAT60", 600));
  expect(tips.extra?.total).toBe(600);
  expect(
    checkoutAdvice(cart, [], { ...profile, diet: "jain" }).conflict?.id,
  ).toBe(meal.id);
});
it("only accepts bounded demo options and never takes a card number", () => {
  expect(
    demoCheckout.safeParse({ method: "card", number: "123" }).success,
  ).toBe(false);
  expect(demoCheckout.safeParse({ method: "transfer" }).success).toBe(false);
  expect(
    demoCheckout.safeParse({ method: "upi", delivery: "a".repeat(161) })
      .success,
  ).toBe(false);
  expect(
    demoCheckout.parse({ method: "upi", kitchen: "  less salt " }).kitchen,
  ).toBe("less salt");
});

it("finds matching dishes, restaurants and references within a status", () => {
  const orders: Order[] = [
    { order_id: "ABC123", created: "", summary: cart, status: "DELIVERED" },
    {
      order_id: "ABC456",
      created: "",
      summary: { ...cart, items: [{ ...cart.items[0], ...side }] },
      status: "OUT_FOR_DELIVERY",
    },
  ];
  expect(filterOrders(orders, " #abc ", "DELIVERED")).toEqual([orders[0]]);
  expect(filterOrders(orders, "vAda cafe", "")).toEqual([orders[1]]);
  expect(filterOrders(orders, "dosa", "CANCELLED")).toEqual([]);
  expect(filterOrders(orders, "on the way", "")).toEqual(
    orders.filter(isActive),
  );
});
it("doesn't rewind a stream with stale polls or resurrect cancelled orders", () => {
  const order: Order = {
    order_id: "o",
    created: "",
    status: "PREPARING",
    summary: cart,
  };
  const cancelled: Order = { ...order, order_id: "b", status: "CANCELLED" };
  expect(
    reconcileOrders(
      [order, cancelled],
      [
        { ...cancelled, status: "DELIVERED" },
        { ...order, status: "PLACED" },
      ],
    ),
  ).toEqual([cancelled, order]);
  const updated: Order = {
    ...order,
    status: "DELIVERED",
    feedback: { rating: 4, comment: "Good" },
  };
  expect(reconcileOrders([order], [updated])).toEqual([updated]);
  expect(
    reconcileOrders([{ ...updated, feedback: undefined }], [updated]),
  ).toEqual([updated]);
});
it("limits feedback to unique supported tags", () => {
  expect(
    feedback.safeParse({ rating: 3, tags: ["Tasty", "Late"] }).success,
  ).toBe(true);
  for (const tags of [["Tasty", "Tasty"], ["x"]])
    expect(feedback.safeParse({ rating: 3, tags }).success).toBe(false);
});
