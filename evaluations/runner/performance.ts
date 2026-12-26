import { chromium } from "@playwright/test";
const url = new URL(process.env.BASE_URL || "http://localhost:3000");
if (!["localhost", "127.0.0.1"].includes(url.hostname))
  throw Error("Use a local test build with Groq disabled.");
async function main() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    args: ["--mute-audio"],
  });
  const samples: Record<string, number[]> = {};
  const add = (name: string, x: number) => {
    (samples[name] ??= []).push(x);
  };
  try {
    for (let run = 0; run < 5; run++) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      await page.addInitScript(() => {
        for (const type of [
          "largest-contentful-paint",
          "layout-shift",
          "event",
        ]) {
          new PerformanceObserver((list) => {
            for (const e of list.getEntries() as (PerformanceEntry & {
              hadRecentInput?: boolean;
              value?: number;
              interactionId?: number;
            })[]) {
              if (type === "layout-shift" && !e.hadRecentInput)
                performance.mark("shift", { detail: e.value });
              if (type === "largest-contentful-paint")
                performance.mark("paint", { detail: e.startTime });
              if (type === "event" && e.interactionId)
                performance.mark("interaction", { detail: e.duration });
            }
          }).observe({
            type,
            buffered: true,
            durationThreshold: 16,
          } as PerformanceObserverInit);
        }
      });
      await page.goto(url.origin);
      await page.locator(".dish").first().waitFor();
      await page.waitForLoadState("networkidle");
      const initial = await page.evaluate(() => {
        const assets = performance.getEntriesByType(
          "resource",
        ) as PerformanceResourceTiming[];
        return {
          jsKB:
            assets
              .filter((x) => x.name.includes(".js"))
              .reduce((s, x) => s + x.encodedBodySize, 0) / 1000,
          LCP: (
            performance.getEntriesByName("paint").at(-1) as
              PerformanceMark | undefined
          )?.detail,
          CLS: performance
            .getEntriesByName("shift")
            .reduce((n, e) => n + (e as PerformanceMark).detail, 0),
          ...Object.fromEntries(
            ["bootstrap", "restaurants", "orders"].map((key) => [
              key,
              assets.find((x) => x.name.includes("/api/" + key))?.duration,
            ]),
          ),
        };
      });
      for (const [k, v] of Object.entries(initial))
        if (typeof v === "number") add(k, v);
      for (let j = 0; j < 4; j++) {
        const start = performance.now();
        const res = await page.request.get(url.origin + "/api/cart");
        if (!res.ok()) throw Error("Cart probe failed");
        add("warmCart", performance.now() - start);
        for (const m of res
          .headers()
          ["server-timing"]?.matchAll(/(pool|auth|db|app);dur=([\d.]+)/g) ?? [])
          add(m[1], Number(m[2]));
      }
      await page.evaluate(() => {
        const root = document.querySelector("aside")!;
        document.querySelector(".gridFood .add")!.addEventListener(
          "click",
          () => {
            performance.mark("tap");
            const observer = new MutationObserver(() => {
              if (root.querySelector(".cartItem")) {
                performance.measure("cartFeedback", "tap");
                observer.disconnect();
              }
            });
            observer.observe(root, { subtree: true, childList: true });
          },
          { once: true },
        );
      });
      await page.locator(".gridFood .add").first().click();
      await page.locator("aside .cartItem").first().waitFor();
      const box = page.getByLabel("Message Genie");
      await box.fill("Which vegetarian dosas are under 400?");
      await page.getByLabel("Send message").click();
      await page.waitForFunction(
        () => performance.getEntriesByName("genie.total").length > 0,
      );
      await page.waitForTimeout(200);
      for (const entry of await page.evaluate(() =>
        performance
          .getEntriesByType("measure")
          .filter((m) =>
            ["genie.total", "genie.firstText", "cartFeedback"].includes(m.name),
          )
          .map((m) => [m.name, m.duration] as const),
      ))
        add(...entry);
      add(
        "maxEvent",
        await page.evaluate(() =>
          Math.max(
            0,
            ...performance
              .getEntriesByName("interaction")
              .map((m) => (m as PerformanceMark).detail),
          ),
        ),
      );
      await page.context().close();
    }
    for (const [metric, values] of Object.entries(samples)) {
      const sorted = values.slice().sort((a, b) => a - b);
      const q = (n: number) =>
        Number(sorted[Math.ceil(n * sorted.length) - 1].toFixed(3));
      console.log(metric, {
        samples: sorted.length,
        first: values[0].toFixed(3),
        median: q(0.5),
        p95: q(0.95),
      });
    }
  } finally {
    await browser.close();
  }
}
void main();
