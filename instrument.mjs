// Sentry Agent Tracing, loaded with --import before anything else (npm run chaos:trace).
// Observe only: without SENTRY_DSN this file does nothing.
import "dotenv/config";
import * as Sentry from "@sentry/node";

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || undefined,
    tracesSampleRate: 1,
    // No sentry-trace/baggage headers on calls to the processor, Zetaris or Nightshift.
    tracePropagationTargets: [],
    // Local variables in stack frames could hold the Zetaris password or tokens.
    includeLocalVariables: false,
    dataCollection: { stackFrameVariables: false, httpHeaders: false, httpBodies: [], cookies: false, userInfo: false },
    // This integration stops Node from exiting on an unhandled rejection. Without it the process
    // still crashes as it does untraced, and the error is reported as an uncaught exception.
    integrations: (defaults) => defaults.filter((i) => i.name !== "OnUnhandledRejection"),
  });

  // beforeExit fires once nothing is pending, so model calls that outlived their ticket have
  // finished by now. Once only: the flush itself is async work and would fire it again.
  process.once("beforeExit", () => void Sentry.flush(10_000));
}
