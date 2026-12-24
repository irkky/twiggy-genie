import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { Button } from "@/frontend/components/ui/Button";
import { api } from "@/frontend/services/api-client";
import type { Order } from "@/shared/types/order";
export function OrderFeedback({ o }: { o: Order }) {
  const qc = useQueryClient();
  const [stars, rate] = useState(o.feedback?.rating ?? 0);
  const [comment, write] = useState(o.feedback?.comment ?? "");
  const [editing, edit] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      api("orders/" + o.order_id + "/feedback", { rating: stars, comment }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["orders"] });
      edit(false);
    },
  });
  if (o.feedback && !editing)
    return (
      <div className="between">
        <span role="status">Your rating · {o.feedback.rating}/5</span>
        <button className="link" onClick={() => edit(true)}>
          Edit feedback
        </button>
      </div>
    );
  return (
    <form
      className="orderRating"
      onSubmit={(e) => {
        e.preventDefault();
        if (stars && !save.isPending) save.mutate();
      }}
    >
      <fieldset disabled={save.isPending}>
        <legend>How was your order?</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={n + (n === 1 ? " star" : " stars")}
            aria-pressed={n === stars}
            onClick={() => rate(n)}
          >
            <Star weight={stars >= n ? "fill" : "regular"} />
          </button>
        ))}
        {!!stars && (
          <>
            <textarea
              aria-label="Order feedback"
              placeholder="Anything to add? (optional)"
              value={comment}
              onChange={(e) => write(e.target.value)}
              maxLength={300}
            />
            <Button type="submit">
              {save.isPending ? "Saving…" : "Save feedback"}
            </Button>
          </>
        )}
      </fieldset>
      {save.error && <p role="alert">{save.error.message}</p>}
    </form>
  );
}
