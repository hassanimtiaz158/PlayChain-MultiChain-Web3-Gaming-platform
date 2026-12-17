# Smart Contract Test Coverage

Run with:

```powershell
cd contracts
npm test
```

## Covered scenarios

| Area                 | Tests                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Token transfers      | ETH/BSC representation transfers between accounts                                                                |
| Approvals            | ERC-20 `approve` and `transferFrom` with spender                                                                 |
| Locking              | `MockBridgeLockbox.lock` and `GateLayerTokenAdapter.depositAndLock` after approval                               |
| Cross-chain tracking | `outgoing[nonce]` status and deterministic `messageId`                                                           |
| Cross-chain routes   | All six routes with a mock relayer: GateLayer↔Ethereum, GateLayer↔BSC, Ethereum↔BSC; replay rejected             |
| Minting              | Bridge-role mint on destination token; non-role mint rejected                                                    |
| Burning              | Bridge-role `burnFrom`; supply decreases                                                                         |
| Releasing            | Role-controlled lockbox and `GateLayerTokenAdapter.release`; non-role and replay rejected                        |
| Message reception    | `DestinationTokenAdapter.credit` mints, requires `MESSAGE_ROLE`, rejects duplicate messageIds                    |
| Return transfers     | `DestinationTokenAdapter.debit` burns with approval, rejects missing approval and replayed nonces                |
| Payments             | `GameEconomy.pay` records token transfer                                                                         |
| Reward claims        | `GAME_ROLE` reward with configured amount and nonce                                                              |
| Purchases            | Configured package purchase                                                                                      |
| Upgrades             | Upgrade purchase and level increment                                                                             |
| Boosts               | Timed boost activation                                                                                           |
| Access restrictions  | Non-admin config, non-game reward, non-role mint/release                                                         |
| Failure scenarios    | Insufficient balance/allowance, unconfigured IDs, zero amounts, over-release, replayed nonces, paused operations |

`MockBridgeLockbox.sol` is a **test-only** simulation of OFT Adapter lock/release behavior. It is not a bridge implementation and must not be deployed as production infrastructure.
