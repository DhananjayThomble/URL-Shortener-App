import { expect, test, type Page } from "@playwright/test";
import { MOCK_USER, MOCK_WORKSPACE, mockApi, seedMockSession } from "../support/mock-api";

/* #795 — the marketing pages and Settings made claims the product contradicts.
   Each assertion below pins one corrected string; the oracle for every one is a
   repo document or a control the app actually ships:

   - The hosted Free plan starts on the shared domain. Custom domains are paid
     and automatic hosted HTTPS is still tracked by #967.
   - Retention: Settings offers 1 year / 3 years / Forever-up-to-the-operator's-limit
     and says rollups are kept regardless (SELF-HOSTING.md "Retention"), so
     "retained analytics history carries no limit" was false.
   - Self-host: the guide is six steps, not one command (SELF-HOSTING.md §2-§5).
     The commands asserted here are the ones that guide gives; the Node test
     web/src/lib/self-host-quickstart.test.ts checks them against the file itself.
   - Settings must not show an environment-variable name to an end user.

   The marketing routes are static, so they need no API. Run on desktop and, via
   the pixel-7 project, on a phone. */

const body = (page: Page) => page.locator("body");

test.describe("marketing copy (#795)", () => {
  test("/pricing distinguishes the hosted Free plan from paid custom domains", async ({ page }) => {
    await page.goto("/pricing");
    const text = await body(page).innerText();

    expect(text).not.toMatch(/forever,\s*for now/i);
    expect(text).not.toMatch(/every plan/i);
    await expect(page.getByText("$0", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("Shared SnapURL domain", { exact: true })).toBeVisible();
    await expect(page.getByText(/custom domains require a paid plan/i)).toBeVisible();
    await expect(page.getByText(/automatic HTTPS.*still in development/i)).toBeVisible();
    expect(text).not.toMatch(/unlimited|unmetered/i);
  });

  test("/pricing: retained analytics history is not listed as limitless; the retention setting is explained", async ({ page }) => {
    await page.goto("/pricing");

    await expect(page.getByRole("heading", { name: "Analytics retention" })).toBeVisible();
    await expect(page.getByText(/Settings controls how long SnapURL keeps raw click data/)).toBeVisible();
    await expect(page.getByText(/aggregated totals remain available/i)).toBeVisible();
    expect(await body(page).innerText()).not.toMatch(/analytics history.*(?:unlimited|limitless)/i);
  });

  test("/product: no 'every plan', and the preview bullet matches what /p/<slug> renders", async ({ page }) => {
    await page.goto("/product");
    const text = await body(page).innerText();

    expect(text).not.toMatch(/every plan/i);
    expect(text).not.toMatch(/get automatic SSL|domains are never metered/i);
    expect(text).not.toMatch(/Shows destination, owner and expiry/);
    await expect(page.getByText("Shows the destination, owner and any expiry or start date")).toBeVisible();
    await expect(page.getByText("Destination hidden until the password is entered, on protected links")).toBeVisible();
  });

  test("/ : no 'one command' and no 'every plan'", async ({ page }) => {
    await page.goto("/");
    const text = await body(page).innerText();

    expect(text).not.toMatch(/one command/i);
    expect(text).not.toMatch(/every plan/i);
    expect(text).not.toMatch(/get automatic SSL|domains aren.t metered/i);
    await expect(page.getByText("self-host with Docker Compose", { exact: false }).first()).toBeVisible();
  });

  test("/self-host: shows the real commands from SELF-HOSTING.md instead of claiming one command", async ({ page }) => {
    await page.goto("/self-host");
    const text = await body(page).innerText();

    expect(text).not.toMatch(/one command/i);
    expect(text).not.toMatch(/every plan/i);

    const quickstart = page.getByRole("region", { name: "Quick start" });
    await expect(quickstart).toBeVisible();
    await expect(page.getByText(/dashboard deployed separately/i)).toBeVisible();
    const code = quickstart.locator("pre");
    await expect(code).toContainText("git clone https://github.com/DhananjayThomble/URL-Shortener-App.git");
    await expect(code).toContainText("cd URL-Shortener-App/deploy/single-node");
    await expect(code).toContainText("./init.sh");
    await expect(code).toContainText("docker compose -f docker-compose.yml -f docker-compose.source.yml build");
    await expect(code).toContainText("docker compose -f docker-compose.yml -f docker-compose.source.yml up -d");
    await expect(code).toContainText("docker compose -f docker-compose.yml -f docker-compose.source.yml --profile migrate up migrate");

    // The steps that are not a command are said out loud, and the full guide is one click away.
    await expect(quickstart.getByText("APP_DOMAIN", { exact: false }).first()).toBeVisible();
    const guide = quickstart.getByRole("link", { name: /full self-hosting guide/i });
    await expect(guide).toHaveAttribute("href", /\/blob\/main\/SELF-HOSTING\.md$/);

    // The commands scroll inside their own box; they must not widen the page (390px phones).
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("/self-host: the page title/description do not promise one command", async ({ page }) => {
    await page.goto("/self-host");
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description ?? "").not.toMatch(/one command/i);
  });

  test("/settings: no environment variable name is shown to the user", async ({ page }) => {
    await seedMockSession(page);
    await mockApi(page, {
      "GET /auth/me": { status: 200, body: MOCK_USER },
      "GET /auth/workspaces": { status: 200, body: [] },
      "GET /workspaces/current": { status: 200, body: MOCK_WORKSPACE },
      "GET /domains": { status: 200, body: [] },
      "GET /links": { status: 200, body: { items: [], total: 0, nextCursor: null } },
      "GET /bio-pages": { status: 200, body: [] },
      "GET /members": { status: 200, body: [] },
    });
    await page.goto("/settings");

    const scan = page.getByText("Scan destinations on create");
    await expect(scan).toBeVisible();
    const text = await body(page).innerText();

    expect(text).not.toContain("GOOGLE_SAFE_BROWSING_API_KEY");
    // Any SHOUTY_SNAKE_CASE token is an env var leaking into the UI.
    expect(text).not.toMatch(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/);
    await expect(page.getByText("Safe Browsing key", { exact: false })).toBeVisible();
  });
});
