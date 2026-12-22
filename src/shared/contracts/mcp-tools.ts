import { z } from "zod";
import { cart } from "../schemas/cart";
import { order } from "../schemas/order";
import { filters, restaurant, food } from "../schemas/catalogue";
const id = z.string().regex(/^D\d{4}$/),
  qty = z.number().int().min(1).max(99);
const list = z.object({
  restaurants: z.array(restaurant),
  dishes: z.array(food),
});
const basket = z.object({ cart });
const ref = z.object({ order_id: z.string().uuid() });
const result = z.object({ order });
const empty = z.object({});
export const tools = {
  search_restaurants: [
    filters,
    list,
    "Search open restaurants and eligible dishes in your city. Prices are rupees and ETA is minutes.",
  ],
  get_recommendations: [
    filters,
    list,
    "Rank safe dishes by preferences, rating and ETA.",
  ],
  get_menu: [
    z.object({ restaurant_id: z.string().regex(/^R\d{3}$/) }),
    list,
    "List a restaurant and its eligible dishes.",
  ],
  add_to_cart: [
    z.object({ dish_id: id, quantity: qty.optional() }),
    basket,
    "Add a dish to the active cart. Default quantity is one.",
  ],
  view_cart: [
    empty,
    basket,
    "Show the current items, total, budget and delivery estimate.",
  ],
  update_cart_item: [
    z.object({ dish_id: id, quantity: qty }),
    basket,
    "Set an absolute quantity.",
  ],
  remove_from_cart: [
    z.object({ dish_id: id, member: z.string().optional() }),
    basket,
    "Remove a dish from your cart.",
  ],
  replace_cart_item: [
    z.object({ dish_id: id, replace_with: id, quantity: qty.optional() }),
    basket,
    "Atomically swap one dish for another.",
  ],
  reorder: [
    ref,
    basket,
    "Restore a previous order in an empty personal cart after checking current prices, availability and preferences.",
  ],
  clear_cart: [empty, basket, "Clear the active cart after user consent."],
  preview_order: [
    empty,
    basket.extend({
      confirmation_id: z.string(),
      expires_at: z.string(),
      over_budget: z.boolean(),
      high_value: z.boolean(),
    }),
    "Review this exact cart with the user. Confirmation expires in five minutes.",
  ],
  place_order: [
    z.object({
      confirmation_id: z.string().uuid(),
      accept_budget: z.boolean().optional(),
      confirm_high_value: z.boolean().optional(),
    }),
    z.object({
      order: order.optional(),
      requires_second_confirmation: z.boolean().optional(),
      message: z.string().optional(),
    }),
    "Call only after explicit user approval. Set accept_budget only on explicit approval of an over-budget total. For totals above 2000 ask again after the challenge, then set confirm_high_value.",
  ],
  track_order: [ref, result, "Track a past order."],
  cancel_order: [ref, result, "Cancel before preparation begins."],
  get_order_history: [
    empty,
    z.object({ orders: z.array(order) }),
    "List your recent orders.",
  ],
} as const;
export type Tool = keyof typeof tools;
export type Output<T extends Tool> = z.infer<(typeof tools)[T][1]>;
