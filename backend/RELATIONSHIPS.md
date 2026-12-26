# PlayChain Database Relationships

All foreign keys are real PostgreSQL constraints. User-owned records cascade on user deletion; network links restrict deletion of a network.

| Relationship                             | Cardinality | Fields                                                                                             |
| ---------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| User → Wallet                            | 1 : many    | `Wallet.userId` → `User.id`; unique `(address, chainId)`                                           |
| User → Session                           | 1 : many    | `Session.userId` → `User.id`; nonce is unique and consumed on use                                  |
| User → GameSession                       | 1 : many    | `GameSession.userId` → `User.id`                                                                   |
| User → Score                             | 1 : many    | `PlayerScore.userId` → `User.id`; also `PlayerScore.gameSessionId` → `GameSession.id`              |
| User → Reward                            | 1 : many    | `RewardRecord.userId` → `User.id`                                                                  |
| Wallet → Network                         | many : 1    | `Wallet.chainId` → `Network.chainId`                                                               |
| Transaction → Network                    | many : 1    | `TokenTransaction.chainId` → `Network.chainId`                                                     |
| Bridge source → Network                  | many : 1    | `BridgeTransaction.sourceChainId` → `Network.chainId`                                              |
| Bridge destination → Network             | many : 1    | `BridgeTransaction.destinationChainId` → `Network.chainId`                                         |
| TransactionHistory → User                | many : 1    | optional `TransactionHistory.userId` → `User.id` (set null on delete)                              |
| TransactionHistory → Session             | many : 1    | optional `TransactionHistory.gameSessionId` → `GameSession.id` (set null on delete)                |
| TransactionHistory → Network             | many : 1    | `TransactionHistory.chainId` → `Network.chainId`; unique `(chainId, txHash, logIndex)`             |
| AdminUser → AdminAuditLog                | 1 : many    | `AdminAuditLog.adminId` → `AdminUser.id` (cascade)                                                 |
| AdminUser → AdminAuthSession             | 1 : many    | `AdminAuthSession.adminId` → `AdminUser.id` (cascade)                                              |
| AdminUser → AdminAuthChallenge           | 1 : many    | `AdminAuthChallenge.adminId` → `AdminUser.id` (cascade)                                            |
| AdminApprovalRequest → AdminUser         | many : 1    | `createdById` → `AdminUser.id` (restrict) and optional `executedById` (set null)                   |
| AdminApprovalRequest → AdminApprovalVote | 1 : many    | `AdminApprovalVote.requestId` → `AdminApprovalRequest.id` (cascade); unique `(requestId, adminId)` |
| AdminUser → AdminApprovalVote            | 1 : many    | `AdminApprovalVote.adminId` → `AdminUser.id` (cascade)                                             |

The bridge also keeps an optional general `chainId` link for backward compatibility with existing API calls. Source and destination chain IDs are derived from the selected route in `BridgeTransactionService`.

Every game/transaction record carries `chainId`, so Ethereum, BSC and GateLayer data stay isolated.
