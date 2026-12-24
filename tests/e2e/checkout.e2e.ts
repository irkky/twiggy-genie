import { test, expect } from "@playwright/test";
test("review saved destinations and apply a server-verified offer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 810 });
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  for (const saveAs of ["Home", "Work"]) {
    const r = await page.request.patch("/api/profile", {
      data: {
        destination: { city: "Bengaluru", address: saveAs + " place" },
        saveAs,
      },
    });
    expect(r.ok()).toBeTruthy();
  }
  const add = await page.request.post("/api/cart/items", {
    data: { dish_id: "D0001", quantity: 2 },
  });
  expect(add.ok()).toBeTruthy();
  await page.reload();
  await page.locator(".cartDock").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Review order").click();
  await dialog.getByText(/Set Home as default/).click();
  await expect(dialog.locator(".bill")).toContainText("Home place");
  await dialog.getByLabel("Demo offer").selectOption("FLAT60");
  await expect(dialog.locator(".bill .savings")).toContainText("₹60");
  await expect(dialog.getByText(/Approve higher total/)).toContainText("₹626");
  await dialog.getByText(/Approve higher total/).click();
  const order = page.locator(".order");
  await expect(order.getByRole("timer")).toBeVisible();
  await expect(order.locator("[aria-current=step]")).toHaveText(
    /Placed|Accepted/,
  );
  await order.locator("summary").click();
  await expect(order.locator(".bill")).toContainText("FLAT60");
});
