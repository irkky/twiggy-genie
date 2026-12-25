import type { Food } from "./food";
import type { Cart } from "./cart";
import type { Order } from "./order";
export type Message = {
  role: "user" | "assistant";
  text: string;
  foods?: Food[];
  revision?: number;
  feedback?: "up" | "down";
  retryable?: boolean;
  trace?: string[];
  preview?: Cart;
  order?: Order;
  mode?: string;
  weather?: boolean;
  guideSources?: { name: string; url: string }[];
  phase?: string;
};
