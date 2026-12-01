/**
 * Journey 4 — Routing rules
 *
 * Add a country rule to a link, follow it with the viewer country header
 * and assert the visitor reaches the rule's
 * target. A non-matching visitor should get the default destination.
 *
 * Oracles:
 *   - packages/contract/src/link.ts — RoutingRule schema
 *   - packages/domain — routing chain: first match wins; non-match → default
 *   - Invariant: a link with country=US rule pointing to DEST_US must
 *     send a US-country request to DEST_US and other country to DEST_DEFAULT.
 *   - The staging redirect service reads the viewer-country header used
 *     by CloudFront in production.
 */

import { expect, test } from "@playwright/test";
import {
  makeEmail,
  seedUser,
  seedAccount,
  createLink,
  REDIRECT_URL,
  API_URL,
} from "./helpers";

const DEST_DEFAULT = "https://example.com/j4-default";
const DEST_US = "https://example.com/j4-us";

test.describe("Journey 4 — Routing rules", () => {
  test("country rule: matching visitor → rule target; non-matching → default", async ({ page }) => {
    /* ---- Setup: register account, create link ---- */
    const session = await seedUser(makeEmail("j4"));

    // Create the link via API to get its id
    const link = await createLink(session.accessToken, {
      destination: DEST_DEFAULT,
    });

    /* ---- Add a routing rule via PATCH /links/:id ---- */
    const ruleId = `r-${Date.now().toString(36)}`;
    const patchRes = await fetch(`${API_URL}/links/${link.id}`, {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        rules: [
          {
            id: ruleId,
            when: { country: "US" },
            then: DEST_US,
          },
        ],
      }),
    });
    expect(patchRes.ok, `PATCH /links/${link.id} should succeed`).toBe(true);
    const updated = await patchRes.json() as { rules?: Array<{ id: string; when: { country?: string }; then: string }> };
    // Oracle: the returned Link has our rule
    expect(updated.rules?.length, "Link should have one rule").toBe(1);
    expect(updated.rules?.[0].when.country, "Rule should target US").toBe("US");
    expect(updated.rules?.[0].then, "Rule destination should be DEST_US").toBe(DEST_US);

    /* ---- Verify through the UI: navigate to links and check the link detail ---- */
    await seedAccount(page, session);
    await page.goto("/links");
    await expect(page).toHaveURL(/\/links/);

    // The copy button for our link should be visible
    await expect(
      page.getByRole("button", { name: new RegExp(`Copy short link .+/${link.slug}`) }),
    ).toBeVisible({ timeout: 15_000 });

    /* ---- Test the redirect: simulate a US visitor ---- */
    const shortUrl = `${REDIRECT_URL}/${link.slug}`;

    for (const [country, destination] of [["US", DEST_US], ["DE", DEST_DEFAULT]] as const) {
      const response = await page.request.get(shortUrl, {
        headers: { "cloudfront-viewer-country": country },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(302);
      expect(response.headers().location).toBe(destination);
    }
  });
});
