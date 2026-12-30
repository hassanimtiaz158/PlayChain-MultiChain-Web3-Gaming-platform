# Phase 12.7 Security Findings

Scope: end-to-end player journey (auth, gameplay, payments, rewards, upgrades, boosts, bridge state machine, admin operations), plus review of residual Phase 12.6 findings in production configuration.

## Tested and verified controls

| Control | Evidence |
| --- | --- |
| Wallet nonce + EIP-191 signature verification, single-use nonce, TTL, wallet/chain binding | E2E auth step: reused nonce rejected 401; mismatched wallet/chain rejected |
| Session-bound JWT (`sessionId`, `sub`, `walletAddress`, `chainId`) validated against persisted `Session` | E2E `/auth/me`, `/auth/refresh`, `/auth/logout` (401 after logout) |
| Cross-user ownership guards (`assertOwnedGameSession`, `resolveOwnedWallet`, `assertOwnedReward`, `assertOwnedBridgeTransaction`) | E2E ownership steps: 403 for foreign session and bridge retry/status |
| Admin role/permission guard (`adminGuard("transactions.monitor")`, `adminGuard("economy.write")`) | E2E: player JWT rejected 401 on `/bridge/:id/fail`; admin JWT granted `super_admin` |
| Payment/reward receipt verification (contract address, event ABI, status) | E2E: wrong emitting contract rejected 400 `PAYMENT_VERIFICATION_FAILED` |
| Payment replay protection (`chainId_txHash`, `userId_chainId_nonce`) | E2E: duplicate tx and duplicate nonce rejected 409 |
| Reward replay protection (unique `gameSessionId`, `ALREADY_CLAIMED`) | E2E: duplicate reward process and claim rejected 409 |
| Game score/event validation (`MAX_SCORE`, rate limit, duplicate `eventKey`, session status) | E2E: duplicate event rejected 409; post-end event rejected 409; score flagged suspicious above rate |
| Upgrade/boost token-holding requirement | E2E: Armor Plating blocked 400 `INSUFFICIENT_TOKEN_BALANCE` until on-chain balance >= 10 WHITE, then succeeded |
| Bridge state machine strict transitions, retry/refund/delay/reconcile | E2E: invalid transitions rejected 409; all 6 routes; failure, retry, refund, reconcile verified |
| Error sanitization (no DB credentials or stack traces in 500 responses) | Verified via `backend/src/security/api-security.test.ts` (191 backend tests passing) |

## Fixed security-relevant defects

- **High — Cross-chain account duplication (BUG-12.7-01):** Same wallet authenticating on multiple chains created separate users, bypassing the intended single identity per wallet and fragmenting ownership/financial state. Fixed by case-insensitive wallet lookup across chains.
- **High — BigInt serialization leaks 500s (BUG-12.7-03, BUG-12.7-04):** Verified financial/admin endpoints returned HTTP 500 after state changes due to `BigInt` in responses. Fixed with numeric `blockNumber` and a global `preSerialization` BigInt-to-string hook. Error responses stay generic.
- **High — Reward nonce integer overflow (BUG-12.7-02):** Prevented reward issuance entirely, causing 500s on core gameplay flow. Fixed.

## Residual findings and deployment blockers

| ID | Severity | Area | Description | Status |
| --- | --- | --- | --- | --- |
| SEC-12.7-01 | High | Production chain configuration | `GAME_PAYMENT_ETHEREUM_ADDRESS`, `GAME_PAYMENT_BSC_ADDRESS`, `WHITE_TOKEN_*`, and bridge adapter/DVN settings are empty by default. All E2E financial checks ran against deterministic local RPC stubs, not deployed contracts. | OPEN — must be configured and verified in Phase 13 before mainnet |
| SEC-12.7-02 | High | Bridge infrastructure | LayerZero endpoint/peer/DVN wiring, multisig ownership handover, and production bridge adapter deployment are not present in this repository. `MockBridgeLockbox.sol` is test-only and must never be deployed as production bridge infrastructure. | OPEN — Phase 13 deployment blocker |
| SEC-12.7-03 | High | Unity WebGL assets | `frontend/public/build/` is absent, so `/game` and `/game-guest` cannot load gameplay. | OPEN — Phase 13 deployment blocker |
| SEC-12.7-04 | Medium | Public read endpoints | Several public GET routes (`/payments`, `/rewards`, `/purchases`, `/upgrades`, `/boosts`, `/bridge`, `/history`, `/users`) expose user-scoped data without authentication. Intentionally open in current API; production should scope to authenticated user/admin roles. | OPEN — documented in `backend/SECURITY_REVIEW.md` |
| SEC-12.7-05 | Medium | Dependency advisories | Critical gate passes in all workspaces; residual high advisories remain in dev/toolchain dependencies (backend 4, contracts 14, frontend 2). Accepted pending justified major upgrades. | ACCEPTED with CI critical gate |
| SEC-12.7-06 | Medium | Production secrets/DB/TLS | Production env validation requires strong `JWT_SECRET`/`SESSION_SECRET`, explicit non-loopback `DATABASE_URL`, and explicit non-localhost `CORS_ORIGIN`. Swagger `/docs` exposure, DB least privilege/TLS/backups and secret injection remain deployment-level checks. | OPEN — Phase 13 operations checklist |

## Dependency audit status

`npm audit --audit-level=critical` passes in `backend`, `contracts`, and `frontend` (enforced in CI).
