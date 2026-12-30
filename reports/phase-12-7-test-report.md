# Phase 12.7 End-to-End Test Report

## Objective

Test the complete player journey from account creation to gameplay, purchases, rewards, and cross-chain transfers, and produce test, bug, security, and release-readiness reports plus a fixed application build.

## Test architecture

- **Fresh isolated PostgreSQL database** (`playchain_e2e_*`), created and migrated with `prisma migrate deploy` (17 migrations), with canonical networks Ethereum 1, BSC 56, GateLayer 10088 and no historical MattleFun data.
- **Deterministic local JSON-RPC stubs** (`frontend/e2e/local-chain.mjs`) serving canned receipts/logs and ERC-20 balances/allowances for chains 1, 56, 10088. This exercises real viem receipt verification and event parsing without mainnet funds. Test-only; never production infrastructure.
- **Real built backend** (`backend/dist/server.js`) and **real built Next.js frontend** (`frontend/.next`) started against that database and RPC stub.
- **Playwright browser journey** with an injected EIP-1193 wallet delegating `personal_sign` to a Node-side viem account, so the real `AuthProvider` nonce/sign/verify flow runs unmodified.
- Entry point: `npm run test:e2e` in `frontend/` (runs API journey then browser journey).

## Coverage matrix

| Journey area | API E2E | Browser E2E |
| --- | --- | --- |
| Wallet auth (nonce, sign, verify, /me, refresh, logout, replay) | PASS | PASS (signed in via injected wallet) |
| User/wallet creation & cross-chain identity linking | PASS | PASS |
| Admin challenge/signature auth & RBAC guards | PASS | PASS |
| Game config, session start/end, progress, events, score | PASS | Shell renders |
| Energy/package/upgrade/boost/service payments (ETH + BSC) | PASS | Purchase UI submits authenticated purchase |
| Price mismatch, duplicate tx/nonce, wrong contract, unsupported chain | PASS | — |
| Token-gated upgrades & boosts, on-chain balance snapshot | PASS | — |
| Reward process, claim payload, on-chain claim, replay block | PASS | Reward section and claim controls render |
| Token transactions, paginated history, indexing, link | PASS | — |
| All 6 bridge routes and quotes | PASS | PASS (routes + quote) |
| Bridge happy path, failure, stage retry, delay, reconcile | PASS | PASS (state machine via API) |
| Bridge refund pending/completed, invalid transitions, ownership | PASS | — |
| Network mismatch guard and switch recovery | — | PASS |
| Unity 3D gameplay | Blocked (assets absent) | Blocked (assets absent) |

## Defects found and fixed during E2E

See `reports/phase-12-7-bug-report.md` for full details:
1. BUG-12.7-01 (High) — cross-chain wallet login created duplicate users.
2. BUG-12.7-02 (High) — `Date.now()` overflowed 32-bit `RewardRecord.nonce`, breaking reward processing.
3. BUG-12.7-03 (High) — `bigint` `blockNumber` in payment response caused HTTP 500 after commit.
4. BUG-12.7-04 (High) — `bigint` in `/indexing/run` response caused HTTP 500.
5. BUG-12.7-05 (Medium) — bridge retry from `FAILED` did not increment `attempts`.

## Final regression results

- Contracts: 28 passing / 9 files; compile/lint/typecheck/format PASS.
- Backend: 191 passing / 27 files; DB integration 12 passing; build/lint/typecheck/format PASS.
- Frontend: 63 passing / 16 files; build/lint/typecheck/format PASS.
- Critical dependency audit gate: PASS in all workspaces.
- Phase 12.7 API journey: 16/16 PASS.
- Phase 12.7 browser journey: see `reports/phase-12-7-browser-journey.md`.

## Limitations

- No live mainnet or testnet funds/transactions were used; on-chain receipt and balance checks ran against deterministic local RPC stubs. Production chain configuration and LayerZero bridge wiring remain deployment blockers.
- Unity WebGL build artifacts are not checked in, so real 3D gameplay execution cannot be validated locally.
