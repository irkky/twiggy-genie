import type { Food } from "./food";
import type { Cart } from "./cart";
import type { Order } from "./order";
export type Message = {
  role: "user" | "assistant";
  text: string;
  foods?: Food[];
  revision?: number;
  trace?: string[];
  preview?: Cart;
  order?: Order;
  mode?: string;
  weather?: boolean;
  phase?: string;
};
