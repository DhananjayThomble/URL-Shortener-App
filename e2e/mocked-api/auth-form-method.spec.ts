import { expect, test } from "@playwright/test";

test.describe("server-rendered auth forms", () => {
  test.use({ javaScriptEnabled: false });

  test("uses POST on the password recovery form", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(page.getByLabel("Email").locator("xpath=ancestor::form")).toHaveAttribute("method", "post");
  });
});

for (const route of ["/login", "/register"]) {
  test(`uses POST on the credential form at ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByLabel("Password").locator("xpath=ancestor::form")).toHaveAttribute("method", "post");
  });
}

test("uses POST in the reset password form", async ({ page }) => {
  await page.goto("/reset-password?token=example");
  await expect(page.getByLabel("New password").locator("xpath=ancestor::form")).toHaveAttribute("method", "post");
});

test("uses POST when an expired verification link offers a resend", async ({ page }) => {
  await page.route("**/auth/verify-email", (route) => route.fulfill({
    status: 400,
    json: { message: "This verification link has expired." },
  }));
  await page.goto("/verify-email?token=example");
  await expect(page.getByRole("button", { name: "Resend verification email" }).locator("xpath=ancestor::form")).toHaveAttribute("method", "post");
});
