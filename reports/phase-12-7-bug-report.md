# Phase 12.7 Bug Report

Generated during end-to-end testing on a fresh PostgreSQL database with deterministic local JSON-RPC chain stubs (Ethereum 1, BSC 56, GateLayer 10088). All confirmed defects below were fixed with regression tests before the final E2E pass.

## Summary

| ID | Severity | Status | Component | Title |
| --- | --- | --- | --- | --- |
| BUG-12.7-01 | High | FIXED | `backend/src/modules/auth/service.ts` | Same wallet on a second chain created a duplicate user |
| BUG-12.7-02 | High | FIXED | `backend/src/modules/rewards/service.ts` | Millisecond `Date.now()` nonce overflowed 32-bit `RewardRecord.nonce` |
| BUG-12.7-03 | High | FIXED | `backend/src/modules/payments/service.ts` | `bigint` blockNumber in payment response caused HTTP 500 |
| BUG-12.7-04 | High | FIXED | `backend/src/app.ts` | `bigint` values in `/indexing/run` caused HTTP 500 |
| BUG-12.7-05 | Medium | FIXED | `backend/src/modules/bridge-transactions/service.ts` | Retry after `FAILED` did not increment `attempts` |

## BUG-12.7-01 — Cross-chain wallet login created duplicate accounts

- **Severity:** High (account integrity, financial isolation)
- **Reproduction:** Authenticate wallet `0x88f9…` on chain 1, then authenticate the same wallet on chain 56.
- **Actual:** `AuthService.verify` looked up `Wallet.findUnique({ address_chainId })`, missed on chain 56, and created a new `User`. Payments, rewards, and bridge transfers on chain 56 were isolated from the chain-1 user even though the same wallet owned both.
- **Impact:** Chain switching broke the player's account; purchases, energy, upgrades, boosts, and rewards did not carry over; ownership checks compared against the wrong `userId`.
- **Fix:** Look up wallets case-insensitively by address before creating a user. If the same address exists on another chain, attach the new chain's wallet to the existing user.
- **Regression:** `backend/src/modules/auth/service.test.ts` ("links the same wallet on a second chain to the existing user"); `frontend/e2e/api-journey.mjs` asserts BSC and GateLayer auth return the same `userId` as Ethereum.

## BUG-12.7-02 — Reward processing failed with HTTP 500 due to integer overflow

- **Severity:** High (core gameplay reward flow broken)
- **Reproduction:** Complete a game session with an eligible score and call `POST /api/v1/rewards/process`.
- **Actual:** `RewardService.process` stored `Date.now()` (13-digit millisecond timestamp, e.g. `1798477026822`) in `RewardRecord.nonce`, a PostgreSQL `integer` (max `2147483647`), producing Prisma `P2020 Value out of range` and HTTP 500.
- **Fix:** Use seconds (`Math.floor(Date.now() / 1000)`) for the reward nonce in `process` and `buildClaimPayload`.
- **Regression:** `backend/src/modules/rewards/reward-processing.test.ts` asserts `0 < nonce <= 2147483647`; full E2E reward process/claim step passes.

## BUG-12.7-03 — Payment submit returned HTTP 500 on successful on-chain verification

- **Severity:** High (all payment flows broken)
- **Reproduction:** Submit a valid verified payment to `POST /api/v1/payments/submit`.
- **Actual:** `PaymentService.submit` returned `receipt.blockNumber` (viem `bigint`) in its JSON response; Fastify's `JSON.stringify` threw `Do not know how to serialize a BigInt` and returned HTTP 500 after the database transaction had already committed.
- **Fix:** Convert `receipt.blockNumber` to `Number` in the payment response.
- **Regression:** Full E2E payment matrix (energy, package, upgrade, boost, service on Ethereum and BSC) passes and asserts `blockNumber` is numeric.

## BUG-12.7-04 — Admin indexer `/api/v1/indexing/run` returned HTTP 500

- **Severity:** High (transaction indexing/reconciliation broken)
- **Reproduction:** Call `POST /api/v1/indexing/run` with a valid admin session when logs are found.
- **Actual:** The route returns viem log metadata containing `bigint` values (`blockNumber`, etc.), so Fastify serialization failed with HTTP 500.
- **Fix:** Added a global `preSerialization` hook in `backend/src/app.ts` that converts `bigint` values to decimal strings. Error responses remain sanitized (`"Internal server error"`).
- **Regression:** Full E2E history step runs `/indexing/run`, `/history/sync`, and `/history/link` successfully.

## BUG-12.7-05 — Bridge retry after failure did not record an attempt

- **Severity:** Medium (bridge observability/reconciliation)
- **Reproduction:** Create a bridge transfer, fail it via admin `/fail`, then retry via `/retry`.
- **Actual:** `BridgeTransactionService.transition` only incremented `attempts` when transitioning to or from `RETRY_REQUIRED`, so `FAILED -> SOURCE_PENDING` left `attempts` unchanged.
- **Fix:** Also increment attempts when transitioning out of `FAILED`.
- **Regression:** `backend/src/modules/bridge-transactions/state.test.ts` asserts attempt increment from `FAILED`; full E2E bridge failure/retry/reconcile step reports `attempts=3`.

## Non-defect observations (by design / tracked)

- `POST /api/v1/auth/refresh` requires a JSON body (Fastify returns 400 for empty body with `content-type: application/json`). Frontend callers should send `{}` or omit the content-type header.
- `POST /api/v1/bridge` requires the caller's wallet to be registered on the route's source chain. Cross-chain login now links wallets so this works after authenticating on the source chain.
- `/game` and `/game-guest` cannot load Unity gameplay locally because `frontend/public/build/` is absent (tracked as deployment blocker E2E-002/E2E-004).
