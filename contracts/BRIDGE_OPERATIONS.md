# Bridge Failure Handling & Security

## 7.7 Failure handling

| Requirement                       | Implementation                                                                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicate message protection      | Contracts mark `processedMessages[messageId]`; backend `contract_events` has unique `(chainId, txHash, logIndex)`. Duplicate `credit`/`release` reverts.            |
| Message retry handling            | `POST /api/v1/bridge/:id/retry` with stage `source`/`message`/`destination` moves a `FAILED` transfer back to the matching pending state and increments `attempts`. |
| Failed transaction monitoring     | `POST /:id/fail` records `lastError` and moves the transfer to `FAILED`.                                                                                            |
| Refund / recovery                 | `POST /:id/refund` → `REFUND_PENDING`; `POST /:id/refund/complete` → `REFUNDED`. On-chain recovery uses `GateLayerTokenAdapter.release` with `RELEASE_ROLE`.        |
| Delayed transfer tracking         | `POST /:id/delay` sets `delayedSince` on a pending transfer.                                                                                                        |
| Source/destination reconciliation | `POST /:id/reconcile` records `sourceTx`/`destTx` and sets the verified on-chain status.                                                                            |

All transitions are validated by the state machine in `backend/src/modules/bridge-transactions/state.ts`.

## 7.8 Bridge security

| Check                        | Evidence                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Provider configuration       | LayerZero OFT Adapter selected; EIDs/libraries recorded in `BRIDGE_CONFIGURATION.md`; config tests pass.    |
| Endpoint configuration       | EIDs 30101/30102/30389 and EndpointV2 addresses asserted in `bridge-config.test.ts`.                        |
| Unauthorized transfers       | Contract tests verify non-role `mint`, `release`, `credit` and config calls revert.                         |
| Duplicate messages           | Tests verify reused `messageId` on `credit`/`release` and duplicate bridge status transitions are rejected. |
| Failed destination execution | Tests verify paused destination adapter rejects `credit`, and state machine records `FAILED`.               |
| Emergency pause              | Tests verify `pause()` blocks deposits, credits, releases and game payments.                                |
| Administrative recovery      | Tests verify `RELEASE_ROLE` release after a valid lock, and refund transitions to `REFUNDED`.               |
| Token supply integrity       | Cross-chain route tests assert source lock = destination mint, and destination burn = source release.       |

## Remaining before production

- Deploy adapters and wire LayerZero endpoints/peers/DVNs.
- Run a small-value live trial and monitor initial transfers.
- Complete the independent security review in `SECURITY_REVIEW.md`.
- Restrict bridge admin endpoints to authenticated admin accounts.
