"use client";
import { useState } from "react";
import type { Profile } from "@/shared/types/profile";
import { api } from "@/frontend/services/api-client";
import { Button } from "@/frontend/components/ui/Button";
export function Playground({ profile }: { profile: Profile }) {
  const [token, T] = useState(""),
    [input, I] = useState(JSON.stringify(profile, null, 2)),
    [result, R] = useState(""),
    [tool, N] = useState("view_cart");
  const examples: Record<string, object> = {
    view_cart: {},
    search_restaurants: { max_price: 350, limit: 4 },
    get_menu: { restaurant_id: "R001" },
    add_to_cart: { dish_id: "D0001", quantity: 1 },
    preview_order: {},
    place_order: { confirmation_id: "" },
    track_order: { order_id: "" },
    cancel_order: { order_id: "" },
  };
  async function execute() {
    try {
      if (!token) {
        T(
          (await api<{ token: string }>("eval/token", JSON.parse(input))).token,
        );
        I("{}");
        return;
      }
      const { Client } =
        await import("@modelcontextprotocol/sdk/client/index.js");
      const { StreamableHTTPClientTransport } =
        await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
      const c = new Client({ name: "playground", version: "1" });
      try {
        await c.connect(
          new StreamableHTTPClientTransport(new URL("/mcp", location.origin), {
            requestInit: { headers: { Authorization: "Bearer " + token } },
          }),
        );
        const res = await c.callTool({
          name: tool,
          arguments: JSON.parse(input),
        });
        R(JSON.stringify(res.structuredContent || res.content, null, 2));
      } finally {
        await c.close();
      }
    } catch (e) {
      R(String(e));
    }
  }
  return (
    <div className="stack">
      <p>
        Connect MCP Inspector with Streamable HTTP and your temporary bearer
        token. This creates an isolated evaluation cart.
      </p>
      <code>{location.origin}/mcp</code>
      {token && (
        <>
          <label>
            Bearer token
            <input readOnly value={token} onFocus={(e) => e.target.select()} />
          </label>
          <label>
            Tool
            <select
              value={tool}
              onChange={(e) => {
                N(e.target.value);
                I(JSON.stringify(examples[e.target.value], null, 2));
              }}
            >
              {Object.keys(examples).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <label>
        {token ? "Tool arguments" : "Evaluation profile"}
        <textarea rows={7} value={input} onChange={(e) => I(e.target.value)} />
      </label>
      <Button onClick={execute}>{token ? "Run tool" : "Generate token"}</Button>
      <pre>{result}</pre>
    </div>
  );
}
