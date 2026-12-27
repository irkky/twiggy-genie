"use client";
import { effect } from "@/frontend/sound/effects";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UsersThree } from "@phosphor-icons/react/dist/csr/UsersThree";
import { Placeholder } from "@/frontend/components/ui/Feedback";
import { Copy } from "@phosphor-icons/react/dist/csr/Copy";
import type { Cart } from "@/shared/types/cart";
import { api } from "@/frontend/services/api-client";
import { go, set, fail } from "@/frontend/store/ui-store";
import { price } from "@/frontend/utils/currency";
import { Button } from "@/frontend/components/ui/Button";
type GroupData = {
  code?: string;
  locked: boolean;
  host: boolean;
  members: { id: string; name: string }[];
  expires: string;
};
export function Group({ cart }: { cart?: Cart }) {
  const qc = useQueryClient();
  const {
    data: g,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: ["groups"],
    queryFn: () => api<GroupData | null>("groups"),
    refetchInterval: 5000,
  });
  const previous = useRef<GroupData | null | undefined>(undefined);
  useEffect(() => {
    const before = previous.current;
    previous.current = g;
    if (
      before &&
      g &&
      g.code === before.code &&
      g.expires === before.expires &&
      g.members.some((x) => !before.members.some((y) => x.id === y.id))
    )
      effect("join");
  }, [g]);
  const [code, C] = useState(
    new URLSearchParams(location.search).get("join") || "",
  );
  const [busy, setBusy] = useState(false);
  async function change(action: string) {
    if (busy) return;
    setBusy(true);
    try {
      await api("groups" + action, {});
      await qc.invalidateQueries();
      C("");
      history.replaceState(null, "", "/");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  const url = location.origin + "/?join=" + g?.code;
  return (
    <div className="stack">
      <h1>
        Group order<span>.</span>
      </h1>
      <p>
        One restaurant, one delivery. Everyone adds their own dishes. Only the
        host can check out.
      </p>
      {isPending ? (
        <Placeholder label="Loading group" />
      ) : error ? (
        <div className="stack">
          <p role="alert">{error.message}</p>
          <Button onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : g ? (
        <>
          {g.host && (
            <>
              <label>
                Invitation link
                <input readOnly value={url} />
              </label>
              <Button
                variant="outline"
                onClick={() =>
                  navigator.clipboard
                    .writeText(url)
                    .then(() => set({ notice: "Invite link copied" }))
                    .catch(fail)
                }
              >
                <Copy /> Copy invite link
              </Button>
            </>
          )}
          <small>
            Expires {new Date(g.expires).toLocaleTimeString()} ·{" "}
            {g.locked ? "Locked" : "Open"}
          </small>
          {g.members.map((x) => (
            <div className="between" key={x.id}>
              <strong>
                {x.name} · {x.id.slice(0, 4)}
              </strong>
              <b>
                {price(
                  cart?.items
                    .filter((i) => i.member === x.id)
                    .reduce((n, i) => n + i.quantity * i.price, 0) || 0,
                )}
              </b>
            </div>
          ))}
          {g.host && (
            <Button disabled={busy} onClick={() => change("/lock")}>
              {g.locked ? "Unlock group" : "Lock group for checkout"}
            </Button>
          )}
          <Button variant="outline" onClick={() => go("Explore")}>
            Browse dishes
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (confirm("Leave and remove group contributions?"))
                change("/leave");
            }}
          >
            {g.host ? "End group" : "Leave group"}
          </Button>
        </>
      ) : (
        <div className="groupOptions">
          <div className="stack">
            <UsersThree aria-hidden size={48} weight="duotone" />
            <h2>Host a group</h2>
            <p>
              Share a private invite link. Friends can join for the next two
              hours.
            </p>
            <Button disabled={busy} onClick={() => change("")}>
              Start a group with my cart
            </Button>
          </div>
          <div className="stack">
            <label>
              Joining friends?
              <input
                value={code}
                onChange={(e) => C(e.target.value.split("join=").pop() || "")}
                placeholder="Paste invite link or code"
              />
            </label>
            <Button
              variant="outline"
              disabled={busy || !code.trim()}
              onClick={() => change("/" + encodeURIComponent(code) + "/join")}
            >
              Join group
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
