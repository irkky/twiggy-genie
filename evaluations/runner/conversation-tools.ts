import dishes from "../../data/original/dishes.json";
import restaurants from "../../data/original/restaurants.json";
import { food, filters } from "../../src/shared/schemas/catalogue";
import { profileSchema } from "../../src/shared/schemas/profile";
import { travel } from "../../src/backend/domain/delivery/eta-calculator";
import { search } from "../../src/backend/domain/catalogue/search";
import type { MCP } from "../../src/backend/application/agent/agent-types";
import type { Cart } from "../../src/shared/types/cart";
import type { Order } from "../../src/shared/types/order";

export const profile = profileSchema.parse({
  city: "Bengaluru",
  diet: "veg",
  budget: 500,
});
const directory = restaurants.filter((r) => r.city === profile.city);
export const menu = directory.flatMap((r) =>
  dishes
    .filter((d) => d.restaurant_id === r.id)
    .map((d) =>
      food.parse({
        ...d,
        restaurant: r.name,
        cuisine: r.cuisine,
        open: r.is_open,
        eta: d.prep_minutes + travel(r, profile),
      }),
    ),
);
const empty: Cart = {
  version: 1,
  items: [],
  host: true,
  locked: false,
  group: false,
  address: "City centre",
  budget: 500,
  total: 0,
  eta: 0,
};
export function conversationTools(
  seed: boolean | string = false,
  liveOrder = false,
) {
  let cart = empty;
  const orders: Order[] = [];
  const trace: string[] = [];
  let confirmation: string | undefined;
  function put(id: string, quantity: number, add = false, replacing?: string) {
    const d = menu.find((x) => x.id === id);
    if (!d || !d.open || cart.items.some((x) => x.id !== (replacing ?? id)))
      throw Error("Unexpected listing");
    const units = quantity + (add ? (cart.items[0]?.quantity ?? 0) : 0);
    cart = {
      ...empty,
      version: cart.version + 1,
      items: [
        { ...d, mine: true, by: "Guest", member: "guest", quantity: units },
      ],
      total: units * d.price,
      eta: d.eta,
    };
    confirmation = undefined;
  }
  function place() {
    orders.unshift({
      summary: cart,
      order_id:
        "11111111-1111-4111-8111-" +
        String(orders.length + 1).padStart(12, "0"),
      status: "DELIVERED",
      created: new Date(Date.now() - 240000).toISOString(),
    });
    cart = { ...empty, version: cart.version + 1 };
    confirmation = undefined;
    return { order: orders[0] };
  }
  if (seed) {
    put(typeof seed === "string" ? seed : "D0607", 1);
    place();
  }
  const m = {
    async call(t: string, args: Record<string, unknown> = {}) {
      trace.push(t);
      switch (t) {
        case "view_cart":
          return { cart };
        case "get_order_history":
          return { orders };
        case "get_menu":
        case "get_recommendations":
        case "search_restaurants": {
          const f = filters.parse(args);
          return {
            restaurants: directory,
            dishes: search(menu, f, profile).slice(0, f.limit ?? 100),
          };
        }
        case "remove_from_cart":
        case "clear_cart":
          if (t === "remove_from_cart" && cart.items[0]?.id !== args.dish_id)
            throw Error("Unknown cart item");
          confirmation = undefined;
          cart = { ...empty, version: cart.version + 1 };
          return { cart };
        case "cancel_order": {
          const o = orders.find((x) => x.order_id === args.order_id);
          if (!o || !["PLACED", "ACCEPTED"].includes(o.status))
            throw Error("Not cancellable");
          o.status = "CANCELLED";
          return { order: o };
        }
        case "replace_cart_item":
          if (!cart.items[0]?.mine || cart.items[0].id !== args.dish_id)
            throw Error("Unknown replacement source");
          put(
            String(args.replace_with),
            Number(args.quantity ?? cart.items[0].quantity),
            false,
            String(args.dish_id),
          );
          return { cart };
        case "update_cart_item":
        case "add_to_cart":
          put(
            String(args.dish_id),
            Number(args.quantity ?? 1),
            t === "add_to_cart",
          );
          return { cart };
        case "preview_order":
          confirmation = "preview-" + cart.version;
          return {
            cart,
            confirmation_id: confirmation,
            over_budget: cart.total > profile.budget,
            high_value: false,
            expires_at: new Date(Date.now() + 300000).toISOString(),
          };
        case "place_order":
          if (!confirmation || args.confirmation_id !== confirmation)
            throw Error("Invalid confirmation");
          const placed = place();
          if (liveOrder) {
            placed.order.status = "PLACED";
            placed.order.created = new Date().toISOString();
          }
          return placed;
        case "track_order": {
          const order = orders.find((o) => o.order_id === args.order_id);
          if (!order) throw Error("Unknown order reference");
          return { order };
        }
        default:
          throw Error("Unexpected tool " + t);
      }
    },
  } as MCP;
  return {
    m,
    trace,
    orders,
    get cart() {
      return cart;
    },
  };
}
