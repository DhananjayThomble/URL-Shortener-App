import "reflect-metadata";
/* Import order matters here, unusually: extendZodWithOpenApi() (inside
   ./openapi/registry.js, pulled in by document.js below) has to patch zod's
   prototypes before ANY zod schema anywhere in the app is constructed — the
   patch does not apply retroactively to schemas already built with the
   unpatched .object()/.extend()/.optional() etc, only to ones built after.
   AppModule transitively constructs every schema in packages/contract the
   moment it loads, so this import has to come first. This project compiles
   to CommonJS, where imports run in source order rather than being hoisted,
   which is what makes that ordering meaningful at all. */
import { buildOpenApiDocument } from "./openapi/document.js";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { SwaggerModule, type OpenAPIObject } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";
import cors from "@fastify/cors";
import {
  resolveBotProtectionSecret,
  resolveRazorpaySecrets,
  resolveSafeBrowsingApiKey,
  resolveSecrets,
} from "@snapurl/database";
import { AppModule } from "./app.module.js";
import { ENV, type Env } from "./config/env.js";
import { resolveCorsOrigins } from "./config/cors-origins.js";
import { initApiTelemetry } from "./common/telemetry.js";

/* Resolve the database and JWT secrets from Secrets Manager (see
   packages/database/src/secrets.ts) and assign them onto process.env BEFORE the
   ConfigModule's useFactory runs loadEnv(). When no *_SECRET_ARN env var is set
   this makes no SDK call and touches nothing, so the plain-env path (local dev,
   compose, single-node, Kubernetes) is byte-identical. Nothing in the API reads
   these vars at import time, so running this first is safe. */
async function hydrateSecretsIntoEnv(): Promise<{
  safeBrowsingError?: Error;
  razorpayError?: Error;
  botProtectionError?: Error;
}> {
  const [{ databaseUrl, jwtAccessSecret, jwtRefreshSecret }, safeBrowsing, razorpay, botProtection] =
    await Promise.all([
      resolveSecrets(),
      /* Optional, so non-fatal: a failure leaves Safe Browsing off and is
         reported below once the logger exists, instead of failing the boot. */
      resolveSafeBrowsingApiKey(),
      /* #986 — same escape hatch: with no RAZORPAY_SECRET_ARN this makes no SDK
         call and returns the plain env vars. A failure leaves billing's secrets
         unset (provider disabled, routes 404), reported once the logger exists. */
      resolveRazorpaySecrets(),
      /* #993 — optional for the same reason: with the provider switch off (the
         default) there is no secret to resolve, and a failure leaves the secret
         unset. A sign-up whose provider is on then fails the challenge closed. */
      resolveBotProtectionSecret(),
    ]);
  if (databaseUrl !== undefined) process.env.DATABASE_URL = databaseUrl;
  if (jwtAccessSecret !== undefined) process.env.JWT_ACCESS_SECRET = jwtAccessSecret;
  if (jwtRefreshSecret !== undefined) process.env.JWT_REFRESH_SECRET = jwtRefreshSecret;
  if (safeBrowsing.apiKey !== undefined) process.env.GOOGLE_SAFE_BROWSING_API_KEY = safeBrowsing.apiKey;
  if (razorpay.keySecret !== undefined) process.env.RAZORPAY_KEY_SECRET = razorpay.keySecret;
  if (razorpay.webhookSecret !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = razorpay.webhookSecret;
  if (botProtection.secret !== undefined) process.env.BOT_PROTECTION_SECRET = botProtection.secret;
  return {
    safeBrowsingError: safeBrowsing.error,
    razorpayError: razorpay.error,
    botProtectionError: botProtection.error,
  };
}

async function bootstrap() {
  const { safeBrowsingError, razorpayError, botProtectionError } = await hydrateSecretsIntoEnv();

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    /* Do NOT trust any proxy for Fastify's req.ip: `trustProxy: true` would
       surface the client-typed leftmost X-Forwarded-For entry, and Fastify 5's
       numeric hop-count is disabled as unsafe. The authoritative client IP for
       rate limiting is derived instead by ProxyAwareThrottlerGuard from the
       rightmost trustworthy X-Forwarded-For entry (see #279). Nothing else in
       the API reads req.ip. */
    new FastifyAdapter({ trustProxy: false }),
    { bufferLogs: true },
  );

  app.useLogger(app.get(Logger));
  const env = app.get<Env>(ENV);

  /* #995 — initialise error tracking. OFF unless a DSN is configured: with no
     SENTRY_DSN (and no SENTRY_DSN_SECRET_ARN to resolve one) this makes no SDK
     call and leaves the disabled no-op handle in place, so the self-host / OSS
     path is unchanged. Any secret-resolution error is logged once the logger
     exists, below, and never blocks the boot. */
  const { error: sentryError, enabled: sentryEnabled } = await initApiTelemetry(env);

  /* Fastify's built-in JSON parser rejects an empty body with a 400 whenever
     the request carries Content-Type: application/json, which breaks every
     bodyless DELETE (and bodyless POSTs such as /auth/2fa/setup) sent from
     web clients that set the header unconditionally. This parser replaces the
     default: an empty string is normalised to undefined so that routes with no
     @Body() decorator receive nothing and succeed, while routes that declare a
     body schema still reject an empty body via their zod validation layer —
     exactly the invariant required by issue #442. */
  /* No bodyLimit here on purpose: omitting it inherits the server default, which
     is what the adapter used before this parser existed. Naming a limit would
     silently change how large a payload the API accepts, which is a different
     change from the one this fix is making. */
  /* parseAs: "string" is load-bearing, not cosmetic. Without it Fastify hands the
     parser a Buffer, so the empty-body check below never matches (an empty Buffer
     is not ""), JSON.parse runs on it and throws "Unexpected end of JSON input" —
     the 400 comes back under a different message and the bug is still there.
     The cast exists only because the adapter's callback type is fixed to Buffer;
     parseAs is what makes the value actually a string at runtime. */
  /* The body arrives as a Buffer: Nest's adapter fixes parseAs to "buffer", which
     is why NestFastifyBodyParserOptions has no parseAs to override and why the
     callback is typed FastifyBodyParser<Buffer>. Comparing that Buffer to "" never
     matches, so an earlier version of this parser fell through to JSON.parse on an
     empty Buffer — which coerces to "" and throws "Unexpected end of JSON input".
     The 400 came back under a new message and looked fixed while it was not.
     Check the Buffer's length instead.

     Registration must go through app.useBodyParser, not the raw Fastify instance:
     Nest registers its own application/json parser during init, and adding one
     directly makes that throw FST_ERR_CTP_ALREADY_PRESENT at boot. */
  app.useBodyParser("application/json", {}, (req, body, done) => {
    const buf = body as unknown as Buffer | string | undefined;
    /* #986 — stash the RAW request bytes on the request before parsing. The
       Razorpay webhook's X-Razorpay-Signature is an HMAC over the exact body
       received, so the verifier needs the unmodified string: a re-serialised
       JSON.stringify(req.body) would reorder keys / change whitespace and never
       match. This runs for EVERY application/json request, which is a few bytes
       kept on the request object and read only by the billing webhook route —
       every other route ignores req.rawBody, so behaviour there is unchanged.
       Empty bodies (the #442 path) record undefined, as before. */
    const raw = buf === undefined ? undefined : typeof buf === "string" ? buf : buf.toString("utf8");
    (req as { rawBody?: string }).rawBody = raw;
    const empty = raw === undefined || raw === "";
    if (empty) return done(null, undefined);
    try {
      done(null, JSON.parse(raw));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.setGlobalPrefix(env.API_PREFIX);

  /* The dashboard is a separate origin, and the frontend sends its token in an
     Authorization header rather than a cookie — so credentials are not needed
     and the allowlist can stay narrow. */
  await app.register(cors, {
    origin: resolveCorsOrigins({
      nodeEnv: env.NODE_ENV,
      webOrigin: env.WEB_ORIGIN,
      extensionOrigins: env.EXTENSION_ORIGINS,
    }),
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: false,
    maxAge: 86_400,
  });

  app.enableShutdownHooks();

  /* Generated from packages/contract (#339), not from decorators — see
     openapi/registry.ts for why. Mounted next to the prefix it documents
     (env.API_PREFIX/docs) rather than a fixed path, so it still lines up if
     that prefix is ever changed. */
  // zod-to-openapi's OpenAPIObject (openapi3-ts) and @nestjs/swagger's own
  // OpenAPIObject type are two independent declarations of the same OpenAPI
  // 3.0 JSON shape — structurally compatible at runtime, nominally distinct
  // to the type checker. Nest caches the factory result after the first docs
  // request, so application traffic never pays for generating the document.
  SwaggerModule.setup(
    `${env.API_PREFIX}/docs`,
    app,
    () => buildOpenApiDocument(env.API_PREFIX) as unknown as OpenAPIObject,
  );

  await app.listen({ port: env.PORT, host: "0.0.0.0" });

  const logger = app.get(Logger);
  logger.log(`SnapURL API listening on http://localhost:${env.PORT}/${env.API_PREFIX}`);
  logger.log(`API docs at http://localhost:${env.PORT}/${env.API_PREFIX}/docs`);
  if (safeBrowsingError) {
    // The message names the secret and the SDK error, never the key itself.
    logger.warn(`Could not read the Safe Browsing API key secret: ${safeBrowsingError.message}`);
  }
  if (razorpayError) {
    // Names the secret and the SDK error, never the secret value itself.
    logger.warn(`Could not read the Razorpay secret: ${razorpayError.message}`);
  }
  if (env.BILLING_PROVIDER !== "none" && !(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET)) {
    logger.warn(
      `BILLING_PROVIDER=${env.BILLING_PROVIDER} but its keys are not all set — billing stays disabled and its routes 404 until RAZORPAY_KEY_ID, the key secret and the webhook secret are present.`,
    );
  }
  if (botProtectionError) {
    // #993 — names the secret and the SDK error, never the secret value.
    logger.warn(`Could not read the bot-protection secret: ${botProtectionError.message}`);
  }
  if (!env.GOOGLE_SAFE_BROWSING_API_KEY) {
    logger.warn(
      "Safe Browsing is off (no GOOGLE_SAFE_BROWSING_API_KEY). Links will be marked clean without being scanned.",
    );
  }
  if (sentryError) {
    // Names the secret and the SDK error, never the DSN value itself.
    logger.warn(`Could not read the Sentry DSN secret: ${sentryError.message}`);
  }
  if (!sentryEnabled) {
    logger.log("Error tracking is off (no SENTRY_DSN). Set a DSN to turn it on.");
  }
}

bootstrap().catch((err) => {
  // Config errors happen before the logger exists, so this is console on purpose.
  console.error("Failed to start the API:", err);
  process.exit(1);
});
