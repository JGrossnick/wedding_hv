import { expect, test } from "@playwright/test";

test("app responds with German document", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBeLessThan(500);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
});
