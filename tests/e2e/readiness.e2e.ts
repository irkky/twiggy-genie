import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("competition journeys fit small screens and pass accessibility checks", async ({
  page,
}) => {
  test.setTimeout(110000);
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  async function inspect(label: string) {
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);
      for (const width of [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: width < 500 ? 760 : 900 });
        const overflow = await page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll<HTMLElement>(".sheet"),
          ].some((e) => e.scrollWidth > e.clientWidth + 1),
        );
        expect
          .soft(overflow, label + " overflow at " + width + " " + theme)
          .toBe(false);
        if (width !== 390 && width !== 1440) continue;
        const report = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect
          .soft(
            report.violations
              .filter((x) => ["serious", "critical"].includes(x.impact ?? ""))
              .map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
            label + " " + width + " " + theme,
          )
          .toEqual([]);
      }
    }
  }
  const close = () => page.keyboard.press("Escape");
  await page.locator(".dish").first().waitFor();
  await inspect("Home");
  await click("Profile and preferences");
  await page
    .getByRole("dialog")
    .getByText("Food preferences", { exact: true })
    .first()
    .waitFor();
  await inspect("Profile");
  await close();
  await click("MCP Playground");
  await page.getByText("Generate token").waitFor();
  await inspect("Playground");
  await close();
  await click("Explore");
  await page.getByPlaceholder("Search for dishes or restaurants").fill("D0001");
  await expect(page.locator(".dish")).toHaveCount(1);
  await inspect("Explore");
  await page.locator(".dish").click();
  await page.getByRole("dialog").waitFor();
  await inspect("Dish");
  await close();
  await click("Group");
  await page.getByText("Host a group").waitFor();
  await inspect("Group");
  await click("Genie");
  const box = page.getByLabel("Message Genie");
  await box.fill("मुझे डोसा दिखाओ");
  await box.press("Enter");
  await page.locator(".assistant .dish").first().waitFor();
  await expect(page.locator(".assistant .replyText")).toHaveAttribute(
    "lang",
    "hi",
  );
  await inspect("Chat");
  await page.locator(".assistant .add").first().click();
  await page.locator("aside .cartItem").first().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".cartDock").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Review order").waitFor();
  await inspect("Cart");
  await dialog.getByText("Review order").click();
  await dialog.getByText(/Yes, place order/).waitFor();
  await inspect("Review");
  await dialog.getByText(/Yes, place order/).click();
  await page.locator(".order h3").waitFor();
  await inspect("Tracking");
  await click("View all orders");
  await page.getByLabel("Search orders").waitFor();
  await inspect("History");
});

test("lost cart acknowledgement retries the same key only once", async ({
  page,
}) => {
  const keys: string[] = [];
  await page.route("**/api/tool/add_to_cart", async (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length === 1) {
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await page.goto("/");
  await page.locator(".gridFood .add").first().click();
  await expect(page.locator(".notice")).toContainText("added");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
  const { cart } = await (await page.request.get("/api/cart")).json();
  expect(cart.items[0].quantity).toBe(1);
});
test("non-JSON preview and expired review require a fresh confirmation", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/orders/preview", async (route) => {
    if (++calls === 1)
      return route.fulfill({
        status: 502,
        contentType: "text/html",
        body: "<h1>proxy detail</h1>",
      });
    if (calls === 2) {
      const response = await route.fetch();
      return route.fulfill({
        response,
        json: {
          ...(await response.json()),
          expires_at: new Date(0).toISOString(),
        },
      });
    }
    await route.continue();
  });
  await page.goto("/");
  await page.locator(".gridFood .add").first().click();
  await page.locator("aside").getByText("Review order").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t reach Genie");
  await dialog.getByText("Retry review").click();
  await expect(dialog.getByRole("alert")).toContainText("expired");
  await expect(dialog.getByText(/Yes, place order/)).toHaveCount(0);
  await dialog.getByText("Retry review").click();
  await expect(dialog.getByText(/Yes, place order/)).toBeEnabled();
  expect(calls).toBe(3);
});

test("a partial chat stream restores the draft without replaying a command", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/chat", (route) => {
    requests++;
    return route.fulfill({
      contentType: "application/x-ndjson",
      body: '{"tool":"add_to_cart"}\n{"delta":\n',
    });
  });
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  const input = page.getByLabel("Message Genie");
  const text = "order a masala dosa";
  await input.fill(text);
  await input.press("Enter");
  await expect(
    page.getByRole("alert").filter({ hasText: "Reply interrupted" }),
  ).toBeVisible();
  await expect(input).toHaveValue(text);
  await expect(page.getByLabel("Send message")).toBeEnabled();
  expect(requests).toBe(1);
  await expect(page.locator(".order")).toHaveCount(0);
});

test("a broken tracking stream refreshes status from order history", async ({
  page,
}) => {
  let reads = 0;
  await page.addInitScript(() => {
    class BrokenStream {
      onmessage?: (e: MessageEvent) => void;
      constructor() {
        setTimeout(
          () =>
            this.onmessage?.(new MessageEvent("message", { data: "broken" })),
          150,
        );
      }
      close() {}
    }
    Object.defineProperty(window, "EventSource", { value: BrokenStream });
  });
  await page.route("**/api/orders", (route) =>
    route.fulfill({
      json: {
        orders: [
          {
            order_id: "stream-test",
            status: ++reads === 1 ? "PREPARING" : "DELIVERED",
            created: new Date().toISOString(),
            summary: { items: [], total: 0, address: "Home", eta: 10 },
          },
        ],
      },
    }),
  );
  await page.goto("/#Orders");
  await expect(page.locator(".order h3")).toHaveText("DELIVERED");
  expect(reads).toBe(2);
});
