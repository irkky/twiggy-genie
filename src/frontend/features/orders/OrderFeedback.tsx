import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { Button } from "@/frontend/components/ui/Button";
import { api } from "@/frontend/services/api-client";
import type { Order } from "@/shared/types/order";
import { feedbackTags } from "@/shared/schemas/order";
export function OrderFeedback({ o, compact }: { o: Order; compact: boolean }) {
  const qc = useQueryClient();
  const [stars, rate] = useState(o.feedback?.rating ?? 0);
  const [comment, write] = useState(o.feedback?.comment ?? "");
  const [tags, choose] = useState(o.feedback?.tags ?? []);
  const [editing, edit] = useState(false);
  function reset() {
    rate(o.feedback?.rating ?? 0);
    write(o.feedback?.comment ?? "");
    choose(o.feedback?.tags ?? []);
    edit(false);
    save.reset();
  }
  const save = useMutation({
    mutationFn: () =>
      api("orders/" + o.order_id + "/feedback", {
        rating: stars,
        comment,
        tags,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["orders"] });
      edit(false);
    },
  });
  if (compact && !editing && !o.feedback)
    return (
      <button className="link rateOrder" onClick={() => edit(true)}>
        <Star /> Rate order
      </button>
    );
  if (o.feedback && !editing)
    return (
      <div className="savedFeedback">
        <div className="between">
          <span role="status">Your rating · {o.feedback.rating}/5</span>
          <button className="link" onClick={() => edit(true)}>
            Edit feedback
          </button>
        </div>
        {!!o.feedback.tags?.length && (
          <small>{o.feedback.tags.join(" · ")}</small>
        )}
        {o.feedback.comment && <p>{o.feedback.comment}</p>}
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
            <div
              className="ratingTags"
              role="group"
              aria-label="Feedback highlights"
            >
              {feedbackTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={tags.includes(tag)}
                  onClick={() =>
                    choose(
                      tags.includes(tag)
                        ? tags.filter((t) => t !== tag)
                        : [...tags, tag],
                    )
                  }
                >
                  {tag}
                </button>
              ))}
            </div>
            <textarea
              aria-label="Order feedback"
              placeholder="Anything to add? (optional)"
              value={comment}
              onChange={(e) => write(e.target.value)}
              maxLength={300}
            />
            <small>{comment.length}/300</small>
            <Button type="submit">
              {save.isPending ? "Saving…" : "Save feedback"}
            </Button>
          </>
        )}
        {editing && (
          <button type="button" className="link cancelRating" onClick={reset}>
            Cancel
          </button>
        )}
      </fieldset>
      {save.error && <p role="alert">{save.error.message}</p>}
    </form>
  );
}
