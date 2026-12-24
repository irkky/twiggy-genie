import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("profile keeps dishes, restaurants and labelled addresses across reloads", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const dlg = page.getByRole("dialog");
  await page.locator(".dish").first().click();
  for (const name of ["Save dish", "Save restaurant"]) {
    const button = dlg.getByRole("button", { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Escape");
  await page.locator(".location").click();
  await dlg.getByLabel("Address", { exact: true }).fill("6 Garden Street");
  await dlg.getByLabel("Save as").selectOption("Home");
  await dlg.getByText("Save and use Home").click();
  await expect(dlg).toHaveCount(0);
  await page.reload();
  await page.locator(".dish").first().waitFor();
  await page.locator(".avatar").click();
  await expect(dlg).toContainText("6 Garden Street");
  await dlg.screenshot({ path: ".local/profile.png" });
  expect(
    (
      await new AxeBuilder({ page })
        .include(".sheet")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze()
    ).violations.map((x) => x.id),
  ).toEqual([]);
  await dlg.getByText("Favourites", { exact: true }).click();
  await expect(dlg.locator(".savedRow")).toHaveCount(2);
  await dlg
    .getByRole("button", { name: /Remove / })
    .last()
    .click();
  await expect(dlg.locator(".savedRow")).toHaveCount(1);
  await dlg.getByText("View menu").click();
  await expect(dlg.locator(".dish").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator(".location").click();
  await expect(dlg.getByRole("button", { name: "Use Home" })).toBeVisible();
  await dlg.getByLabel("Address", { exact: true }).fill("8 Main Road");
  await dlg.getByLabel("Save as").selectOption("Work");
  await dlg.getByText("Save and use Work").click();
  await expect(dlg).toHaveCount(0);
  await page.locator(".location").click();
  await dlg.getByText("Use Home").click();
  await expect(dlg).toHaveCount(0);
  await page.locator(".location").click();
  await expect(dlg.getByLabel("Address", { exact: true })).toHaveValue(
    "6 Garden Street",
  );
});
test("profile surfaces chat memory and switches the chat language", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByLabel("Message Genie");
  await page.locator(".dish").first().waitFor();
  await input.fill("I love South Indian food");
  await input.press("Enter");
  await page.locator(".assistant").last().waitFor();
  const dlg = page.getByRole("dialog");
  await page.locator(".avatar").click();
  await dlg.getByText("Genie memory").click();
  await expect(dlg).toContainText(/south indian/i);
  await dlg.getByText("Review reset in chat").click();
  await expect(input).toHaveValue("Clear my chat preferences");
  await input.press("Enter");
  await expect(page.locator(".assistant").last()).toContainText("cleared");
  await page.locator(".avatar").click();
  await dlg.getByText("Language & voice").click();
  await dlg.getByText("हिन्दी").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".chat")).toHaveAttribute("lang", "hi");
});
