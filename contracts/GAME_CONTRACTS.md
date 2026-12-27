# PlayChain Game Contracts

## Design

One `GameEconomy` contract covers payments, purchases, rewards, upgrades, boosts and administrative configuration. Adding per-feature contracts would increase deployment cost, approvals and attack surface without adding value.

## Token

`GameEconomy` uses the immutable `PlayChainToken` address supplied at construction. Users must `approve` the economy contract before paying, purchasing, upgrading or boosting.

## Operations

| Function                                                                                     | Purpose                                 | Access               |
| -------------------------------------------------------------------------------------------- | --------------------------------------- | -------------------- |
| `pay(amount, nonce)`                                                                         | Generic token payment (e.g. energy)     | Any player           |
| `purchase(packageId, nonce)`                                                                 | Buy a configured package                | Any player           |
| `reward(player, rewardId, nonce)`                                                            | Distribute a configured reward          | `GAME_ROLE`          |
| `buyUpgrade(upgradeId, nonce)`                                                               | Purchase an upgrade and increment level | Any player           |
| `activateBoost(boostId, nonce)`                                                              | Activate a timed boost                  | Any player           |
| `setPackagePrice`, `setUpgradePrice`, `setBoostPrice`, `setBoostDuration`, `setRewardAmount` | Configure economy values                | `CONFIG_ROLE`        |
| `pause`, `unpause`                                                                           | Emergency stop                          | `DEFAULT_ADMIN_ROLE` |

## Security controls

- **Role-based access control**: `DEFAULT_ADMIN_ROLE` (pause/roles), `CONFIG_ROLE` (prices, durations, rewards), `GAME_ROLE` (reward distribution). All are granted to the admin at deployment.
- **Input validation**: custom errors `NotConfigured`, `ZeroAmount`, `ZeroAddress`, `InvalidNonce` (cheaper and clearer than revert strings). The constructor rejects zero token or admin addresses.
- **Reentrancy protection**: `ReentrancyGuard` on every token-moving function.
- **Emergency pause**: `Pausable` blocks payments, purchases, rewards, upgrades, boosts, and token mint/burn.
- **Replay protection**: each player-supplied `nonce` must be greater than `lastNonce[player]`; used nonces are recorded and `NonceConsumed` is emitted. Duplicate reward or purchase submissions revert.
- **Boost configuration**: `boostDurations[boostId]` is set by `CONFIG_ROLE` via `setBoostDuration`; `activateBoost(boostId, nonce)` rejects unconfigured price or duration, so callers cannot choose an arbitrary duration.
- **Event logging**: `Payment`, `Purchase`, `Reward`, `UpgradePurchased`, `BoostActivated`, `ConfigUpdated`, `NonceConsumed`, plus OZ role/pause events and ERC-20 `Transfer`/`Approval`.
- **Administrative restrictions**: config setters require `CONFIG_ROLE`; rewards require `GAME_ROLE`; pause requires `DEFAULT_ADMIN_ROLE`. The deployer/admin is the only account with all three by default.

## Gas and simplicity

`immutable` token address, `uint256`-keyed config mappings, custom errors, no proxy, no per-player contracts, no on-chain loops.

Production deployment requires an independent security review. See `SECURITY_REVIEW.md` and `TESTING.md` for the current evidence and residual risks.
