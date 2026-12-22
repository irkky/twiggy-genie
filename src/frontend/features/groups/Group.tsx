"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  const { data: g } = useQuery({
    queryKey: ["groups"],
    queryFn: () => api<GroupData | null>("groups"),
    refetchInterval: 5000,
  });
  const [code, C] = useState(
    new URLSearchParams(location.search).get("join") || "",
  );
  async function change(action: string) {
    try {
      await api("groups" + action, {});
      await qc.invalidateQueries();
      C("");
      history.replaceState(null, "", "/");
    } catch (e) {
      fail(e);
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
      {g ? (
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
            <Button onClick={() => change("/lock")}>
              {g.locked ? "Unlock group" : "Lock group for checkout"}
            </Button>
          )}
          <Button variant="outline" onClick={() => go("Explore")}>
            Browse dishes
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              if (confirm("Leave and remove group contributions?"))
                change("/leave");
            }}
          >
            {g.host ? "End group" : "Leave group"}
          </Button>
        </>
      ) : (
        <>
          <Button onClick={() => change("")}>Start a group with my cart</Button>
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
            disabled={!code}
            onClick={() => change("/" + encodeURIComponent(code) + "/join")}
          >
            Join group
          </Button>
        </>
      )}
    </div>
  );
}
