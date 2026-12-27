# My refund agent had already decided. The model was still thinking.

Dumen is an agent that handles refunds and seller payouts. Its main rule is to never pay twice, so before any money moves, it checks the payment records through Zetaris.

I added Sentry Agent Tracing to see what it was really doing, then ran 22 sample tickets and 10 payouts with Nemotron.

One ticket stood out.

![Sentry trace of T-020: the agent finishes at 0.47 seconds while the model call runs for 13.2 seconds](screenshots/lead-T-020-labelled.png)

T-020 asked for a refund that had already been paid. Dumen spotted that and rejected it in 0.47 seconds. But the model call kept running for another **12.7 seconds**, writing an answer nobody would read.

**How to read the trace:** each row is one step, and the bar shows how long it took. The top bar is the agent, finished at 0.47 seconds. Near the bottom, `getOrderRefundTruth` is the payment check that settled the ticket. The long `gen_ai.chat` bar is the model call. A step inside the agent should rarely outlast the agent itself, so that's the bar to question.

## How I set up the tracing

- **One trace per ticket.** Each payout batch gets one too.
- **The agent run is one span.** Inside it is a span for every payment check, refund and payout request.
- **Model calls and tokens are recorded automatically** by Sentry's OpenAI integration.
- **Each ticket has a conversation ID**, so its decision and any later escalation summary stay together.

I only added tracing at this point. The agent's behaviour stayed the same, so the first run showed me what Dumen was already doing.

## Why it happened

Dumen asked the model and checked the payment records at the same time. That saves a little time on normal tickets. But when the records settle the ticket on their own, the model's answer gets thrown away.

It happened on 5 of the 22 tickets. Those calls used 8,259 tokens, **23% of the whole run**.

## The fix

My first fix was to cancel the call once it wasn't needed. Dumen stopped waiting, but my gateway's logs showed the requests still finishing at the provider.

So I changed the order. Dumen now calls the model only when the order is clear and the amount is within what's owed.

![Sentry traces of T-020 before and after the fix: the model call is gone](screenshots/T-020-before-after-labelled.png)

| | Before | After |
|---|---|---|
| Model calls | 28 | 23 |
| Calls outliving their ticket | 5 | 0 |
| Tokens on discarded calls | 8,259 | 0 |
| Double refunds | 0 | 0 |

All 32 ticket and payout outcomes stayed the same.

## The tradeoff

This didn't make Dumen faster. Normal tickets now wait for the payment check before the model starts, typically 0.4 seconds and up to 2. I'm happy with that: the records should come first when money is involved.

This was one run of each version on sample data, so I'm not claiming anything about overall speed or cost.

## The trace I like most

![Sentry trace of T-005: the refund request times out, then a payment check runs](screenshots/4-before-T-005-refund-timeout.jpg)

On T-005, the refund request timed out. A simple retry could have paid the customer twice. Dumen checked the records instead, saw the money had gone through, and stopped. In the trace, you can see the timeout and then the check that prevented a double refund.

My logs said every ticket was handled correctly, and they were right. It took a trace to show me the work that didn't need to happen.

**Code and full results:** https://github.com/OutstandingVick/dumen/tree/sentry-tracing/docs/sentry

**Demo:** [ADD VIDEO LINK]

*Dumen runs on Nemotron 3.5 Lightning, hosted by NVIDIA and called through Meterless Nightshift. The payment processor is simulated, with lost responses added on purpose.*
