import dishes from "../../data/original/dishes.json";
import { it, expect } from "vitest";
import { search } from "../../src/backend/domain/catalogue/search";
import { food } from "../../src/shared/schemas/catalogue";
import { profileSchema } from "../../src/shared/schemas/profile";
import {
  readJSON,
  errorResponse,
} from "../../src/backend/errors/error-handler";
import { Problem } from "../../src/backend/domain/problem";
import { respond } from "../../src/backend/application/agent/agent";
import type {
  MCP,
  State,
} from "../../src/backend/application/agent/agent-types";
const p = profileSchema.parse({ diet: "veg", city: "Bengaluru" });
const d = food.parse({
  ...dishes[0],
  open: true,
  cuisine: "South Indian",
  restaurant: "Chicken Hub",
  eta: 25,
});
it("keeps multiword search within a single field", () => {
  expect(search([d], { query: "chicken dosa" }, p)).toHaveLength(0);
  expect(search([d], { query: "masala dosa", max_eta: 25 }, p)).toHaveLength(1);
  expect(search([d], { max_eta: 24 }, p)).toHaveLength(0);
});
it("excludes closed dishes unless explicitly browsing", () => {
  const closed = { ...d, open: false };
  expect(search([closed], {}, p)).toHaveLength(0);
  expect(search([closed], { open_only: false }, p)).toHaveLength(1);
});

it("limits streamed bytes and rejects malformed input", async () => {
  const request = (body: string) =>
    new Request("http://localhost/", { method: "POST", body });
  await expect(readJSON(request("x"))).rejects.toThrow("Invalid JSON");
  await expect(readJSON(request("₹".repeat(22000)))).rejects.toMatchObject({
    status: 413,
  });
  expect(
    errorResponse(new Problem("Expired", 401), "test").headers.get(
      "WWW-Authenticate",
    ),
  ).toBe("Bearer");
});

it("clears pending approval on rejection without calling MCP", async () => {
  const calls: string[] = [];
  const m = {
    call: async (name: string) => {
      calls.push(name);
      throw Error("Unexpected call");
    },
  } as MCP;
  const state: State = { pending: "pending" };
  await respond("no", p, state, m, () => {});
  expect(state.pending).toBeUndefined();
  expect(calls).toEqual([]);
});
it("preserves the cap when an interpreter fails", async () => {
  const m = {
    call: async (name: string) =>
      name === "view_cart" ? { cart: { items: [], total: 0 } } : { dishes: [] },
  } as unknown as MCP;
  const state: State = {};
  let attempted = false;
  const reply = await respond(
    "spicy dosa under 250",
    p,
    state,
    m,
    () => {},
    async () => {
      attempted = true;
      throw Error("quota");
    },
  );
  expect(attempted).toBe(true);
  expect(state.cap).toBe(249);
  expect(reply.mode).toContain("Local");
});
