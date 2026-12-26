// Sentry spans for agent runs and tool calls. Observe only: every helper returns or throws
// exactly what the wrapped function does, and only calls it when Sentry is off.
import * as Sentry from "@sentry/node";

const SPAN_STATUS_ERROR = 2;

export const tracingEnabled = () => Sentry.isInitialized();

// Tickets run concurrently, so each one gets its own isolation scope, trace and conversation.
export function withTicketScope<T>(runId: string, ticketId: string, fn: () => Promise<T>): Promise<T> {
  if (!tracingEnabled()) return fn();
  return Sentry.withIsolationScope(() =>
    Sentry.startNewTrace(() => {
      Sentry.setConversationId(`${runId}:${ticketId}`);
      return fn();
    }),
  );
}

// One gen_ai.invoke_agent span: a refund ticket or a payout batch, from start to final outcome.
export function traceAgent<T>(
  agent: "dumen" | "baseline",
  task: { runId: string; ticketId: string; kind: "refund" | "payout_batch" },
  outcomeOf: (result: T) => string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!tracingEnabled()) return fn();
  return withTicketScope(task.runId, task.ticketId, () =>
    Sentry.startSpan(
      {
        op: "gen_ai.invoke_agent",
        name: `invoke_agent ${agent}`,
        attributes: {
          "gen_ai.operation.name": "invoke_agent",
          "gen_ai.agent.name": agent,
          "dumen.run_id": task.runId,
          "dumen.ticket_id": task.ticketId,
          "dumen.kind": task.kind,
        },
      },
      async (span) => {
        const result = await fn();
        span.setAttribute("dumen.outcome", outcomeOf(result));
        return result;
      },
    ),
  );
}

// Low-cardinality error.type. runtime/zetaris.ts rethrows plain Errors, so the cause is read
// back from its message; the message itself is not recorded (it can quote a response body).
function errorType(e: any): string {
  const message = String(e?.message ?? "");
  if (e?.name === "TimeoutError" || e?.name === "AbortError" || /no answer within/.test(message)) return "timeout";
  return e?.cause?.code ?? message.match(/\b(E[A-Z]{4,}|UND_ERR_[A-Z_]+)\b/)?.[1] ?? message.match(/returned (\d{3})\b/)?.[1] ?? e?.name ?? "Error";
}

// One gen_ai.execute_tool span. `failureOf` marks a call that returned but failed (HTTP 502).
export function traceTool<T>(agent: "dumen" | "baseline", tool: string, args: unknown, fn: () => Promise<T>, failureOf?: (result: T) => string | null): Promise<T> {
  if (!tracingEnabled()) return fn();
  return Sentry.startSpan(
    {
      op: "gen_ai.execute_tool",
      name: `execute_tool ${tool}`,
      attributes: {
        "gen_ai.operation.name": "execute_tool",
        "gen_ai.tool.name": tool,
        "gen_ai.agent.name": agent,
        "gen_ai.tool.call.arguments": JSON.stringify(args),
      },
    },
    async (span) => {
      const fail = (type: string) => {
        span.setStatus({ code: SPAN_STATUS_ERROR, message: type === "timeout" ? "deadline_exceeded" : "internal_error" });
        span.setAttribute("error.type", type);
      };
      try {
        const result = await fn();
        span.setAttribute("gen_ai.tool.call.result", JSON.stringify(result) ?? "null");
        const failure = failureOf?.(result);
        if (failure) fail(failure);
        return result;
      } catch (e) {
        fail(errorType(e));
        throw e;
      }
    },
  );
}

export const httpFailure = (r: { status: number }) => (r.status >= 400 ? String(r.status) : null);
