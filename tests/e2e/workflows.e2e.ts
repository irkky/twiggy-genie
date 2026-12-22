import { test, expect, type Page } from "@playwright/test";
async function enter(p: Page) {
  await p.goto("/");
  await p.locator(".dish").first().waitFor({ timeout: 30000 });
}
test("edit and review an order on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page);
  await page.locator(".gridFood .add").first().click();
  await page.getByLabel("Open cart").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Increase quantity").click();
  await expect(dlg.locator(".quantity b")).toHaveText("2");
  await dlg.getByRole("button", { name: "Review order" }).click();
  await dlg
    .getByRole("button", { name: /Yes, place order|Approve higher total/ })
    .click();
  await expect(page.locator(".order h3")).toHaveText(/PLACED|ACCEPTED/);
  page.on("dialog", (d) => d.accept());
  await page.getByText("Cancel order", { exact: true }).click();
  await expect(page.locator(".order h3")).toHaveText("CANCELLED");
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
