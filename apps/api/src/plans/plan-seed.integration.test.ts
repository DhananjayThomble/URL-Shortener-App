import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase, eq, plans, planVersions, sql } from "@snapurl/database";
import { SEED_PLANS } from "./plan-seed.js";
import { PlansService } from "./plans.service.js";

const databaseUrl = process.env.DATABASE_URL;
const describeDb = databaseUrl ? describe : describe.skip;

describeDb("plan catalog initialization", () => {
  it("#1063 seeds one complete catalog when several instances boot together", async () => {
    const admin = createDatabase({ url: databaseUrl!, max: 1 });
    const schema = `plan_seed_${randomUUID().replaceAll("-", "")}`;
    const schemaName = sql.identifier(schema);
    const isolatedUrl = new URL(databaseUrl!);
    isolatedUrl.searchParams.set("search_path", schema);
    const isolated = createDatabase({ url: isolatedUrl.toString(), max: 4 });

    try {
      // Clone the migrated definitions into an empty schema for this test.
      // Keep the shared catalogue available to concurrent integration suites.
      await admin.db.execute(sql`CREATE SCHEMA ${schemaName}`);
      await admin.db.execute(sql`
        CREATE TABLE ${schemaName}.plans (LIKE public.plans INCLUDING ALL)
      `);
      await admin.db.execute(sql`
        CREATE TABLE ${schemaName}.plan_versions (LIKE public.plan_versions INCLUDING ALL)
      `);

      const instances = Array.from({ length: 4 }, () => new PlansService(isolated.db));
      await Promise.all(instances.map((instance) => instance.seedIfEmpty()));

      const catalog = await isolated.db.select({
        key: plans.key,
        version: planVersions.version,
      }).from(plans).leftJoin(planVersions, eq(plans.currentVersionId, planVersions.id));
      expect(catalog).toEqual(
        expect.arrayContaining(SEED_PLANS.map(({ key }) => ({ key, version: 1 }))),
      );
      expect(catalog).toHaveLength(SEED_PLANS.length);
      expect(await isolated.db.select({ id: planVersions.id }).from(planVersions)).toHaveLength(SEED_PLANS.length);

      await isolated.db.update(plans).set({ displayName: "Edited Free" }).where(eq(plans.key, "free"));
      await instances[0]!.seedIfEmpty();
      const [free] = await isolated.db.select({ name: plans.displayName }).from(plans).where(eq(plans.key, "free"));
      expect(free?.name).toBe("Edited Free");
    } finally {
      await isolated.close();
      await admin.db.execute(sql`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
      await admin.close();
    }
  });
});
