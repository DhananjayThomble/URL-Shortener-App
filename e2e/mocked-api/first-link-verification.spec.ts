import { expect, test } from "@playwright/test";
import { MOCK_USER, mockApi, seedMockSession } from "../support/mock-api";

test("#1065 an unverified owner can resend the verification email from their dashboard", async ({ page }) => {
  await seedMockSession(page);
  const api = await mockApi(page, {
    "GET /auth/me": { status: 200, body: { ...MOCK_USER, emailVerified: false } },
    "POST /auth/email/resend": { status: 202 },
  });

  await page.goto("/links");
  const notice = page.getByRole("region", { name: "Email verification" });
  await expect(notice.getByRole("heading", { name: "Verify your email to activate your links" })).toBeVisible();
  await notice.getByRole("button", { name: "Resend verification email" }).click();
  await expect(notice.getByRole("status")).toHaveText("Check your inbox for a new verification link.");
  expect(api.callsTo("POST", "/auth/email/resend").map(({ body }) => body)).toEqual([{ email: MOCK_USER.email }]);
});

test("#1065 a verification link opened in another tab clears the dashboard notice", async ({ page, context }) => {
  let verified = false;
  await seedMockSession(page);
  await mockApi(page, {
    "GET /auth/me": () => ({ status: 200, body: { ...MOCK_USER, emailVerified: verified } }),
  });

  await page.goto("/links");
  const notice = page.getByRole("region", { name: "Email verification" });
  await expect(notice).toBeVisible();

  const emailTab = await context.newPage();
  await mockApi(emailTab, {
    "POST /auth/email/verify": () => {
      verified = true;
      return { status: 204 };
    },
  });
  await emailTab.goto("/verify-email?token=verification-test-token");
  await expect(emailTab.getByRole("heading", { name: "Email verified" })).toBeVisible();
  await expect(notice).toHaveCount(0);
});
