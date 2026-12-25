import { report } from "../../logging/logger";
import { execute } from "../../application/commerce/execute";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Problem } from "../../domain/problem";
import { tools, type Tool } from "../../../shared/contracts/mcp-tools";
export function server(
  uid: string,
  guard?: import("../../application/commerce/execute").CartGuard,
) {
  const s = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
  for (const name of Object.keys(tools) as Tool[]) {
    const [input, output, description] = tools[name];
    s.registerTool(
      name,
      {
        description,
        inputSchema: input.shape as z.ZodRawShape,
        outputSchema: output.shape as z.ZodRawShape,
      },
      async (args) => {
        try {
          const value = await execute(
            uid,
            name,
            args,
            undefined,
            undefined,
            guard,
          );
          return {
            content: [{ type: "text" as const, text: JSON.stringify(value) }],
            structuredContent: value,
          };
        } catch (e) {
          if (!(e instanceof Problem || e instanceof z.ZodError))
            report("mcp." + name, e);
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text:
                  e instanceof Problem
                    ? e.message
                    : "Unable to complete this tool request.",
              },
            ],
          };
        }
      },
    );
  }
  return s;
}
// Same server and schemas in Genie, with no outbound loopback HTTP or bearer exposure.
