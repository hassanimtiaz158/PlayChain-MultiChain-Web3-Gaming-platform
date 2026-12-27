# Bridge Failure Handling & Security

## 7.7 Failure handling

| Requirement                       | Implementation                                                                                                                                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicate message protection      | Contracts mark `processedMessages[messageId]` and per-user nonces; backend `contract_events` has unique `(chainId, txHash, logIndex)`. Duplicate `credit`/`release` reverts. |
| Message retry handling            | `POST /api/v1/bridge/:id/retry` with stage `source`/`message`/`destination` moves a `FAILED` transfer back to the matching pending state and increments `attempts`.          |
| Failed transaction monitoring     | `POST /:id/fail` records `lastError` and moves the transfer to `FAILED`.                                                                                                     |
| Refund / recovery                 | `POST /:id/refund` -> `REFUND_PENDING`; `POST /:id/refund/complete` -> `REFUNDED`. On-chain recovery uses `GateLayerTokenAdapter.release` with `RELEASE_ROLE`.               |
| Delayed transfer tracking         | `POST /:id/delay` sets `delayedSince` on a pending transfer.                                                                                                                 |
| Source/destination reconciliation | `POST /:id/reconcile` records `sourceTx`/`destTx` and sets the verified on-chain status.                                                                                     |

All transitions are validated by the state machine in `backend/src/modules/bridge-transactions/state.ts`. Bridge failure/retry/refund administrative mutations are protected by the backend administrator authentication guard and permission checks.

## 7.8 Bridge security

| Check                        | Evidence                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider configuration       | LayerZero OFT Adapter selected; EIDs/libraries recorded in `BRIDGE_CONFIGURATION.md`; config tests pass.                                                       |
| Endpoint configuration       | EIDs 30101/30102/30389 and EndpointV2 addresses asserted in `bridge-config.test.ts`; uniqueness/format checks cover all chains.                                |
| Unauthorized transfers       | Contract tests verify non-role `mint`, `release`, `credit` and config calls revert.                                                                            |
| Duplicate messages           | Tests verify reused `messageId` on `credit`/`release`, per-user nonce replay and duplicate bridge status transitions are rejected.                             |
| Failed destination execution | Tests verify paused destination adapter rejects `credit`, and retry/recovery succeeds after unpause; state machine records `FAILED`.                           |
| Emergency pause              | Tests verify `pause()` blocks deposits, credits, releases, game payments and token transfers.                                                                  |
| Administrative recovery      | Tests verify `RELEASE_ROLE` release after a valid lock, recipient and message metadata validation, and refund transitions to `REFUNDED`.                       |
| Token supply integrity       | Cross-chain route tests assert source lock = destination mint, destination burn = source release, and combined supply conservation over seeded invariant runs. |

## Remaining before production

- Deploy adapters and wire LayerZero endpoints/peers/DVNs to multisig-controlled owners.
- Run a small-value live trial and monitor initial transfers.
- Complete the independent security review in `SECURITY_REVIEW.md`.
- Use separate least-privilege production database credentials and KMS/secret-manager held keys; never deploy `MockBridgeLockbox.sol`.

Backend bridge admin mutation routes now require authenticated administrator sessions (`adminGuard`) with role permissions; see `backend/SECURITY_REVIEW.md`.
