import { test, expect } from "@playwright/test";

/**
 * Talent marketplace journey in the browser, against the local staging build.
 * Public pages need nothing. The sign-up part needs staging Supabase settings
 * (email sign-up with auto confirm, as scripts/apply-staging-sql.mjs sets up).
 */

test.describe("talent marketplace pages", () => {
  test("home page leads with finding talent", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Find talent" }).first()).toBeVisible();
    await expect(page.getByText("Browse by category")).toBeVisible();
  });

  for (const path of ["/discover", "/projects", "/opportunities"]) {
    test(`${path} renders`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBeLessThan(500);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // The page must load its data, not only its heading.
      await expect(page.getByText(/not available right now|could not be loaded/i)).toHaveCount(0);
    });
  }
});

test.describe("talent sign-up", () => {
  test.skip(
    !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Needs the staging Supabase settings",
  );

  test("a new person signs up, offers a talent and lands on their profile", async ({ page }) => {
    const stamp = Date.now().toString(36);
    await page.goto("/auth?mode=signup");
    await page.locator("#fullName").fill(`E2E Talent ${stamp}`);
    await page.locator("#email").fill(`e2e-talent-${stamp}@example.com`);
    await page.locator("#password").fill(`Talent-${stamp}-pass`);
    await page.locator("#acceptedTerms").click();
    await page.getByRole("button", { name: "Create account" }).click();

    await page.waitForURL(/\/onboarding/, { timeout: 30_000 });
    await page.getByRole("button", { name: /I offer a talent or service/ }).click();
    await page.locator("#talent-name").fill(`E2E Talent ${stamp}`);
    await page.locator("#talent-city").fill("Gweru");
    await page.getByRole("button", { name: /Continue to my profile/ }).click();

    await page.waitForURL(/\/profile/, { timeout: 30_000 });
    try {
      await expect(page.getByText(/18 or older/)).toBeVisible({ timeout: 20_000 });
    } catch (error) {
      // Print what the person sees, so a failure on CI can be read from the log.
      console.log(`[talent-journey] url ${page.url()}`);
      console.log(
        `[talent-journey] page text\n${(await page.locator("body").innerText()).slice(0, 1500)}`,
      );
      throw error;
    }

    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: /Finish my profile|Edit profile/ })).toBeVisible({
      timeout: 15_000,
    });
  });
});
