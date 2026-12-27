import type { Cart } from "@/shared/types/cart";
import type { Message } from "@/shared/types/message";
import { useVoiceSettings } from "../features/chat/voiceSettings";
import { effect, orderSound } from "./effects";

export function cartEffect(before: Cart | undefined, after: Cart) {
  if (!before || after.version === before.version) return;
  const count = (cart: Cart) => cart.items.reduce((n, d) => n + d.quantity, 0);
  if (count(after) < count(before)) effect("remove");
  else if (
    count(after) > count(before) ||
    after.items.some((x) => !before.items.some((y) => y.id === x.id))
  )
    effect("add");
}

// Only a completed response has a verified preview. Streamed tool names alone
// cannot tell us whether a change actually succeeded.
export function replyEffect(msg: Message, cart?: Cart) {
  if (useVoiceSettings.getState().speech) return;
  if (msg.phase === "blocked" || msg.phase === "partial")
    return effect("error");
  if (
    msg.order &&
    msg.trace?.some((t) => t === "place_order" || t === "cancel_order")
  ) {
    orderSound(msg.order);
    return;
  }
  if (
    msg.preview &&
    msg.trace?.some((t) =>
      /^(add_to_cart|remove_from_cart|clear_cart|update_cart_item|replace_cart_item|reorder)$/.test(
        t,
      ),
    )
  ) {
    cartEffect(cart, msg.preview);
    return;
  }
  effect("genie");
}
