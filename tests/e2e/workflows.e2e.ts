import { test, expect, type Page } from "@playwright/test";
async function enter(p: Page) {
  await p.goto("/");
  await p.locator(".dish").first().waitFor({ timeout: 30000 });
}
test("edit and review an order on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page);
  await page.locator(".gridFood .add").first().click();
  await page.locator(".cartDock").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Increase quantity").click();
  await expect(dlg.locator(".quantity b")).toHaveText("2");
  await dlg.getByRole("button", { name: "Review order" }).click();
  await dlg.getByRole("button", { name: "Back to cart" }).click();
  await expect(dlg.locator(".quantity b")).toHaveText("2");
  await dlg.getByRole("button", { name: "Review order" }).click();
  await dlg
    .getByRole("button", { name: /Yes, place order|Approve higher total/ })
    .click();
  await expect(page.locator(".order h3")).toHaveText(/PLACED|ACCEPTED/);
  page.on("dialog", (d) => d.accept());
  await page.getByText("Cancel order", { exact: true }).click();
  await expect(page.locator(".order h3")).toHaveText("CANCELLED");
  await page.locator(".orderDetails summary").click();
  await expect(page.locator(".order .bill")).toBeVisible();
  await page.getByText("Ask Genie about this order").click();
  const draft = page.getByLabel("Message Genie");
  await expect(draft).toHaveValue(/^Track order #/);
  await draft.press("Enter");
  await expect(page.locator(".assistant .order h3").last()).toHaveText(
    "CANCELLED",
  );
});
test("Genie previews an edit, places once, and restores chat", async ({
  page,
}) => {
  await enter(page);
  async function send(t: string) {
    await expect(page.getByLabel("Send message")).toBeEnabled();
    const box = page.getByLabel("Message Genie");
    await box.fill(t);
    await box.press("Enter");
  }
  await send("order something spicy under 300 in 30 minutes, no peanuts");
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await send("make it two");
  await expect(page.locator(".assistant").last()).toContainText("exceed");
  await send("checkout");
  await page.getByText("Yes, place order").click();
  await expect(page.locator(".order h3")).toHaveText(/PLACED|ACCEPTED/);
  await page.reload();
  await expect(page.locator(".order h3")).toBeVisible();
});
test("a mobile replacement waits for a choice and a fresh checkout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page);
  const box = page.getByLabel("Message Genie");
  const send = async (text: string) => {
    await box.fill(text);
    await box.press("Enter");
  };
  await send("add one Chilli Paneer (Large) from Royal Co 19");
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await send("swap the paneer for something less spicy");
  const latest = page.locator("[data-latest-reply]");
  const options = latest.getByRole("button", { name: /^Replace ·/ });
  await expect(options.nth(1)).toBeEnabled();
  await expect(latest.getByRole("button", { name: /^Add / })).toHaveCount(0);
  await expect(page.getByText("Yes, place order")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await options.nth(1).click();
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await expect(latest).toContainText("Veg Hakka Noodles");
  await expect(latest.locator(".order")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Replace ·/ }).first(),
  ).toBeDisabled();
});
test("authenticate and persist preferences", async ({ page }) => {
  page.on("response", async (r) => {
    if (r.status() >= 400 && r.url().includes("/auth/"))
      console.log(r.status(), (await r.text()).slice(0, 150));
  });
  await enter(page);
  const email = "browser" + Date.now() + "@example.org",
    password = crypto.randomUUID();
  await page.locator("footer button").click();
  await page.getByText("Create account").click();
  await page.getByLabel("Name", { exact: true }).fill("Demo Tester");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByText("Create account").click();
  await expect(page.getByText("Demo Tester").first()).toBeVisible({
    timeout: 15000,
  });
  await page
    .getByRole("combobox", { name: "Diet", exact: true })
    .selectOption("jain");
  await page.getByRole("checkbox", { name: "peanut", exact: true }).check();
  await page.getByText("Save preferences").click();
  await expect(page.locator(".prefs")).toContainText("jain");
  await page.locator(".avatar").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(email);
  await dialog.getByText("Account settings").click();
  await dialog.getByLabel("Display name").fill("Genie Tester");
  await dialog.getByText("Save name").click();
  await expect(
    dialog.getByRole("heading", { name: "Genie Tester" }),
  ).toBeVisible();
  await Promise.all([
    page.waitForEvent("load"),
    page.getByText("Sign out", { exact: true }).click(),
  ]);
  await page.locator(".dish").first().waitFor();
  await page.getByText("Sign in or register").click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Diet", exact: true }),
  ).toHaveValue("jain");
  await expect(
    page.getByRole("checkbox", { name: "peanut", exact: true }),
  ).toBeChecked();
});
test("a participant joins and contributes without checking out", async ({
  page,
  browser,
}) => {
  await enter(page);
  await page.getByRole("button", { name: "Group", exact: true }).click();
  await page.getByText("Start a group with my cart").click();
  const link = await page.getByLabel("Invitation link").inputValue();
  const guest = await browser.newPage();
  await guest.goto(link);
  await guest.getByText("Join group", { exact: true }).click();
  await guest.getByText("Browse dishes").click();
  await guest.locator(".add").first().click();
  await expect(page.locator(".cartItem").first()).toBeVisible({
    timeout: 12000,
  });
  await page.getByText("Lock group for checkout").click();
  await expect(page.getByText("Review order")).toBeVisible();
  await expect(guest.getByText("Review order")).toHaveCount(0);
  await guest.close();
});

test("cart fits narrow screens and review can recover from a failed preview", async ({
  page,
}) => {
  await enter(page);
  await page.locator(".gridFood .add").first().click();
  const desktop = page.locator("aside .cartLines");
  await expect(desktop).toBeVisible();
  for (const width of [1920, 1366, 1024, 971]) {
    await page.setViewportSize({ width, height: 720 });
    expect(
      await desktop.evaluate(
        (el) =>
          el.scrollWidth === el.clientWidth &&
          el.scrollHeight === el.clientHeight,
      ),
    ).toBe(true);
    await expect(
      page.locator("aside").getByText("Review order"),
    ).toBeInViewport();
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByLabel("Open cart").click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.locator(".cartItem")).toBeVisible();
  expect(await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.route(
    "**/api/orders/preview",
    (route) =>
      route.fulfill({ status: 503, json: { error: "Preview unavailable" } }),
    { times: 1 },
  );
  await dlg.getByText("Review order").click();
  await expect(dlg.getByRole("alert")).toContainText("Preview unavailable");
  await dlg.getByText("Retry review").click();
  await expect(dlg.locator(".bill")).toBeVisible();
  expect(await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
});
test("long desktop carts scroll independently of the total and checkout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await enter(page);
  await page.locator(".gridFood .add").first().click();
  await expect(page.locator("aside .cartItem")).toBeVisible();
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const { cart, user } = await response.json();
    cart.items = Array.from({ length: 8 }, (_, i) => ({
      ...cart.items[0],
      id: "long-" + i,
      name: "Mysore Masala Dosa (Regular)",
      quantity: 12,
    }));
    cart.total = cart.items[0].price * 96;
    await route.fulfill({ response, json: { cart, user } });
  });
  await page.reload();
  const items = page.locator("aside .cartLines");
  await expect(items.locator(".cartItem")).toHaveCount(8);
  const review = page.locator("aside").getByText("Review order");
  await expect(review).toBeInViewport();
  const before = await review.boundingBox();
  expect(
    await items.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop > 0 && el.scrollWidth === el.clientWidth;
    }),
  ).toBe(true);
  await expect(items.locator(".cartItem").last()).toBeInViewport();
  expect(await review.boundingBox()).toEqual(before);
});

test("questions describe a choice before an explicit add and fresh review", async ({
  page,
}) => {
  await enter(page);
  const box = page.getByLabel("Message Genie");
  const messages = page.locator(".assistant");
  async function send(text: string) {
    await expect(page.getByLabel("Send message")).toBeEnabled();
    const before = await messages.count();
    await box.fill(text);
    await box.press("Enter");
    await expect(messages).toHaveCount(before + 1);
    await expect(page.getByLabel("Send message")).toBeEnabled();
  }
  await send("Show me spicy vegetarian food under 500");
  const top = messages.last().locator(".dishLine strong").first();
  await expect(top).toBeVisible();
  const name = await top.innerText();
  const prices = await messages
    .last()
    .locator(".gridFood .price")
    .allInnerTexts();
  expect(prices.length).toBeGreaterThan(1);
  const highest = Math.max(
    ...prices.map((x) => Number(x.replace(/[₹,]/g, ""))),
  );
  await send("Find the most expensive of those");
  await expect(messages.last()).toContainText("₹" + highest);
  await expect(page.locator("aside .cartItem")).toHaveCount(0);
  await send("How spicy is the first one?");
  await expect(messages.last()).toContainText(name);
  await expect(messages.last()).toContainText("spice level");
  await expect(page.locator("aside .cartItem")).toHaveCount(0);
  await send("Add that one");
  await expect(page.locator("aside .cartItem")).toContainText(name);
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await send("How much is my cart?");
  await expect(page.getByText("Yes, place order")).toHaveCount(0);
  await send("yes");
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await expect(page.locator(".order")).toHaveCount(0);
});
