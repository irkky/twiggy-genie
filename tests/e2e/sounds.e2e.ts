import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Decode the actual shipped assets without sending anything to a speaker.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const param = {
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
    };
    class SilentContext {
      state = "running";
      currentTime = 0;
      async close() {}
      async resume() {}
      createGain() {
        return { gain: param, connect() {} };
      }
      createOscillator() {
        return {
          connect() {},
          frequency: param,
          start() {
            performance.mark("tone");
          },
          stop() {},
        };
      }
      decodeAudioData(data: ArrayBuffer) {
        return new OfflineAudioContext(1, 24000, 24000).decodeAudioData(data);
      }
      createBufferSource() {
        return {
          connect() {},
          buffer: null as AudioBuffer | null,
          start() {
            performance.mark(
              "clip-" + Math.round(this.buffer!.duration * 1000),
            );
          },
          stop() {},
        };
      }
    }
    Object.defineProperty(window, "AudioContext", { value: SilentContext });
  });
});
const toggle = (page: Page) =>
  page.locator("header.top").getByLabel("Sound effects");
const played = (page: Page) =>
  page.evaluate(() =>
    performance
      .getEntriesByType("mark")
      .map((x) => x.name)
      .filter((x) => /^(tone|clip-)/.test(x)),
  );
async function openSettings(page: Page) {
  await page.getByLabel("Profile and preferences").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Sound & notifications", { exact: true }).click();
  await expect(dialog.getByLabel("Effects volume")).toBeVisible();
  return dialog;
}
test("sound settings are accessible, opt-in and persist with the order controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await page.getByLabel("Toggle dark mode").click();
  const panel = await openSettings(page);
  await panel.screenshot({ path: ".local/sound/settings.png" });
  expect(await played(page)).toEqual([]);
  expect(
    await panel.evaluate((d) => d.scrollWidth - d.clientWidth),
  ).toBeLessThanOrEqual(1);
  const audit = await new AxeBuilder({ page })
    .include(".sounds")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((x) => x.id)).toEqual([]);
  const clips: string[] = [];
  for (const [cue, length] of [
    ["genie", "500"],
    ["reward", "400"],
    ["PLACED", "800"],
    ["DELIVERED", "1000"],
  ]) {
    await panel.getByLabel("Preview sounds").selectOption(cue);
    await panel.getByRole("button", { name: "Preview", exact: true }).click();
    clips.push("clip-" + length);
    await expect.poll(() => played(page)).toEqual(clips);
  }
  await expect(panel.getByLabel("Sound effects")).not.toBeChecked();
  await panel.getByLabel("Sound effects").check();
  await panel.getByRole("button", { name: "Minimal" }).click();
  await panel.getByLabel("Effects volume").press("ArrowLeft");
  await panel.getByLabel("Order updates").uncheck();
  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  expect(await played(page)).toEqual([]);
  await openSettings(page);
  await expect(panel.getByLabel("Effects volume")).toHaveValue("69");
  await expect(panel.getByRole("button", { name: "Minimal" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Orders", exact: true }).click();
  await page.locator(".alertOptions summary").click();
  await expect(page.getByLabel("Play a sound")).not.toBeChecked();
  await page.getByLabel("Play a sound").check();
  await toggle(page).click();
  await expect(page.getByLabel("Play a sound")).not.toBeChecked();
});

test("an optimistic add is silent and a failed add only signals the error", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    "**/api/tool/add_to_cart",
    async (route) => {
      await gate;
      await route.fulfill({ status: 503, json: { error: "Add failed" } });
    },
    { times: 1 },
  );
  await page.goto("/");
  await toggle(page).click();
  await page.locator(".gridFood .add").first().click();
  await expect(page.locator("aside .quantity b")).toHaveText("1");
  expect(await played(page)).toEqual([]);
  release();
  await expect(page.locator(".notice")).toContainText("Add failed");
  expect(await played(page)).toEqual(["tone"]);
  await expect(page.locator("aside .quantity")).toHaveCount(0);
});

test("a completed reply, confirmed cart edit and placement use distinct cues once", async ({
  page,
}) => {
  await page.goto("/");
  await toggle(page).click();
  const box = page.getByLabel("Message Genie");
  const send = async (text: string) => {
    await box.fill(text);
    await box.press("Enter");
    await expect(page.getByLabel("Send message")).toBeEnabled();
  };
  await send("Hello");
  await expect.poll(() => played(page)).toEqual(["clip-500"]);
  await send("order a masala dosa");
  await expect.poll(() => played(page)).toEqual(["clip-500", "tone"]);
  await page.getByText("Yes, place order").click();
  await expect
    .poll(() => played(page))
    .toEqual(["clip-500", "tone", "clip-800"]);
  await page.getByRole("button", { name: "Orders", exact: true }).click();
  await expect(page.locator(".order h3")).toHaveText("PLACED");
  expect(await played(page)).toEqual(["clip-500", "tone", "clip-800"]);
  await page.reload();
  await expect(page.locator(".order h3")).toHaveText(/PLACED|ACCEPTED/);
  expect(await played(page)).toEqual([]);
});

test("a verified offer, failed payment and successful retry have distinct sounds", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  const add = await page.request.post("/api/cart/items", {
    data: { dish_id: "D0001", quantity: 1 },
  });
  expect(add.ok()).toBeTruthy();
  await page.reload();
  await toggle(page).click();
  await page.locator("aside").getByText("Review order").click();
  const panel = page.getByRole("dialog");
  await panel.getByText("Apply offer").click();
  await expect.poll(() => played(page)).toEqual(["clip-400"]);
  await panel.getByText("UPI", { exact: true }).click();
  await panel.getByLabel(/Simulate a failed/).check();
  await panel.getByRole("button", { name: /Yes, place order/ }).click();
  await expect(panel.getByRole("alert")).toContainText("Demo payment failed");
  expect(await played(page)).toEqual(["clip-400", "tone"]);
  await panel.getByText(/Retry payment/).click();
  await expect(page.locator(".successPanel")).toBeVisible();
  await expect
    .poll(() => played(page))
    .toEqual(["clip-400", "tone", "clip-800"]);
});

test("dictation cues bracket capture and spoken responses suppress reply sounds", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "MediaRecorder", { value: undefined });
    class Recognition {
      onresult!: (e: unknown) => void;
      onend!: () => void;
      start() {
        performance.mark("capture");
        this.onresult({
          results: [
            Object.assign([{ transcript: "Show idli", confidence: 1 }], {
              isFinal: true,
            }),
          ],
        });
      }
      stop() {
        performance.mark("release");
        this.onend();
      }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
    // Native utterances reject plain-object voices from the synthetic device.
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [{ lang: "en-IN" }],
        cancel() {},
        speak(u: SpeechSynthesisUtterance) {
          u.onstart?.(new Event("start") as SpeechSynthesisEvent);
          performance.mark("spoken");
          u.onend?.(new Event("end") as SpeechSynthesisEvent);
        },
      },
    });
  });
  await page.goto("/");
  await toggle(page).click();
  await page.getByLabel("Voice input").click();
  await expect(page.getByLabel("Stop recording")).toBeVisible();
  await page.getByLabel("Stop recording").click();
  await expect(page.getByLabel("Message Genie")).toHaveValue("Show idli");
  const marks = await page.evaluate(() =>
    performance
      .getEntriesByType("mark")
      .filter((x) => ["tone", "capture", "release"].includes(x.name))
      .map(({ name, startTime }) => ({ name, startTime })),
  );
  expect(marks.map((m) => m.name)).toEqual([
    "tone",
    "capture",
    "release",
    "tone",
  ]);
  expect(marks[1].startTime - marks[0].startTime).toBeGreaterThanOrEqual(150);
  await page.getByLabel("Speak responses").click();
  await page.getByLabel("Message Genie").press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() => performance.getEntriesByName("spoken").length),
    )
    .toBeGreaterThan(0);
  expect(await played(page)).toEqual(["tone", "tone"]);
});
