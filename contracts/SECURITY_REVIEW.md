# Smart Contract Security Review Checklist

Status legend: implemented/tested; pending owner/infrastructure action.

## Access control

- Implemented: `PlayChainToken` separates `DEFAULT_ADMIN_ROLE` and `BRIDGE_ROLE`; mint/burnFrom are restricted to `BRIDGE_ROLE`; constructor rejects a zero admin.
- Implemented: `GameEconomy` separates `DEFAULT_ADMIN_ROLE`, `CONFIG_ROLE` and `GAME_ROLE`; admin configuration can set prices, rewards and boost durations.
- Implemented: `GateLayerTokenAdapter` separates `DEFAULT_ADMIN_ROLE`, `RELEASE_ROLE` and `MESSAGE_ROLE`; `DestinationTokenAdapter` separates `DEFAULT_ADMIN_ROLE` and `MESSAGE_ROLE`.
- Tested: role assignments and non-role calls revert; pause/unpause is admin-only.
- Pending: production admin and bridge roles should be multisig or adapter contracts, not EOAs.

## Token operations

- Implemented/tested: ERC-20 transfer, approve and transferFrom.
- Implemented/tested: mint and burnFrom, including rejection of non-role calls.
- Implemented/tested: fixed supply invariant documented and exercised over random transfers/flows: destination supply equals original tokens locked (or burned on return).
- Pending: live testnet deployment and verification (requires keys/RPC).

## Bridge safety

- Implemented/tested: original GateLayer token is not redeployed or modified; adapter compatibility and blacklist caveats are documented in `TOKEN_INTEGRATION.md`.
- Implemented/tested: destination mint/burn is restricted to the adapter role; inbound messages validate non-zero message IDs, non-zero source EID, local-EID mismatch and replay.
- Implemented/tested: `GateLayerTokenAdapter` keys outgoing transfers by `(user, nonce)`, rejects zero destination EIDs and zero message IDs, and validates the release recipient, stored message ID and replay protection.
- Tested: all six routes (GateLayer<->Ethereum, GateLayer<->BSC, Ethereum<->BSC) lock, mint, burn and release the exact amount through the mock relayer; duplicate and out-of-order/replayed operations are rejected.
- Tested: failure recovery and pause controls: paused adapters reject processing, pause can be lifted by admin, and a failed message can be retried successfully.
- Pending: LayerZero GateLayer endpoint support, endpoint/peer/DVN wiring and a small-value live trial must be confirmed before activation.

## Game economy

- Implemented/tested: token-moving functions use `ReentrancyGuard`; `SafeERC20` is used for transfers.
- Implemented/tested: monotonic per-player nonces prevent replayed payments, rewards, purchases, upgrades and boosts.
- Implemented/tested: boosting uses admin-configured `boostDurations` via `setBoostDuration`; callers cannot choose an arbitrary duration.
- Implemented/tested: custom errors and zero-address/zero-amount checks; constructors reject zero token/admin addresses where applicable.
- Tested: deterministic seeded fuzz and stateful invariants check balance and nonce properties across random operation sequences.
- Pending: backend/frontend must supply monotonically increasing nonces when calling on-chain.

## Emergency response

- Implemented/tested: `Pausable` on token and economy; only admin can pause/unpause; pause blocks all token-moving operations.
- Pending: define incident-response owner and multisig pause authority before mainnet.

## Testing

- Implemented/tested: **28 automated tests** in `contracts/test` covering unit, integration, role/permission, pause, seeded fuzz, invariant and cross-chain route/recovery behavior; run `cd contracts && npm test`.
- Implemented/tested: Solidity compile, TypeScript typecheck and lint pass.
- Pending: independent third-party security audit is required before production. Local deterministic fuzz/invariant tests are not a substitute for an external audit.

## Deployment

- Implemented: deployment scripts for Sepolia, BSC Testnet, Ethereum, BSC and GateLayer; verification scripts for Etherscan-compatible explorers.
- Pending: record deployed addresses and supply them to backend/frontend after deployment; wire `setPeer`/libraries/DVNs and transfer ownership to multisig.
- Note: `MockBridgeLockbox.sol` is test-only and must never be deployed as production infrastructure.
