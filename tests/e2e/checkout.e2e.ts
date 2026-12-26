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

test("a declined demo payment keeps notes and retries exactly once with the reviewed total", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  const result = await page.request.post("/api/cart/items", {
    data: { dish_id: "D0001", quantity: 1 },
  });
  expect(result.ok()).toBe(true);
  await page.reload();
  await page.locator(".cartDock").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByText("Review order").click();
  await dlg.getByText(/Cooking & delivery/).click();
  await dlg.getByLabel("Kitchen note").fill("Less oil");
  await dlg.getByLabel("Delivery note").fill("Ring twice");
  await dlg.getByText("Apply offer").click();
  await expect(dlg.locator(".savings").first()).toContainText("₹34");
  await dlg.getByRole("button", { name: /Increase quantity/ }).click();
  await expect(dlg.getByText(/Approve higher total/)).toContainText("₹636");
  await dlg.getByText("Apply offer").click();
  await expect(dlg.getByText(/Approve higher total/)).toContainText("₹626");
  await expect(dlg.getByLabel("Kitchen note")).toHaveValue("Less oil");
  await dlg.getByText("UPI", { exact: true }).click();
  await dlg.getByLabel(/Simulate a failed/).check();
  let placements = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/orders")) placements++;
  });
  await dlg.getByText(/Approve higher total/).click();
  await expect(dlg.getByRole("alert")).toContainText("Demo payment failed");
  expect(placements).toBe(0);
  await dlg.getByText(/Retry payment/).click();
  await expect(page.locator(".successPanel")).toContainText("Saved ₹60");
  expect(placements).toBe(1);
  await page.getByText("Track order", { exact: true }).click();
  await page.getByLabel("Simulated route details").click();
  await expect(page.locator(".routeStops")).toContainText("Bengaluru");
  await expect(page.locator(".deliverySteps time").first()).toBeVisible();
  await page.reload();
  await page.locator(".orderDetails summary").click();
  await expect(page.locator(".orderNotes")).toContainText("UPI");
  await expect(page.locator(".orderNotes")).toContainText("Less oil");
  await expect(page.locator(".orderNotes")).toContainText("Ring twice");
});
test("Genie swaps in one edit and requires a fresh review", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.request.post("/api/cart/items", {
    data: { dish_id: "D0001", quantity: 1 },
  });
  await page.reload();
  await page.locator("aside").getByText("Review order").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByText("Apply offer").click();
  await expect(dlg.locator(".savings").first()).toContainText("₹34");
  const edit = page.waitForResponse((r) =>
    r.url().endsWith("/tool/replace_cart_item"),
  );
  await dlg.getByText("Swap dish").click();
  const response = await edit;
  expect(response.ok()).toBe(true);
  const { cart } = await response.json();
  expect(cart.items).toHaveLength(1);
  expect(cart.items[0].id).not.toBe("D0001");
  await expect(dlg.locator(".bill")).toContainText(cart.items[0].name);
  await expect(dlg.getByText(/Yes, place order/)).toContainText(
    "₹" + cart.total,
  );
  await expect(page.locator(".order")).toHaveCount(0);
});
test("high-value card checkout still requires the separate server challenge", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.request.post("/api/cart/items", {
    data: { dish_id: "D0001", quantity: 6 },
  });
  await page.reload();
  await page.locator("aside").getByText("Review order").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Demo offer").selectOption("FLAT60");
  await dlg.getByText("Card", { exact: true }).click();
  await dlg.getByText(/Approve higher total/).click();
  await expect(dlg.getByRole("alert")).toContainText("Confirm once more");
  await expect(page.locator(".order")).toHaveCount(0);
  await dlg.getByText(/Confirm again/).click();
  await expect(page.locator(".successPanel")).toContainText("₹1,998");
});
