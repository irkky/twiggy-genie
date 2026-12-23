import type { connect } from "../../interfaces/mcp/client";
export type { State } from "./state";
export type MCP = Pick<Awaited<ReturnType<typeof connect>>, "call">;
