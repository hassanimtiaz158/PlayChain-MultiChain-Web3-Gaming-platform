# PlayChain Database Relationships

All foreign keys are real PostgreSQL constraints. User-owned records cascade on user deletion; network links restrict deletion of a network.

| Relationship                 | Cardinality | Fields                                                                                |
| ---------------------------- | ----------- | ------------------------------------------------------------------------------------- |
| User → Wallet                | 1 : many    | `Wallet.userId` → `User.id`; unique `(address, chainId)`                              |
| User → Session               | 1 : many    | `Session.userId` → `User.id`; nonce is unique and consumed on use                     |
| User → GameSession           | 1 : many    | `GameSession.userId` → `User.id`                                                      |
| User → Score                 | 1 : many    | `PlayerScore.userId` → `User.id`; also `PlayerScore.gameSessionId` → `GameSession.id` |
| User → Reward                | 1 : many    | `RewardRecord.userId` → `User.id`                                                     |
| Wallet → Network             | many : 1    | `Wallet.chainId` → `Network.chainId`                                                  |
| Transaction → Network        | many : 1    | `TokenTransaction.chainId` → `Network.chainId`                                        |
| Bridge source → Network      | many : 1    | `BridgeTransaction.sourceChainId` → `Network.chainId`                                 |
| Bridge destination → Network | many : 1    | `BridgeTransaction.destinationChainId` → `Network.chainId`                            |

The bridge also keeps an optional general `chainId` link for backward compatibility with existing API calls. Source and destination chain IDs are derived from the selected route in `BridgeTransactionService`.

Every game/transaction record carries `chainId`, so Ethereum, BSC and GateLayer data stay isolated.
