# Smart Contract Test Coverage

Run with:

```powershell
cd contracts
npm test
```

Current result: **28 passing tests** across 9 test files (`hardhat test` / `node:test`), covering unit, integration, seeded fuzz, invariant, access-control, emergency-pause and cross-chain scenarios.

## Covered scenarios

| Area                 | Tests                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Token transfers      | ERC-20 transfers, approvals and `transferFrom`; invalid transfers rejected                                                                 |
| Token roles          | `PlayChainToken` role separation, bridge-only mint/burn, admin-only pause/unpause; zero-admin constructor rejected                         |
| Locking              | `MockBridgeLockbox.lock` and `GateLayerTokenAdapter.depositAndLock` after approval; approval, zero-amount and duplicate-nonce failures     |
| Cross-chain tracking | Per-user `outgoing[user][nonce]` records with deterministic `messageId`, destination EID, amount, timestamp and `LOCKED`/`RELEASED` state  |
| Cross-chain routes   | All six routes with a mock relayer: GateLayer<->Ethereum, GateLayer<->BSC, Ethereum<->BSC; replay rejected                                 |
| Minting              | Bridge-role mint on destination token; non-role mint rejected                                                                              |
| Burning              | Bridge-role `burnFrom` with allowance; supply decreases; non-role burn rejected                                                            |
| Releasing            | Role-controlled lockbox and `GateLayerTokenAdapter.release(user, nonce, messageId)`; wrong user, wrong/zero message ID and replay rejected |
| Message reception    | `DestinationTokenAdapter.credit` mints, requires `MESSAGE_ROLE`, validates source EID and non-zero message ID, rejects duplicate IDs       |
| Return transfers     | `DestinationTokenAdapter.debit` burns with approval, validates destination EID, rejects missing approval and replayed nonces               |
| Payments             | `GameEconomy.pay` records token transfer and consumes monotonic per-player nonce                                                           |
| Reward claims        | `GAME_ROLE` reward with configured amount and nonce; unconfigured and replayed claims rejected                                             |
| Purchases            | Configured package purchase and token transfer                                                                                             |
| Upgrades             | Configured upgrade purchase and level increment                                                                                            |
| Boosts               | Admin-configured boost duration and price; caller cannot supply duration; `setBoostDuration` restricted to `CONFIG_ROLE`                   |
| Access restrictions  | Non-admin configuration, non-game rewards, non-role mint/release/credit and zero-address constructors rejected                             |
| Pause controls       | Admin-only pause blocks payments, rewards, upgrades, boosts, deposits, releases, credits and debits; unpause restores operation            |
| Fuzz testing         | Seeded pseudo-random operation sequences against `GameEconomy` and `GateLayerTokenAdapter` (random amounts, nonces, deposits, releases)    |
| Invariants           | Per-user nonce monotonicity, balance conservation, escrow accounting, combined cross-chain supply and lock invariants over random flows    |
| Failure scenarios    | Insufficient balance/allowance, unconfigured IDs, zero amounts, zero EIDs, over-release, replayed nonces and paused operations             |

## Test files

- `PlayChainToken.test.ts` — ERC-20 behavior, bridge role and pause.
- `DestinationAdapter.test.ts` — inbound credit and outbound debit.
- `GateLayerAdapter.test.ts` — original-token locking, per-user nonce tracking and release.
- `GameEconomy.test.ts` — payments, rewards, purchases, upgrades and admin-configured boosts.
- `BridgeLockbox.test.ts` — test-only lockbox role and over-release checks.
- `CrossChainFlow.test.ts` — all six routes through a mock relayer.
- `SmartContractSecurity.test.ts` — role separation, pause coverage, per-user nonce isolation, metadata and validation checks.
- `FuzzInvariant.test.ts` — deterministic seeded fuzz and stateful invariant checks (no external fuzz dependency).
- `CrossChainSecurity.test.ts` — Phase 12.5 route accounting, replay, failure recovery, supply conservation and admin controls.

`MockBridgeLockbox.sol` is a **test-only** simulation of OFT Adapter lock/release behavior. It is not a bridge implementation and must not be deployed as production infrastructure.
