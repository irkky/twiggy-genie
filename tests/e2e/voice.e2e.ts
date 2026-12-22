import { test, expect } from "@playwright/test";
test("Hindi recording uses one stream, can be cancelled and only fills a draft", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let count = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      document.body.dataset.opens = String(++count);
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      const tone = ctx.createOscillator();
      if (count !== 3) tone.connect(dest);
      tone.start();
      const track = dest.stream.getAudioTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        tone.stop();
        void ctx.close();
        document.body.dataset.stopped = String(count);
      };
      return dest.stream;
    };
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        cancel() {},
        getVoices() {
          return [{ lang: "hi-IN" }];
        },
        speak(u: SpeechSynthesisUtterance) {
          document.body.dataset.spoken = u.lang + " " + u.text;
        },
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(public text: string) {}
      },
    });
  });
  let uploads = 0;
  await page.route("**/api/voice?language=hi", async (route) => {
    uploads++;
    expect(route.request().postDataBuffer()?.length).toBeGreaterThan(0);
    await route.fulfill({ json: { text: "नमस्ते" } });
  });
  await page.goto("/");
  await page.getByLabel("Switch to Hindi").click();
  await page.reload();
  const mic = page.getByLabel("बोलकर लिखें");
  await mic.click();
  await page.getByText("रद्द करें", { exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-stopped", "1");
  expect(uploads).toBe(0);
  await mic.click();
  await expect(page.getByText(/सुन रहा हूँ/)).toBeVisible();
  await page.waitForTimeout(450);
  await page.getByLabel("रिकॉर्डिंग रोकें").click();
  const box = page.getByLabel("जीनी को संदेश भेजें");
  await expect(box).toHaveValue("नमस्ते");
  await expect(page.locator("body")).toHaveAttribute("data-stopped", "2");
  await expect(page.locator(".assistant")).toHaveCount(0);
  expect(uploads).toBe(1);
  await mic.click();
  await page.waitForTimeout(550);
  await page.getByLabel("रिकॉर्डिंग रोकें").click();
  await expect(page.getByText(/आवाज़ नहीं मिली/)).toBeVisible();
  expect(uploads).toBe(1);
  await expect(box).toHaveValue("नमस्ते");
  await page.getByLabel("जवाब सुनें").click();
  await box.press("Enter");
  await expect(page.locator(".assistant").last()).toContainText("नमस्ते");
  await expect(page.locator("body")).toHaveAttribute(
    "data-spoken",
    /^hi-IN नमस्ते/,
  );
  await page.getByLabel("अंग्रेज़ी में बदलें").click();
  await page.getByLabel("Message Genie").fill("Hello");
  await page.getByLabel("Message Genie").press("Enter");
  await expect(page.locator(".assistant").last()).toContainText("Hi!");
});
test("denied permission preserves the draft and shows a recovery path", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await page.goto("/");
  await page.getByLabel("Message Genie").fill("my draft");
  await page.getByLabel("Voice input").click();
  await expect(page.getByText(/Allow microphone access/)).toBeVisible();
  await expect(page.getByLabel("Message Genie")).toHaveValue("my draft");
});
