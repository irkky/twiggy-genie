import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";

function mockStreams() {
  class Stream {
    onmessage?: (e: MessageEvent) => void;
    receive = (e: Event) => this.onmessage?.(e as MessageEvent);
    constructor(public url: string) {
      window.addEventListener(url, this.receive);
    }
    close() {
      window.removeEventListener(this.url, this.receive);
    }
  }
  Object.defineProperty(window, "EventSource", { value: Stream });
}

test("live orders switch independently and history exports the selected bill", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  const { cart } = await (
    await page.request.post("/api/cart/items", {
      data: { dish_id: "D0001", quantity: 1 },
    })
  ).json();
  const make = (order_id: string, status: string, qty = 1) => ({
    order_id,
    status,
    created: new Date().toISOString(),
    summary: {
      ...cart,
      total: qty * cart.total,
      items: Array.from({ length: qty }, (_, i) => ({
        ...cart.items[0],
        member: String(i),
      })),
    },
    checkout: { method: "upi", delivery: "कृपया दरवाजे पर छोड़ दें।" },
  });
  const orders = [
    make("first001", "ACCEPTED"),
    make("second02", "PREPARING"),
    make("third003", "DELIVERED", 35),
    make("fourth04", "CANCELLED"),
  ];
  await page.route("**/api/orders", (route) =>
    route.fulfill({ json: { orders } }),
  );
  await page.addInitScript(mockStreams);
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      value: { requestPermission: async () => "denied" },
    });
  });
  await page.reload();
  const widget = page.locator(".liveOrders");
  await expect(widget).toContainText("first0");
  await expect(page.locator(".orderAlerts")).toBeEmpty();
  await widget.getByLabel("Next active order").click();
  await expect(widget).toContainText("second");
  const dispatch = (status: string) =>
    page.evaluate(
      (order) => {
        window.dispatchEvent(
          new MessageEvent("/api/orders/second02/stream", {
            data: JSON.stringify(order),
          }),
        );
      },
      { ...orders[1], status },
    );
  await dispatch("OUT_FOR_DELIVERY");
  await expect(page.locator(".orderAlerts")).toContainText(
    "#second02 · On the way",
  );
  await page.getByLabel("Dismiss update").click();
  await dispatch("ACCEPTED");
  await expect(widget).toContainText("On the way");
  await expect(page.locator(".orderAlerts")).toBeEmpty();
  await widget.locator(".openTrack").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("second02");
  await expect(dialog).toContainText("Simulated delivery partner");
  await dialog.getByText("Can I cancel?").click();
  await expect(dialog).toContainText("cancellation is closed");
  await dispatch("DELIVERED");
  await expect(dialog.locator("h3")).toHaveText("DELIVERED");
  await page.keyboard.press("Escape");
  await expect(widget).toContainText("first0");
  await page.getByRole("button", { name: "Orders", exact: true }).click();
  await page.locator(".alertOptions summary").click();
  await expect(page.getByLabel("Play a sound")).not.toBeChecked();
  await page.getByLabel("Browser alerts while away").click();
  await expect(page.locator(".alertOptions")).toContainText(
    "Notifications are off",
  );
  await expect(page.locator(".orderGroup")).toHaveCount(2);
  await page.getByLabel("Order status").selectOption("DELIVERED");
  await page.getByLabel("Search orders").fill("#third");
  await expect(page.locator(".order")).toHaveCount(1);
  await expect(page.locator(".order .photo")).toHaveCount(3);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Download receipt (PDF)").click(),
  ]);
  expect(download.suggestedFilename()).toBe("order-third003.pdf");
  const pdf = await PDFDocument.load(await readFile(await download.path()));
  expect(pdf.getPageCount()).toBeGreaterThan(1);
  expect(pdf.getTitle()).toContain("third003");
  await page.getByText("Reorder", { exact: true }).click();
  await expect(dialog).toContainText("Reorder needs an empty cart");
  await expect(dialog.locator(".cartItem")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByLabel("Search orders").fill("missing");
  await expect(page.getByText(/No matching orders/)).toBeVisible();
  await page.getByText("Reset", { exact: true }).click();
  await expect(page.locator(".order")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test("order alerts respect opt-in and fire only once for each transition", async ({
  page,
}) => {
  await page.addInitScript(mockStreams);
  await page.addInitScript(() => {
    const mark = (name: string) => performance.mark(name);
    class Sound {
      state = "running";
      currentTime = 0;
      async resume() {}
      async close() {}
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      }
      createOscillator() {
        return {
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
          start: () => mark("tone"),
          stop() {},
        };
      }
    }
    class BrowserAlert {
      static async requestPermission() {
        mark("permission");
        return "granted";
      }
      constructor() {
        mark("notification");
      }
    }
    Object.defineProperty(window, "AudioContext", { value: Sound });
    Object.defineProperty(window, "Notification", { value: BrowserAlert });
  });
  const order = {
    order_id: "test-id",
    status: "PLACED",
    created: new Date().toISOString(),
    summary: {
      items: [],
      total: 0,
      address: "Home",
      eta: 10,
      version: 1,
      host: true,
      group: false,
      locked: false,
      budget: 500,
    },
  };
  await page.route("**/api/orders", (route) =>
    route.fulfill({ json: { orders: [order] } }),
  );
  await page.goto("/#Orders");
  await page.locator(".alertOptions summary").click();
  await expect(page.locator(".order h3")).toHaveText("PLACED");
  const counts = () =>
    page.evaluate(() =>
      ["permission", "notification", "tone"].map(
        (key) => performance.getEntriesByName(key).length,
      ),
    );
  expect(await counts()).toEqual([0, 0, 0]);
  await page.getByLabel("Play a sound").check();
  await page.getByLabel("Browser alerts while away").check();
  await page.evaluate(() =>
    Object.defineProperty(document, "hidden", { value: true }),
  );
  const send = (status: string) =>
    page.evaluate(
      (payload) =>
        window.dispatchEvent(
          new MessageEvent("/api/orders/test-id/stream", {
            data: JSON.stringify(payload),
          }),
        ),
      { ...order, status },
    );
  await send("ACCEPTED");
  await expect.poll(counts).toEqual([1, 1, 1]);
  await send("ACCEPTED");
  await send("PREPARING");
  await expect.poll(counts).toEqual([1, 2, 2]);
  await page.getByLabel("Play a sound").uncheck();
  await page.getByLabel("Browser alerts while away").uncheck();
  await send("OUT_FOR_DELIVERY");
  await expect(page.locator(".order h3")).toHaveText("OUT FOR DELIVERY");
  expect(await counts()).toEqual([1, 2, 2]);
});
