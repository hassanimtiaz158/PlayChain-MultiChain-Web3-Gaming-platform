# PlayChain Game Contracts

## Design

One `GameEconomy` contract covers payments, purchases, rewards, upgrades, boosts and administrative configuration. Adding per-feature contracts would increase deployment cost, approvals and attack surface without adding value.

## Token

`GameEconomy` uses the immutable `PlayChainToken` address supplied at construction. Users must `approve` the economy contract before paying, purchasing, upgrading or boosting.

## Operations

| Function                                                                 | Purpose                                 | Access               |
| ------------------------------------------------------------------------ | --------------------------------------- | -------------------- |
| `pay(amount)`                                                            | Generic token payment (e.g. energy)     | Any player           |
| `purchase(packageId)`                                                    | Buy a configured package                | Any player           |
| `reward(player, rewardId)`                                               | Distribute a configured reward          | `GAME_ROLE`          |
| `buyUpgrade(upgradeId)`                                                  | Purchase an upgrade and increment level | Any player           |
| `activateBoost(boostId, duration)`                                       | Activate a timed boost                  | Any player           |
| `setPackagePrice`, `setUpgradePrice`, `setBoostPrice`, `setRewardAmount` | Configure economy values                | `DEFAULT_ADMIN_ROLE` |
| `pause`, `unpause`                                                       | Emergency stop                          | `DEFAULT_ADMIN_ROLE` |

## Configuration

Prices and reward amounts are stored in `uint256`-keyed mappings rather than hardcoded. Admin changes emit `ConfigUpdated(key, id, value)`. `GAME_ROLE` accounts distribute rewards but cannot change prices.

## Events

`Payment`, `Purchase`, `Reward`, `UpgradePurchased`, `BoostActivated`, `ConfigUpdated`, plus OZ role and pause events and ERC-20 `Transfer`/`Approval`.

## Gas and simplicity

- Custom errors (`NotConfigured`, `ZeroAmount`) instead of long revert strings.
- `ReentrancyGuard` only on token-moving functions.
- `immutable` token address.
- No proxy, no per-player contracts, no on-chain loops.

## Security

`AccessControl`, `Pausable`, `ReentrancyGuard`, `SafeERC20`. Production deployment requires an independent security review.
