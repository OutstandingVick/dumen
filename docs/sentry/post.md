---
title: My refund agent had already decided. The model was still thinking.
published: false
tags: devchallenge, sentrychallenge, ai, agents
cover_image: https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/lead-T-020-labelled.png
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

One of my agent's tickets was settled in 0.47 seconds. Its model call ran for 13.2. My logs said everything was fine, and only the trace showed the problem.

## What I Built

Dumen is an AI agent for online stores that handles refunds and seller payouts. Its main rule is to never pay twice.

That's harder than it sounds. If a payment request times out, the money may still have moved, and an agent that simply retries can pay the customer again. So Dumen checks the live payment records before it pays, and again whenever it's unsure.

- **Model:** NVIDIA Nemotron 3.5 Lightning 30B, hosted by NVIDIA and called through Meterless Nightshift
- **Harness:** my own TypeScript agents, with Meterless for state and memory
- **Payment records:** Zetaris, which joins the store's records with the payment processor's

I built Dumen in October 2026, before this challenge. The Sentry tracing, the investigation and the fix below are new.

## Demo

[ADD VIDEO LINK]

## Code

{% github OutstandingVick/dumen %}

The tracing, the fix and the [full results](https://github.com/OutstandingVick/dumen/blob/sentry-tracing/docs/sentry/results.md) are on the [`sentry-tracing` branch](https://github.com/OutstandingVick/dumen/tree/sentry-tracing).

## How I Traced My Agent with Sentry

I used the Sentry Node SDK (`@sentry/node`), loaded before the agent starts.

- **One trace per ticket.** Each payout batch gets one too.
- **The agent run** is an `invoke_agent` span.
- **Tool calls** are `execute_tool` spans inside it: every payment check, refund and payout request.
- **Model calls and token usage** are recorded automatically by Sentry's OpenAI integration as `chat` spans.
- **Each ticket has a conversation ID**, so its decision and any later escalation summary stay together.

I added the tracing without changing the agent's behaviour, so the first run showed me what Dumen was already doing.

Here's a normal ticket. The model decides, the payment check confirms nothing has been paid, and then the refund goes out:

![Sentry trace of T-003, a normal refund with a model call, a payment check and a refund request](https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/3-before-T-003-normal-ticket.jpg)

## What the Traces Showed

I ran 22 sample refund tickets and 10 seller payouts, with some payment responses lost on purpose.

### How the agent performs

| Before the fix | |
|---|---|
| Agent runs | 24 (22 tickets and 2 payout batches) |
| Median agent time | 6.4s |
| p95 agent time | 21.5s |
| Model calls | 28 |
| Tokens | 15,373 in, 20,471 out |
| Cost, estimated by Sentry | $0.00595 |
| Double refunds | 0 |

On a normal ticket, almost all of the time is the model. The median payment check took 0.43 seconds.

### What went wrong

Then I opened T-020, a customer asking again for a refund they'd already received.

![Sentry trace of T-020: the agent finishes at 0.47 seconds while the model call runs for 13.2 seconds](https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/lead-T-020-labelled.png)

**How to read it:** each row is one step, and the bar shows how long it took. The top bar is the agent, finished at 0.47 seconds. Near the bottom, `getOrderRefundTruth` is the payment check that settled the ticket. The long `gen_ai.chat` bar is the model call. A step inside the agent should rarely outlast the agent itself, so that's the bar to question.

Dumen had rejected the refund, but the model kept working for another **12.7 seconds** on an answer nobody would read.

The cause was a shortcut. Dumen asked the model and checked the payment records at the same time, which saves a little time on normal tickets. When the records settled the ticket on their own, the model's answer was thrown away. It happened on 5 of the 22 tickets.

### How I fixed it

My first fix was to cancel the call once it wasn't needed. Dumen stopped waiting, but my gateway's logs showed the requests still finishing at the provider. The trace looked better, and the waste was still there.

So I changed the order. Dumen now calls the model only when the order is clear and the amount is within what's owed.

![Sentry traces of T-020 before and after the fix: the model call is gone](https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/T-020-before-after-labelled.png)

| | Before | After |
|---|---|---|
| Model calls | 28 | 23 |
| Model calls outliving their ticket | 5 | 0 |
| Tokens on discarded calls | 8,259 | 0 |
| Median agent time | 6.4s | 8.2s |
| p95 agent time | 21.5s | 14.0s |
| Double refunds | 0 | 0 |

All 32 ticket and payout outcomes stayed the same.

**The tradeoff:** normal tickets now wait for the payment check before the model starts, typically 0.4 seconds and up to 2. I'm happy with that, because the records should come first when money is involved.

This was one run of each version, and model response times vary a lot, so I'm not claiming Dumen got faster. I'm not claiming a cost saving either: Sentry showed $0 for the second run even though every call used tokens.

## Traces and Screenshots

The agents overview before the fix, with time, model calls, tool calls and tokens for each trace:

![Sentry agents overview before the fix, showing 24 agent runs and 53 tool calls](https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/2-before-agents-overview.jpg)

And after:

![Sentry agents overview after the fix, showing 24 agent runs and 53 tool calls](https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/7-after-agents-overview.jpg)

## Bonus

**Wasted tokens.** The five discarded calls used 8,259 tokens, **23% of the whole run**. They no longer happen.

**A failed tool call.** On T-005, the refund request timed out. A simple retry could have paid the customer twice. Dumen checked the records instead, saw the money had gone through, and stopped. The trace shows the timeout, then the check that prevented a double refund:

![Sentry trace of T-005: the refund request times out, then a payment check runs](https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/4-before-T-005-refund-timeout.jpg)

**Conversations.** T-021 was escalated to a person because the payment records disagreed. Its conversation puts the customer's message and the evidence behind the escalation in one place:

![Sentry conversation for T-021, showing the customer's message and the conflicting evidence](https://raw.githubusercontent.com/OutstandingVick/dumen/f70aba74404f8dc98f69e55b304582d1678cc7d2/docs/sentry/screenshots/5-before-T-021-conversation.jpg)

---

*The tickets are sample data and the payment processor is simulated. I used AI to help with the code and to draft this post, and the numbers come from the Sentry traces and run logs.*
