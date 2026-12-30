# phase-12-7-api-journey.md

Generated: 2026-12-30T15:21:26.410Z

**Result:** 16/16 passed, 0 failed

| Step | Status | Duration | Detail |
| --- | --- | ---: | --- |
| Auth: nonce, signature, verify, /me creates user + wallet | PASS | 844ms | userId=9e45e11b-d914-4d6d-83d3-ada120071c3b |
| Auth: refresh, logout invalidates session; second player isolated | PASS | 79ms | two distinct users, nonce replay blocked |
| Admin: challenge/signature auth grants super_admin session | PASS | 146ms | super_admin |
| Gameplay: session create/start/progress/event/score/end | PASS | 431ms | session=5ac8fefd-4edf-479e-9994-9b69b575a81c, score=120 |
| Ownership: another user cannot mutate player 1 session | PASS | 87ms | 403 FORBIDDEN |
| Payments: energy, package, upgrade, boost, service on Ethereum & BSC | PASS | 729ms | energy:basic, package:popular, upgrade:1, boost:HP, service:game-pass, bsc:energy:basic |
| Payments: duplicate tx, duplicate nonce, price mismatch, wrong contract rejected | PASS | 76ms | DUPLICATE_PAYMENT, DUPLICATE_NONCE, PRICE_MISMATCH, PAYMENT_VERIFICATION_FAILED, unregistered chain 10088 blocked |
| Progression: upgrade buy and boost activate with receipt verification | PASS | 207ms | upgrade level=2, gated upgrade level=1, boost HP=2 |
| Rewards: process eligible reward, claim payload, on-chain claim, replay blocked | PASS | 187ms | reward=6443d19c-e0fe-4663-984a-d5991aebc000, rule=Bronze(1 WHITE) |
| History: token transactions and paginated transaction history | PASS | 614ms | 9 token txs, 0 history rows, linked hash |
| Bridge: all 6 routes and quotes resolve correct chain isolation | PASS | 17ms | 6/6 routes and quotes |
| Bridge: happy path CREATED -> SOURCE_PENDING -> ... -> COMPLETED | PASS | 124ms | bridge=5ea51d24-db7a-4287-be8e-0dd16830d537 COMPLETED |
| Bridge: failure -> retry stages -> delayed -> reconcile | PASS | 162ms | bridge=df5f41d3-c927-4d2d-8875-57d338a28cc3, attempts=3, COMPLETED |
| Bridge: failure -> refund pending -> refunded; invalid transitions blocked | PASS | 153ms | bridge=99a29eaf-076f-4ff4-8b7e-768bbec0443e REFUNDED |
| Bridge: cross-user ownership enforcement | PASS | 58ms | 403 FORBIDDEN on retry and status transition |
| Session logout invalidates token | PASS | 62ms | 401 after logout |

## Findings

| ID | Severity | Area | Title | Status |
| --- | --- | --- | --- | --- |
| E2E-001 | high | Release readiness / infrastructure | Production chain contracts and LayerZero bridge wiring are unconfigured | OPEN — tracked deployment blocker (Phase 13) |
| E2E-002 | high | Release readiness / frontend assets | Unity WebGL build artifacts are absent | OPEN — tracked deployment blocker (Phase 13) |
| E2E-003 | medium | API security | Multiple public read endpoints expose user/transaction data without authentication | OPEN — documented residual risk in backend/SECURITY_REVIEW.md |
