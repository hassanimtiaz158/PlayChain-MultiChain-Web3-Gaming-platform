# Phase 13 — User Acceptance Testing

## Status

**Local staging rehearsal: PASS. Live testnet UAT: PENDING external infrastructure.**

The full application stack, bridge contract sequence, and E2E journeys were validated against a migrated PostgreSQL database, local staged backend/frontend builds, and a local Hardhat chain. Live external UAT requires funded testnet wallets, deployed testnet contracts, staging hosting, and the Unity WebGL build.

## UAT checklist for internal testers

| Area | Step | Expected result | Local rehearsal |
| --- | --- | --- | --- |
| Wallet | Connect injected wallet on Sepolia 11155111 / BSC Testnet 97 | "Signed in" appears after nonce signature | PASS (injected EIP-1193 wallet) |
| Network | Switch networks via NetworkSelector | Active chain and `Network: ...` update | PASS |
| Gameplay | Create/start session, send events, submit score, end session | Session status transitions; score validated | PASS (API journey) |
| Purchases | Buy Basic Energy / package | Purchase recorded; energy credited | PASS (API + browser UI) |
| Upgrades | Buy Health Core; buy gated Armor Plating | Level increments; gated upgrade requires 10 WHITE | PASS |
| Boosts | Activate HP boost | Boost stats reflect value and duration | PASS |
| Rewards | Process eligible score, claim on-chain | Reward approved, `claimed`, tx recorded | PASS |
| History | Inspect token transactions and transaction history | Payments, purchases and reward rows visible | PASS |
| Bridge | Lock -> mint -> burn -> release; duplicate and failure cases | Supply conserved; duplicates blocked; paused adapter blocks release | PASS (local rehearsal) |
| Unity | `/game` and `/game-guest` load WebGL build | Game canvas renders and emits events | BLOCKED — Unity build artifacts absent |

## Local rehearsal evidence

- `frontend/e2e/api-journey.mjs`: 16/16 PASS (`reports/phase-12-7-api-journey.md`).
- `frontend/e2e/player-journey.spec.mjs`: 6/6 PASS (`reports/phase-12-7-browser-journey.md`).
- `contracts/scripts/bridge-testnet-rehearsal.mjs`: 4/4 PASS:
  - lock-and-mint (`locked=10000000000000000000, minted=10000000000000000000`)
  - duplicate message rejected
  - failed message handling (paused adapter blocks release)
  - retry after failure + supply accounting (`source lock=0, wrapped=0`)
- `contracts`: 28 contract tests PASS; `backend`: 191 tests PASS; `frontend`: 63 tests PASS.

## Live UAT prerequisites (external)

1. Staging host with `deploy/staging/docker-compose.yml` and filled `deploy/staging/.env` (never commit `.env`).
2. Deployed testnet contracts via `contracts/scripts/deploy-staging.mjs` on Sepolia and BSC Testnet (and GateLayer testnet when available), verified with `verify-staging.mjs`.
3. Funded testnet deployer and tester wallets with Sepolia ETH and BSC Testnet BNB.
4. Testnet WHITE faucet / minting for testers (original GateLayer test token and destination representations).
5. LayerZero testnet endpoint/peer/DVN wiring if bridge messaging is enabled beyond local rehearsal.
6. Unity WebGL build exported to `frontend/public/build/` and baked into the staging frontend image.
7. Seed staging `AdminUser` for bridge monitoring and economy configuration.

## Sign-off

Local rehearsal sign-off: **APPROVED for staging deployment preparation**.
Live UAT sign-off: **PENDING** until prerequisites 1–7 are supplied and testers complete the checklist above.
