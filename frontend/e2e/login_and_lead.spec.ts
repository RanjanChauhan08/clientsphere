// Assessment 01 / 12 e2e evidence (Playwright). Requires the full stack
// running (docker compose up, or the local dev instructions in the README)
// and `npx playwright install` once. Run with: npm run test:e2e
import { test, expect } from "@playwright/test";

test("a sales manager can log in and create a lead end-to-end", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill("manager@acmedemo.test");
  // Password field has no visible label text in the current markup; select by type.
  await page.locator('input[type="password"]').fill("Passw0rd!");
  await page.getByRole("button", { name: /sign in/i }).click();

  await expect(page).toHaveURL("/");
  await page.goto("/leads");
  await page.getByPlaceholder("First name").fill("Playwright");
  await page.getByPlaceholder("Email").fill(`pw-${Date.now()}@example.test`);
  await page.getByRole("button", { name: /add lead/i }).click();

  await expect(page.getByText("Playwright")).toBeVisible();
});
