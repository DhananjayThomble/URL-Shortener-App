import { expect, test } from "@playwright/test";
import { mockApi, nestError, seedMockSession } from "../support/mock-api";

const workspaceId = "00000000-0000-4000-8000-000000000101";
const paymentId = "00000000-0000-4000-8000-000000000102";
const workspaceRoute = `/admin/workspaces/${workspaceId}`;
const refundRoute = `/admin/payments/${paymentId}/refund`;
const createdAt = "2026-06-15T10:00:00.000Z";

test("a platform admin reviews a captured payment and submits an audited refund reason", async ({ page }) => {
  await seedMockSession(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let status = "captured";
  const api = await mockApi(page, {
    "GET /admin/me": {
      status: 200,
      body: { id: "admin", name: "Admin", email: "operator@example.test", isPlatformAdmin: true },
    },
    [`GET ${workspaceRoute}`]: {
      status: 200,
      body: {
        id: workspaceId, name: "Billing lab", slug: "billing-lab", plan: "Starter",
        currency: "INR", retentionYears: 1, clicksIncluded: 1_000, clicksThisMonth: 0,
        linkCount: 0, memberCount: 0, domainCount: 0, members: [], createdAt,
      },
    },
    [`GET ${workspaceRoute}/billing-events`]: () => ({
      status: 200,
      body: {
        workspaceId, events: [],
        payments: [{ id: paymentId, providerPaymentId: "pay_test", amount: "5900", currency: "INR", status, createdAt }],
      },
    }),
    [`POST ${refundRoute}`]: ({ body }) => {
      if ((body as { reason?: string })?.reason !== "Duplicate charge") return nestError(400, "A reason is required.");
      status = "refunded";
      return { status: 200, body: { paymentId, providerPaymentId: "pay_test", status } };
    },
  });

  await page.goto(workspaceRoute);
  const billing = page.getByRole("region", { name: "Workspace billing" });
  const review = billing.getByRole("button", { name: "Review refund" });
  await review.click();
  await expect(billing.getByRole("button", { name: "Confirm refund" })).toBeDisabled();
  await billing.getByRole("button", { name: "Cancel" }).click();
  expect(api.callsTo("POST", refundRoute)).toHaveLength(0);

  await review.click();
  await billing.getByLabel("Refund reason").fill("Duplicate charge");
  await billing.getByRole("button", { name: "Confirm refund" }).click();
  await expect(billing.getByRole("status")).toHaveText("Refund accepted by the payment provider.");
  await expect(billing.getByRole("cell", { name: "refunded" })).toBeVisible();
  await expect(review).toHaveCount(0);
  expect(api.callsTo("POST", refundRoute)).toHaveLength(1);
  expect(api.callsTo("POST", refundRoute)[0]?.body).toEqual({ reason: "Duplicate charge" });
});
