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
  await expect(page.locator(".recording canvas")).toBeVisible();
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

test("interrupted browser dictation keeps interim words, resumes and offers opt-in phonetic corrections", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "MediaRecorder", { value: undefined });
    let n = 0;
    class FakeRecognition {
      onresult!: (e: { results: unknown[] }) => void;
      onend!: () => void;
      onerror!: (e: { error: string }) => void;
      start() {
        n++;
        const transcript = [
          "dosa under...",
          "300",
          "mujhe panir dikhao",
          "discard this",
        ][n - 1];
        this.onresult({
          results: [Object.assign([{ transcript }], { isFinal: n !== 1 })],
        });
      }
      stop() {
        if (n === 1) this.onerror({ error: "network" });
        else this.onend();
      }
      abort() {
        this.onend();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      value: FakeRecognition,
    });
  });
  await page.goto("/");
  const input = page.getByLabel("Message Genie");
  const start = page.getByLabel("Voice input");
  const stop = page.getByLabel("Stop recording");
  await input.fill("Show me");
  await start.click();
  await expect(page.locator(".voiceStatus")).toContainText("dosa under...");
  await stop.click();
  await expect(input).toHaveValue("Show me dosa under...");
  await expect(page.locator(".voiceStatus")).toContainText("incomplete");
  await start.click();
  await stop.click();
  await expect(input).toHaveValue("Show me dosa under 300");
  await input.clear();
  await start.click();
  await stop.click();
  await expect(input).toHaveValue("mujhe panir dikhao");
  await page.getByRole("button", { name: "paneer?" }).click();
  await expect(input).toHaveValue("mujhe paneer dikhao");
  await start.click();
  await page.locator(".voiceStatus").getByText("Cancel").click();
  await expect(input).toHaveValue("mujhe paneer dikhao");
  await expect(page.locator(".assistant")).toHaveCount(0);
  await page.getByLabel("Send message").click();
  await expect(page.locator(".assistant .dish").first()).toContainText(
    /paneer/i,
  );
  await expect(page.getByLabel("Open cart")).toHaveText("");
});

test("lost microphone salvages the last chunk and a low-confidence response stays editable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const track = { onended: null as null | (() => void), stop() {} };
    navigator.mediaDevices.getUserMedia = async () =>
      ({
        getTracks: () => [track],
        getAudioTracks: () => [track],
      }) as unknown as MediaStream;
    class Recorder {
      static isTypeSupported() {
        return true;
      }
      state = "inactive";
      ondataavailable!: (e: { data: Blob }) => void;
      onstop!: () => void;
      start() {
        this.state = "recording";
        window.addEventListener("disconnect-test", () => track.onended?.(), {
          once: true,
        });
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable({ data: new Blob(["mock clip"]) });
        queueMicrotask(() => this.onstop());
      }
    }
    Object.defineProperty(window, "MediaRecorder", { value: Recorder });
    Object.defineProperty(window, "AudioContext", { value: undefined });
  });
  let uploads = 0;
  await page.route("**/api/voice?language=en", (route) =>
    route.fulfill({
      json:
        ++uploads === 1
          ? { text: "I want dosa" }
          : { text: "under 300", review: true },
    }),
  );
  await page.goto("/");
  const mic = page.getByLabel("Voice input");
  const input = page.getByLabel("Message Genie");
  await mic.click();
  await expect(page.getByLabel("Stop recording")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("disconnect-test")));
  await expect(input).toHaveValue("I want dosa");
  await expect(page.locator(".voiceStatus")).toContainText("incomplete");
  await mic.click();
  await page.getByLabel("Stop recording").click();
  await expect(input).toHaveValue("I want dosa under 300");
  await expect(page.locator(".voiceStatus")).toContainText("unclear");
  await input.fill("I want dosa under 200");
  await expect(page.locator(".voiceStatus")).toHaveCount(0);
  expect(uploads).toBe(2);
  await expect(page.locator(".assistant")).toHaveCount(0);
});

test("the recording limit preserves the draft if browser dictation never signals end", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "MediaRecorder", { value: undefined });
    Object.defineProperty(window, "SpeechRecognition", {
      value: class {
        onresult!: (e: { results: unknown[] }) => void;
        start() {
          this.onresult({ results: [[{ transcript: "show me dosa" }]] });
        }
        stop() {}
        abort() {}
      },
    });
  });
  await page.clock.install();
  await page.goto("/");
  await page.getByLabel("Voice input").click();
  await expect(page.locator(".voiceStatus")).toContainText("show me dosa");
  await page.clock.fastForward(30001);
  await page.clock.fastForward(1600);
  await expect(page.getByLabel("Message Genie")).toHaveValue("show me dosa");
  await expect(page.locator(".voiceStatus")).toContainText("incomplete");
  await expect(page.locator(".assistant")).toHaveCount(0);
});

test("delayed Hindi voice, replay, stop and switching back to English in Hindi UI", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const available = [{ lang: "en-IN", localService: true }];
    const synth = Object.assign(new EventTarget(), {
      cancel() {
        document.body.dataset.audio = "stopped";
      },
      getVoices() {
        return available;
      },
      speak(u: SpeechSynthesisUtterance) {
        document.body.dataset.audio = u.voice?.lang + " " + u.text;
        u.onstart?.({} as SpeechSynthesisEvent);
      },
    });
    Object.defineProperty(window, "speechSynthesis", { value: synth });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(public text: string) {}
      },
    });
    window.addEventListener("test-voice", () => {
      available.push({ lang: "hi-IN", localService: true });
      synth.dispatchEvent(new Event("voiceschanged"));
    });
  });
  await page.goto("/");
  await page.getByLabel("Switch to Hindi").click();
  await page.getByLabel("जवाब सुनें").click();
  const box = page.getByLabel("जीनी को संदेश भेजें");
  await box.fill("नमस्ते");
  await box.press("Enter");
  await expect(page.locator(".assistant").last()).toContainText("नमस्ते");
  await page.evaluate(() => window.dispatchEvent(new Event("test-voice")));
  await expect(page.locator("body")).toHaveAttribute(
    "data-audio",
    /^hi-IN नमस्ते/,
  );
  await page.getByRole("button", { name: "सुनना रोकें" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-audio", "stopped");
  await page.getByRole("button", { name: "फिर से सुनें" }).click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-audio",
    /^hi-IN नमस्ते/,
  );
  await box.fill("Hello");
  await box.press("Enter");
  await expect(page.locator("body")).toHaveAttribute(
    "data-audio",
    /^en-IN Hi!/,
  );
});

test("low-confidence final browser dictation needs review before any action", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "MediaRecorder", { value: undefined });
    class Recognition {
      onresult!: (e: { results: unknown[] }) => void;
      onend!: () => void;
      start() {
        this.onresult({
          results: [
            Object.assign([{ transcript: "clear my cart", confidence: 0.3 }], {
              isFinal: true,
            }),
          ],
        });
      }
      stop() {
        this.onend();
      }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
  });
  await page.goto("/");
  await page.getByLabel("Voice input").click();
  await page.getByLabel("Stop recording").click();
  await expect(page.locator(".voiceStatus")).toContainText("unclear");
  const sending = page.waitForRequest(
    (r) => r.url().endsWith("/api/chat") && r.method() === "POST",
  );
  await page.getByLabel("Send message").click();
  expect((await sending).postDataJSON()).toMatchObject({
    source: "voice",
    uncertain: true,
  });
  await expect(page.locator(".assistant").last()).toContainText(
    "Check the text",
  );
  await expect(
    page.getByRole("button", { name: "Yes, clear cart" }),
  ).toHaveCount(0);
});
