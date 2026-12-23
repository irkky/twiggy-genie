import type { Ranking } from "./dialogue";
import type { Filters, Food } from "../../../shared/types/food";
import type { connect } from "../../interfaces/mcp/client";
export type State = {
  filters?: Filters;
  cap?: number;
  unitCap?: number;
  options?: Food[];
  focus?: string;
  browse?: {
    rank?: Ranking;
    bounds: (Ranking & { limit: number })[];
    seen: string[];
  };
  topic?: "cart" | "offers";
  city?: string;
  qty?: number;
  pending?: string;
  second?: boolean;
  ref?: string;
  swap?: string;
  edit?: { request: string; ids: string[]; version: number };
};
export type MCP = Pick<Awaited<ReturnType<typeof connect>>, "call">;
