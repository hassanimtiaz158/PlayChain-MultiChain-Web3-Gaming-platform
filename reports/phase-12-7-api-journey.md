# phase-12-7-api-journey.md

Generated: 2026-12-31T13:26:39.703Z

**Result:** 16/16 passed, 0 failed

| Step | Status | Duration | Detail |
| --- | --- | ---: | --- |
| Auth: nonce, signature, verify, /me creates user + wallet | PASS | 904ms | userId=a55d6619-9ff5-461a-95bc-bec6f0a9f115 |
| Auth: refresh, logout invalidates session; second player isolated | PASS | 62ms | two distinct users, nonce replay blocked |
| Admin: challenge/signature auth grants super_admin session | PASS | 126ms | super_admin |
| Gameplay: session create/start/progress/event/score/end | PASS | 428ms | session=0cad914e-b69f-43f7-aadb-09e8eb9e2b28, score=120 |
| Ownership: another user cannot mutate player 1 session | PASS | 92ms | 403 FORBIDDEN |
| Payments: energy, package, upgrade, boost, service on Ethereum & BSC | PASS | 553ms | energy:basic, package:popular, upgrade:1, boost:HP, service:game-pass, bsc:energy:basic |
| Payments: duplicate tx, duplicate nonce, price mismatch, wrong contract rejected | PASS | 69ms | DUPLICATE_PAYMENT, DUPLICATE_NONCE, PRICE_MISMATCH, PAYMENT_VERIFICATION_FAILED, unregistered chain 10088 blocked |
| Progression: upgrade buy and boost activate with receipt verification | PASS | 198ms | upgrade level=2, gated upgrade level=1, boost HP=2 |
| Rewards: process eligible reward, claim payload, on-chain claim, replay blocked | PASS | 140ms | reward=a1815bd4-c991-4d6a-a59e-7f1d696c93dc, rule=Bronze(1 WHITE) |
| History: token transactions and paginated transaction history | PASS | 640ms | 9 token txs, 0 history rows, linked hash |
| Bridge: all 6 routes and quotes resolve correct chain isolation | PASS | 19ms | 6/6 routes and quotes |
| Bridge: happy path CREATED -> SOURCE_PENDING -> ... -> COMPLETED | PASS | 124ms | bridge=b798a2d6-8c0f-4a0e-a968-df19596911e3 COMPLETED |
| Bridge: failure -> retry stages -> delayed -> reconcile | PASS | 163ms | bridge=c7644139-1a1d-477e-9ae0-27b368757a7f, attempts=3, COMPLETED |
| Bridge: failure -> refund pending -> refunded; invalid transitions blocked | PASS | 145ms | bridge=b3c89d27-46b7-430e-a49d-3fcf33be8769 REFUNDED |
| Bridge: cross-user ownership enforcement | PASS | 61ms | 403 FORBIDDEN on retry and status transition |
| Session logout invalidates token | PASS | 47ms | 401 after logout |

## Findings

| ID | Severity | Area | Title | Status |
| --- | --- | --- | --- | --- |
| E2E-001 | high | Release readiness / infrastructure | Production chain contracts and LayerZero bridge wiring are unconfigured | OPEN — tracked deployment blocker (Phase 13) |
| E2E-002 | high | Release readiness / frontend assets | Unity WebGL build artifacts are absent | OPEN — tracked deployment blocker (Phase 13) |
| E2E-003 | medium | API security | Multiple public read endpoints expose user/transaction data without authentication | OPEN — documented residual risk in backend/SECURITY_REVIEW.md |
