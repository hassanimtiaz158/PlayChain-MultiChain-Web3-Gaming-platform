# GateLayer Original-Token Integration

`GateLayerTokenAdapter.sol` is the on-chain boundary for the original GateLayer WHITE token. It never modifies or redeploys that token.

## Responsibilities

| Requirement                      | Implementation                                                                                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accept authorized token deposits | Any user who has approved the adapter can call `depositAndLock`. The original token's blacklist still applies.                                                                         |
| Lock original tokens             | `safeTransferFrom` moves tokens into the adapter; `lockedBalance()` reports the escrow.                                                                                                |
| Initiate cross-chain messaging   | `DepositLocked` event carries user, destination EID, amount, nonce and a deterministic `messageId` for the indexer/bridge. Production must wire this to the LayerZero Endpoint `send`. |
| Track outgoing transfers         | `outgoing[nonce]` stores user, destination EID, amount, timestamp, messageId and status (`LOCKED`/`RELEASED`).                                                                         |
| Release on valid return          | `release(user, nonce, messageId)` requires `RELEASE_ROLE`, checks the stored messageId, marks the message processed, then transfers tokens back.                                       |

## Security

- Replay protection: per-user monotonic nonce; `InvalidNonce` on reuse.
- Reentrancy guard, pause control, custom errors, zero-address checks.
- `RELEASE_ROLE` restricted; non-role release reverts.
- `MessageAlreadyProcessed` and `AlreadyReleased` prevent duplicate releases.

## Deployment

```powershell
npm run deploy:gate-adapter
```

`ORIGINAL_TOKEN_ADDRESS` must be set to the verified GateLayer token address. The script prints the adapter address, which becomes `GATELAYER_ADAPTER_ADDRESS` in the backend.

## Status

Implemented and unit-tested locally. Production LayerZero message wiring, endpoint/peer configuration and a small-value trial are still required before activation.
