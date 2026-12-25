import { test, expect, type Page } from "@playwright/test";

// Hold the server response until the UI proves it can proceed without it.
async function pause(page: Page, path: string, fail = false) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/" + path,
    async (route) => {
      await gate;
      if (fail)
        await route.fulfill({
          status: 503,
          json: { error: "Temporarily unavailable" },
        });
      else await route.continue();
    },
    { times: 1 },
  );
  return release;
}

test("cart and review render while writes and preview are outstanding", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  const releaseAdd = await pause(page, "tool/add_to_cart");
  const releasePreview = await pause(page, "orders/preview");
  await page.goto("/");
  await page.locator(".gridFood .add").first().click();
  const basket = page.locator("aside");
  const plus = basket.getByLabel("Increase quantity");
  await plus.click();
  await plus.click();
  await plus.click();
  await expect(basket.locator(".quantity b")).toHaveText("4");
  await basket.getByText("Review order").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".bill")).toContainText("4 ×");
  await expect(dialog.getByText("Saving cart changes…")).toBeVisible();
  expect(requests).not.toContain("/api/orders/preview");
  const started = page.waitForRequest("**/api/orders/preview");
  releaseAdd();
  await started;
  await expect(dialog.getByText("Checking total…")).toBeDisabled();
  await expect(
    dialog.getByText(/place order|approve higher total/i),
  ).toHaveCount(0);
  releasePreview();
  await expect(
    dialog.getByText(/place order|approve higher total/i),
  ).toBeEnabled();
  await expect(dialog.locator(".bill")).toContainText("4 ×");
  expect(requests.filter((p) => p.endsWith("/update_cart_item"))).toHaveLength(
    1,
  );
  expect(requests).not.toContain("/api/cart");
  await dialog.getByText("Back to cart").click();
  const releaseRemove = await pause(page, "tool/remove_from_cart", true);
  await basket.getByLabel(/^Remove /).click();
  await expect(basket.getByText("Your cart is empty")).toBeVisible();
  releaseRemove();
  await expect(page.locator(".notice")).toContainText(
    "Temporarily unavailable",
  );
  await expect(basket.locator(".quantity b")).toHaveText("4");
});

test("failed add discards dependent edits and cannot start checkout", async ({
  page,
}) => {
  const release = await pause(page, "tool/add_to_cart", true);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (/update_cart_item|orders\/preview/.test(r.url())) writes.push(r.url());
  });
  await page.goto("/");
  await page.locator(".gridFood .add").first().click();
  await page.locator("aside").getByLabel("Increase quantity").click();
  await page.locator("aside").getByText("Review order").click();
  await expect(page.locator(".bill")).toContainText("2 ×");
  release();
  await expect(page.getByRole("dialog")).toContainText("Your cart is empty");
  expect(writes).toEqual([]);
});

test("bootstrap seeds the cart and city changes do not wait on the catalogue or unrelated queries", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  const release = await pause(page, "restaurants?*");
  const initial = page.waitForResponse("**/api/bootstrap");
  await page.goto("/");
  const response = await initial;
  expect(response.headers()["server-timing"]).toMatch(
    /app;dur=.*pool;dur=.*db;dur=/,
  );
  await expect(page.locator("aside")).toContainText("Your cart is empty");
  await expect(page.getByLabel("Loading dishes")).toBeVisible();
  expect(requests).not.toContain("/api/cart");
  expect(requests).not.toContain("/api/profile");
  release();
  await page.locator(".dish").first().waitFor();
  await page.waitForLoadState("networkidle");
  const loadCity = await pause(page, "restaurants?*");
  requests.length = 0;
  await page.locator(".location").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Delivery city").selectOption("Mumbai");
  await dlg.locator('input[name="address"]').fill("Demo lane");
  await dlg.getByText("Update delivery address").click();
  await expect(page.locator(".location")).toContainText("Mumbai");
  await expect(dlg).toHaveCount(0);
  await expect(page.getByLabel("Loading dishes")).toBeVisible();
  expect(
    requests.filter((p) =>
      ["/api/orders", "/api/conversations", "/api/cart"].includes(p),
    ),
  ).toEqual([]);
  loadCity();
  await page.locator(".dish").first().waitFor();
  expect(requests.filter((p) => p === "/api/restaurants")).toHaveLength(1);
});

test("chat deletion hides a row immediately and restores it on failure", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.getByLabel("Message Genie").fill("Show me dosa");
  await page.getByLabel("Send message").click();
  await page.locator(".assistant").last().waitFor();
  await page.getByRole("button", { name: "History", exact: true }).click();
  const row = page.locator(".historyItem");
  await expect(row).toHaveCount(1);
  const release = await pause(page, "conversations/*", true);
  page.once("dialog", (d) => d.accept());
  await row.getByLabel(/^Delete/).click();
  await expect(row).toHaveCount(0);
  release();
  await expect(row).toHaveCount(1);
  await expect(page.locator(".notice")).toContainText(
    "Temporarily unavailable",
  );
});
