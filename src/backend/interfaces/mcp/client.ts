import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Problem } from "../../domain/problem";
import {
  tools,
  type Tool,
  type Output,
} from "../../../shared/contracts/mcp-tools";
import { server } from "./server";
export async function connect(
  uid: string,
  onCall: (tool: string) => void,
  guard?: import("../../application/commerce/execute").CartGuard,
) {
  const s = server(uid, guard),
    client = new Client({ name: "genie", version: "1.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await s.connect(a);
  await client.connect(b);
  return {
    close: () => client.close(),
    call: async <T extends Tool>(
      name: T,
      args: Record<string, unknown> = {},
    ) => {
      onCall(name);
      const r = await client.callTool({ name, arguments: args });
      if (r.isError)
        throw new Problem((r.content as { text: string }[])[0].text);
      return tools[name][1].parse(r.structuredContent) as Output<T>;
    },
  };
}
