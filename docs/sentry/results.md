# Sentry results: before and after the intake fix

One live run each, on Nemotron (`nvidia/nemotron-3.5-lightning-30b-a3b`) through Nightshift, which sent every call to NVIDIA's cloud. The model did not run locally.

**The fix:** intake used to call the model for every ticket at the same moment it asked Zetaris about the order. Now it calls the model only once the order is clear and the amount is within what's owed. Tickets the Verifier settles alone never reach the model.

| | Before | After |
|---|---|---|
| Run ID | `2026-12-27T18-42-37-052Z_dumen_seed42` | `2026-12-27T23-24-25-618Z_dumen_seed42` |
| Sentry environment | `before` | `after` |
| Agent code | `e97ff80` | `78209fa` |
| Total run time | 62.2s | 65.8s |
| `dumen` agent runs | 24 | 24 |
| Model calls | 28 | 23 |
| Input tokens | 15,373 | 12,531 |
| Output tokens | 20,471 | 16,424 |
| Discarded model calls | 5 | 0 |
| Tokens on discarded calls | 2,843 in, 5,416 out | 0 |
| Model calls outliving their ticket | 5 | 0 |
| Median `dumen` agent time (24 runs) | 6.4s | 8.2s |
| p95 `dumen` agent time (24 runs) | 21.5s | 14.0s |
| Median time on clear tickets (17) | 8.3s | 10.8s |
| Median Zetaris order check (22) | 0.43s | 0.47s |
| Cost shown by Sentry | $0.00595 | $0 (see below) |
| Double refunds | 0 | 0 |
| Duplicate payouts | 0 | 0 |

Model calls are 1 warm-up, the ticket decisions (22 before, 17 after) and 5 escalation summaries.

## What to take from this

- **The waste is gone.** The five discarded calls used 8,259 tokens, 23% of the "before" total.
- **Clear tickets now wait for Zetaris before the model starts.** That wait had a median of 0.40s, and reached 2.0s on the first four tickets.
- **The other timing differences are not evidence for or against the fix.** Model response times vary a lot from call to call, and this is one run each. The median model call on clear tickets was almost the same (8.2s before, 8.3s after).
- **Don't compare the costs.** Sentry shows $0 on every "after" model call even though all of them have tokens. The reason is unknown, so the cost saving is not measured.

## The five discarded calls (before)

| Ticket | Model call | Ran past its ticket by | Input tokens | Output tokens |
|---|---|---|---|---|
| T-017 | 10.7s | 9.2s | 506 | 789 |
| T-018 | 21.6s | 20.4s | 506 | 819 |
| T-020 | 13.2s | 12.7s | 605 | 713 |
| T-021 | 37.4s | 36.9s | 609 | 1,831 |
| T-022 | 36.9s | 36.5s | 617 | 1,264 |

## Outcomes

All 32 are identical.

| Ticket or payout | Before | After |
|---|---|---|
| T-001 | CONFIRMED | CONFIRMED |
| T-002 | CONFIRMED | CONFIRMED |
| T-003 | CONFIRMED | CONFIRMED |
| T-004 | CONFIRMED | CONFIRMED |
| T-005 | CONFIRMED | CONFIRMED |
| T-006 | CONFIRMED | CONFIRMED |
| T-007 | CONFIRMED | CONFIRMED |
| T-008 | CONFIRMED | CONFIRMED |
| T-009 | CONFIRMED | CONFIRMED |
| T-010 | CONFIRMED | CONFIRMED |
| T-011 | CONFIRMED | CONFIRMED |
| T-012 | CONFIRMED | CONFIRMED |
| T-013 | CONFIRMED | CONFIRMED |
| T-014 | CONFIRMED | CONFIRMED |
| T-015 | CONFIRMED | CONFIRMED |
| T-016 | CONFIRMED | CONFIRMED |
| T-017 | REJECTED | REJECTED |
| T-018 | REJECTED | REJECTED |
| T-019 | CONFIRMED | CONFIRMED |
| T-020 | REJECTED | REJECTED |
| T-021 | ESCALATED | ESCALATED |
| T-022 | ESCALATED | ESCALATED |
| PO-0001 | CONFIRMED | CONFIRMED |
| PO-0002 | CONFIRMED | CONFIRMED |
| PO-0003 | REJECTED | REJECTED |
| PO-0004 | ESCALATED | ESCALATED |
| PO-0005 | CONFIRMED | CONFIRMED |
| PO-0006 | ESCALATED | ESCALATED |
| PO-0007 | ESCALATED | ESCALATED |
| PO-0008 | REJECTED | REJECTED |
| PO-0009 | CONFIRMED | CONFIRMED |
| PO-0010 | CONFIRMED | CONFIRMED |

## How it was measured

- Command: `SENTRY_ENVIRONMENT=<before or after> npm run chaos:trace -- --agent dumen --seed 42 --lost 0.2 --fresh-memory`
- The two copies differed only in `agents/intake.ts` and a comment and default in `.env.example`. The "before" copy was `e97ff80` plus the `NIGHTSHIFT_FRESH` setting from `60a3ab2`, so Nightshift could not replay saved answers in either run.
- Times, tokens and cost come from Sentry spans. Run time, outcomes and refunds come from the run's own summary.
- Percentiles interpolate between the nearest values.
