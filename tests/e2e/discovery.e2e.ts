import { test, expect } from "@playwright/test";
test("Explore categories, card shortcuts and session recents", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  const card = page.locator("article").first();
  await page.locator(".cuisines").getByText("South Indian").click();
  await expect(page.getByText("Reset filters")).toBeVisible();
  await expect(card).toHaveCSS("opacity", "1");
  await page.screenshot({ path: ".local/explore-new.png" });
  await page.setViewportSize({ width: 320, height: 810 });
  await expect(card.locator(".metrics")).toBeVisible();
  expect(
    await card
      .locator(".metrics")
      .evaluate(
        (el) => el.scrollWidth <= el.clientWidth && el.clientHeight <= 22,
      ),
  ).toBe(true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await card.locator(".cardHeart").click();
  await expect(card.locator(".cardHeart")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await card.locator(".add").click();
  await card.getByLabel(/Increase quantity/).click();
  await expect(card.locator(".quantity b")).toHaveText("2");
  await card.getByLabel(/Decrease quantity/).click();
  await card.getByLabel(/^Remove /).click();
  await expect(card.locator(".add")).toBeVisible();
  await card.locator(".menuLink").click();
  await expect(page.getByRole("dialog").locator(".dish").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await card.locator(".dish").click();
  await page.keyboard.press("Escape");
  await page.getByText("Reset filters").click();
  await expect(page.getByText("Recently viewed")).toBeVisible();
  await card.locator(".askGenie").click();
  await expect(page.getByLabel("Message Genie")).toHaveValue(/Find .* from /);
  await expect(page.locator(".assistant")).toHaveCount(0);
  await expect(page.getByText("Recently explored restaurants")).toBeVisible();
  await expect(page.locator("aside .cartItem")).toHaveCount(0);
});
test("home rows stay within budget and resume a recent chat", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".homeRow").first()).toBeVisible();
  const fast = page
    .locator(".homeRow")
    .filter({ hasText: "Within 30 minutes" });
  await expect(fast.locator(".dish").first()).toBeVisible();
  for (const text of await fast.locator(".metrics").allTextContents())
    expect(Number(text.match(/(\d+) min/)?.[1])).toBeLessThanOrEqual(30);
  for (const text of await page.locator(".homeRow .price").allTextContents())
    expect(Number(text.slice(1))).toBeLessThanOrEqual(500);
  await page.getByLabel("Message Genie").fill("show me dosa");
  await page.getByLabel("Send message").click();
  await page.locator(".assistant").first().waitFor();
  await page.getByRole("button", { name: "New chat" }).click();
  await page.getByText("Continue chat").click();
  await expect(page.locator(".user")).toHaveText("show me dosa");
});
