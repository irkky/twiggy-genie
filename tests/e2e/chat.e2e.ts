import { test, expect, type Page } from "@playwright/test";
async function send(page: Page, text: string) {
  const box = page.getByLabel("Message Genie");
  const replies = page.locator(".assistant");
  const previous = await replies.count();
  await box.fill(text);
  await box.press("Enter");
  await expect(replies).toHaveCount(previous + 1);
  await expect(page.getByLabel("Send message")).toBeEnabled();
}
test("compare dishes, rate, copy, retry and revise without replaying a cart action", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".hero")).toContainText(
    "vegetarian options within ₹500",
  );
  await page.locator(".dish").first().waitFor();
  await send(page, "Show me spicy vegetarian food under 500");
  const first = page.locator(".assistant").first();
  await first.locator("summary").click();
  await expect(first.locator("details")).not.toContainText(
    /view_cart|get_recommendations|search_restaurants/,
  );
  const count = await first.locator(".dish").count();
  await first.getByText("Compare dishes").click();
  await expect(first.locator(".compareDish")).toHaveCount(count);
  await first.getByRole("button", { name: "Rating", exact: true }).click();
  await expect(first.locator(".compareFacts .highlight").first()).toContainText(
    "Rating",
  );
  await expect
    .poll(async () =>
      first
        .locator(".compareBlock")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <=
            document.querySelector(".composer")!.getBoundingClientRect().top,
        ),
    )
    .toBe(true);
  await first
    .locator(".compareBlock")
    .screenshot({ path: ".local/chat-comparison.png" });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await first.getByRole("button", { name: "Helpful", exact: true }).click();
  await expect(first.getByLabel("Helpful", { exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await first.getByLabel("Not helpful").click();
  await expect(first.getByLabel("Not helpful")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await first.getByLabel("Copy reply").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await first.locator("p").first().innerText(),
  );
  await page.reload();
  await expect(first.getByLabel("Not helpful")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await first.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".assistant")).toHaveCount(2);
  await expect(page.getByLabel("Open cart")).toHaveText("");
  const edit = page.getByLabel("Edit message").first();
  const box = page.getByLabel("Message Genie");
  await box.fill("unsent");
  await edit.click();
  await expect(box).toHaveValue("Show me spicy vegetarian food under 500");
  await page.locator(".editBanner button").click();
  await expect(box).toHaveValue("unsent");
  await edit.click();
  await send(page, "order a masala dosa");
  await expect(page.locator(".assistant").last()).toContainText(
    "Your cart is unchanged",
  );
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await send(page, "the first one");
  await expect(page.getByText("Yes, place order")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await expect(page.locator(".order")).toHaveCount(0);
});
test("pin, rename, find by message, reopen, unpin and delete a conversation", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await send(page, "show me dosa");
  const history = page.getByRole("button", { name: "History", exact: true });
  const dlg = page.getByRole("dialog");
  await history.click();
  await dlg.getByLabel(/Rename ·/).click();
  await dlg.getByLabel("Conversation title").fill("Sunday brunch");
  await dlg.getByText("Save", { exact: true }).click();
  await dlg.getByLabel("Pin · Sunday brunch", { exact: true }).click();
  await expect(dlg.getByLabel("Unpin · Sunday brunch")).toBeVisible();
  await page.keyboard.press("Escape");
  await send(page, "under 410");
  await page.getByRole("button", { name: "New chat" }).click();
  await send(page, "show me biryani");
  await history.click();
  await expect(dlg.locator(".historyItem").first()).toContainText(
    "Sunday brunch",
  );
  await dlg.getByLabel("Search conversations").fill("410");
  await expect(dlg.locator(".historyItem")).toHaveCount(1);
  await dlg.getByText("Sunday brunch").click();
  await expect(page.locator(".user").last()).toHaveText("under 410");
  await history.click();
  await dlg.getByLabel("Unpin · Sunday brunch").click();
  await expect(
    dlg.getByLabel("Pin · Sunday brunch", { exact: true }),
  ).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await dlg.getByLabel("Delete · Sunday brunch").click();
  await expect(page.locator(".hero")).toBeVisible();
  await history.click();
  await expect(dlg.getByText("show me biryani")).toBeVisible();
  await expect(dlg.getByText("Sunday brunch")).toHaveCount(0);
});

test("shows an animated Genie while waiting and respects reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/chat", async (route) => {
    await gate;
    await route.continue();
  });
  const input = page.getByLabel("Message Genie");
  await input.fill("show me dosa");
  await input.press("Enter");
  const progress = page.locator(".genieProgress");
  try {
    await expect(progress).toContainText("Reading your request");
    await expect(progress.locator(".genie")).toHaveCSS(
      "animation-name",
      "genieFloat",
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(progress.locator(".genie")).toHaveCSS(
      "animation-name",
      "none",
    );
    await expect(
      page.getByRole("button", { name: "History", exact: true }),
    ).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.locator(".assistant .dish").first()).toBeVisible();
  await expect(progress).toHaveCount(0);
});

test("mobile chat keeps the start of a recommendation visible and edits the live search", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await send(page, "Show me spicy vegetarian food under 500");
  const latest = page.locator(".assistant").last();
  const start = () =>
    latest.locator(".who").evaluate((el) => el.getBoundingClientRect().top);
  const jump = page.getByRole("button", { name: "Jump to latest" });
  const input = page.getByLabel("Message Genie");
  await expect(latest.locator(".genieChoice .dishBadge")).toContainText(
    "Genie’s choice",
  );
  await expect(latest.locator(".choiceReason")).not.toBeEmpty();
  await expect(latest.locator(".dishBadge")).toHaveCount(1);
  await expect(page.locator(".dayDivider")).toHaveCount(1);
  await expect(page.locator("time.messageTime")).toHaveCount(2);
  await expect.poll(start).toBeGreaterThanOrEqual(0);
  await expect(latest.locator(".who")).toBeInViewport();
  await jump.click();
  await expect(jump).toHaveCount(0);
  await expect(latest.locator(".replyActions")).toBeInViewport();
  await input.fill("hello\n".repeat(12));
  expect(await input.evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(
    144,
  );
  expect(await input.evaluate((el) => el.clientHeight)).toBeGreaterThan(90);
  await expect(latest.locator(".askGenie").first()).toBeDisabled();
  await input.fill("");
  expect(await input.evaluate((el) => el.clientHeight)).toBeLessThan(40);
  const card = latest.locator("article").nth(1);
  const dish = await card.locator(".dishLine strong").innerText();
  await card.locator(".askGenie").click();
  await card.getByRole("button", { name: "How spicy?" }).click();
  await expect(latest.locator(".searchFocus")).toContainText(dish);
  await expect(latest.locator(".replyText")).toContainText("spice level");
  await expect(
    page.locator(".assistant").first().locator(".dishQuestions"),
  ).toHaveCount(0);
  await latest.getByRole("button", { name: /Total budget/ }).click();
  await latest.getByRole("spinbutton").fill("260");
  await latest.getByRole("button", { name: "Apply" }).click();
  await expect(latest.locator(".filterRow")).toContainText("₹260");
  await expect(latest.locator(".filterRow")).toContainText("Spicy");
  await expect.poll(start).toBeGreaterThanOrEqual(0);
  await expect(latest.locator(".who")).toBeInViewport();
  await expect(page.locator(".filterRow")).toHaveCount(1);
  const time = await latest.locator("time").getAttribute("datetime");
  await page.reload();
  await expect(latest.locator(".filterRow")).toContainText("₹260");
  await expect(latest.locator("time")).toHaveAttribute("datetime", time!);
  await expect(page.getByLabel("Open cart")).toHaveText("");
  await page.getByLabel("Switch to Hindi").click();
  await latest.getByRole("button", { name: /तीखापन/ }).click();
  await latest.getByRole("button", { name: "कोई भी" }).click();
  await expect(latest.locator(".replyText")).toContainText(/[अ-ह]/);
  await expect(latest.getByRole("button", { name: /तीखापन/ })).toHaveText(
    "तीखापन",
  );
  await expect(latest.locator(".filterRow")).toContainText("₹260");
  await expect(latest.locator(".genieChoice .dishBadge")).toContainText(
    "जीनी की पसंद",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("reading earlier turns is not interrupted when a reply arrives", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await send(page, "Show me spicy vegetarian food under 500");
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/chat", async (route) => {
    await hold;
    await route.continue();
  });
  const input = page.getByLabel("Message Genie");
  await input.fill("Show me biryani");
  await input.press("Enter");
  try {
    await expect(page.locator(".genieProgress")).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator(".dayDivider")).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Jump to latest" }),
    ).toBeVisible();
  } finally {
    release();
  }
  await expect(page.locator(".assistant")).toHaveCount(2);
  await expect(page.locator(".dayDivider")).toBeInViewport();
  await page.getByRole("button", { name: "Jump to latest" }).click();
  await expect(page.locator(".replyActions").last()).toBeInViewport();
});
