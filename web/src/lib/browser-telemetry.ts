import { sentryInitOptions } from "./telemetry";

// Next substitutes the configured DSN (including the empty default) during
// compilation. Keep the SDK require inside that branch so disabled builds can
// drop it, and enabled builds still initialise before React hydration.
const sentry = process.env.NEXT_PUBLIC_SENTRY_DSN
  ? require("@sentry/nextjs") as typeof import("@sentry/nextjs")
  : undefined;

export function initBrowserTelemetry() {
  sentry?.init(sentryInitOptions());
}

export function captureBrowserException(error: unknown): string | undefined {
  if (sentry?.isInitialized()) return sentry.captureException(error);
}

export const onRouterTransitionStart: typeof import("@sentry/nextjs").captureRouterTransitionStart =
  (...args) => sentry?.captureRouterTransitionStart(...args);
