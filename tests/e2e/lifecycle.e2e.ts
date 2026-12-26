import { test, expect } from "@playwright/test";
test("SSE, delivery, order memory and reorder", async ({ page }) => {
  test.setTimeout(125000);
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  let connected = false;
  page.on("response", (r) => {
    if (r.url().endsWith("/stream") && r.status() === 200) connected = true;
  });
  const box = page.getByLabel("Message Genie");
  await box.fill("order a masala dosa");
  await box.press("Enter");
  await page.getByText("Yes, place order").click();
  const card = page.locator(".order h3");
  for (const stage of [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT FOR DELIVERY",
    "DELIVERED",
  ]) {
    await expect(card).toHaveText(stage, { timeout: 44000 });
    if (stage === "OUT FOR DELIVERY") {
      await expect(page.getByText("Simulated delivery partner")).toBeVisible();
      const rider = page.locator(".mapRider");
      await expect(rider).toBeVisible();
      const origin = await rider.getAttribute("style");
      await expect.poll(() => rider.getAttribute("style")).not.toBe(origin);
    }
    if (stage === "DELIVERED") {
      await expect(page.locator(".mapRider")).toHaveCount(0);
      await expect(page.locator(".deliverySteps time")).toHaveCount(5);
    }
  }
  expect(connected).toBe(true);
  await page.getByRole("button", { name: "4 stars" }).click();
  await page.getByRole("button", { name: "Tasty", exact: true }).click();
  await page.getByLabel("Order feedback").fill("Good dosa");
  await page.getByText("Save feedback").click();
  await expect(page.getByText("Your rating · 4/5")).toBeVisible();
  await expect(page.locator(".savedFeedback")).toContainText("Tasty");
  await page.getByText("Edit feedback").click();
  await expect(
    page.getByRole("button", { name: "Tasty", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await box.fill("Show my favourites");
  await box.press("Enter");
  await expect(page.locator(".assistant .dish").first()).toContainText(
    /masala dosa/i,
  );
  await expect(page.locator(".assistant").last()).toContainText(
    "1 of your recent personal orders",
  );
  await expect(page.getByLabel("Send message")).toBeEnabled();
  await box.fill("My usual");
  await box.press("Enter");
  await expect(page.locator(".assistant").last()).toContainText("recent order");
  await expect(page.getByLabel("Send message")).toBeEnabled();
  await box.fill("Order my usual");
  await box.press("Enter");
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await expect(page.locator(".assistant").last()).toContainText(/masala dosa/i);
  await expect(card).toHaveCount(1);
  await expect(page.getByLabel("Send message")).toBeEnabled();
  await box.fill("clear cart");
  await box.press("Enter");
  await page.getByRole("button", { name: "Yes, clear cart" }).click();
  await expect(page.locator(".assistant").last()).toContainText(
    "Your cart is empty",
  );
  await page
    .locator(".order")
    .getByRole("button", { name: "Reorder", exact: true })
    .click();
  await expect(page.getByRole("dialog").locator(".cartItem")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(
    page.getByRole("button", { name: "My favourites" }),
  ).toBeVisible();
  await page.locator("aside .cartItem button[aria-label^='Remove']").click();
  await expect(page.locator("aside .cartItem")).toHaveCount(0);
  await page.locator(".avatar").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Reorder", exact: true })
    .click();
  await expect(page.getByRole("dialog").locator(".cartItem")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.locator("aside .cartItem button[aria-label^='Remove']").click();
  await page.locator(".homeShortcuts").getByText("Order again").click();
  await expect(page.getByRole("dialog").locator(".cartItem")).toHaveCount(1);
});
