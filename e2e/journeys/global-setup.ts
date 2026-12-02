/**
 * Journeys global setup (#977 / #1022).
 *
 * Runs ONCE before any journey spec in the shard, before the first test triggers
 * a kill-switch read on the API. #1022's kill switches ship customDomains.create
 * (and the billing switches) OFF by default, so a fresh staging DB refuses
 * POST /domains with a 503 and every custom-domain journey reds.
 *
 * #1030 then made the defaults conservative hard limits (25 domains total / 5 a
 * day, 200 emails an hour), so even ON a bare switch 403s on the 6th domain. The
 * seed turns the switches ON with GENEROUS caps so the harness never hits them.
 *
 * The API reads kill switches through a 60s-TTL cache (PlatformSettingsService):
 * a per-spec DB seed can land AFTER a sibling spec's read has already cached the
 * OFF default, so the domain spec still sees OFF until the cache expires. Seeding
 * here — before the shard's first kill-switch read — makes the first (and every
 * later) cache load read the ON row, and nothing in the suite ever flips it back,
 * so it stays on for the whole run. Production ships OFF with tight caps by
 * design; this only loosens the staging platform the journeys drive, and the
 * global teardown drops the row so it never leaks to another run.
 */
import { API_URL, QA_DATABASE_URL, enableCustomDomains, prepareAuthReservations } from "./helpers";

export default async function globalSetup(): Promise<() => void> {
  // Several journeys use Docker exec as well as HTTP and direct Postgres
  // connections. Custom targets must opt in to both matching containers.
  const api = new URL(API_URL);
  const database = new URL(QA_DATABASE_URL);
  const usesDefaultApi = api.hostname === "localhost" && api.port === "3001";
  const usesDefaultDatabase = database.hostname === "localhost" && database.port === "5435";
  if ((!usesDefaultApi || !usesDefaultDatabase) &&
      (!process.env.QA_API_URL || !process.env.QA_DATABASE_URL ||
       !process.env.QA_API_CONTAINER || !process.env.DB_CONTAINER)) {
    throw new Error(
      "For a custom journey stack, set QA_API_URL, QA_DATABASE_URL, QA_API_CONTAINER, and DB_CONTAINER to the same local stack.",
    );
  }

  await enableCustomDomains();
  return prepareAuthReservations();
}
