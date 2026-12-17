# Smart Contract Security Review Checklist

Status legend: ✅ implemented/tested · ⚠️ pending owner/infrastructure action.

## Access control

- ✅ `PlayChainToken`: `DEFAULT_ADMIN_ROLE`, `BRIDGE_ROLE`; mint/burnFrom restricted to `BRIDGE_ROLE`.
- ✅ `GameEconomy`: `DEFAULT_ADMIN_ROLE`, `CONFIG_ROLE`, `GAME_ROLE` separated.
- ✅ Role assignments tested; non-role calls revert.
- ⚠️ Production admin/bridge roles should be multisig or adapter contracts, not EOAs.

## Token operations

- ✅ ERC-20 transfer/approve/transferFrom tested.
- ✅ Mint/burn tested, including rejection of non-role calls.
- ✅ Fixed supply invariant documented: destination supply = original tokens locked.
- ⚠️ Live testnet deployment and verification not yet performed (requires keys/RPC).

## Bridge safety

- ✅ Original GateLayer token not redeployed or modified.
- ✅ Adapter compatibility and blacklist caveats documented in `TOKEN_INTEGRATION.md`.
- ✅ Destination mint/burn restricted to adapter role.
- ⚠️ LayerZero GateLayer endpoint support and small-value trial must be confirmed before activation.

## Game economy

- ✅ All token-moving functions protected by `ReentrancyGuard`.
- ✅ Monotonic nonces prevent replayed payments/rewards.
- ✅ `SafeERC20` used for transfers.
- ✅ Custom errors and zero-address/zero-amount checks.
- ⚠️ Backend/frontend must supply nonces when calling on-chain.

## Emergency response

- ✅ `Pausable` on token and economy; only admin can pause/unpause.
- ⚠️ Define incident-response owner and pause authority before mainnet.

## Testing

- ✅ 7 automated tests: transfers, approvals, lock, mint, burn, release, payments, rewards, purchases, upgrades, boosts, roles, replay, and failure cases.
- ✅ Compile and typecheck pass.
- ⚠️ Independent third-party audit required before production.

## Deployment

- ✅ Deployment scripts for Sepolia, BSC Testnet, Ethereum, BSC, GateLayer.
- ✅ Verification scripts for Etherscan-compatible explorers.
- ⚠️ Contract addresses must be recorded and supplied to backend/frontend after deployment.
