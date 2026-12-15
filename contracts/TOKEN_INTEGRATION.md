# Existing GateLayer WHITE Token Integration

On-chain facts re-verified on GateLayer mainnet (chain 10088) on 2026-12-16.

| Check                                | Result                                                                                                                                                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Token contract**                   | `0xd5b45862ba301255c93d811564bfb47ccc4e73df` — EIP-1167 clone of implementation `0xf74d6ee4b26c9a9a67c2cfa2398f056c00e68595`. Name `WHITE`, symbol `$WHITE`, 18 decimals, total supply `1,000,000,000 WHITE`.                                                                                    |
| **Owner authorization**              | On-chain owner is `0x7C8FbD15E4c8B722920C1570A4704622D5391113`, which is a **contract** (multisig/controller). Authorization of a specific bridge adapter is **not yet confirmed** — the owner must confirm/adapt the adapter address. No token redeployment is required or permitted.           |
| **Adapter compatibility**            | Compatible with LayerZero `OFTAdapter` (lock-and-unlock) with caveats: standard ERC-20 `approve`/`transferFrom`/`transfer`, no fee-on-transfer or rebasing, fixed post-initialization supply. The adapter address must not be blacklisted. Blacklisted users cannot bridge.                      |
| **Required approvals / permissions** | Users: `approve(adapter, amount)` on GateLayer. Owner: ensure adapter is not blacklisted via `setBlacklist(address,false)` if needed; no mint/burn role exists on the original token. Destination: grant `BRIDGE_ROLE` on `PlayChainToken` to the OFT adapter, not to an EOA.                    |
| **Locking / release**                | GateLayer adapter locks original WHITE via `transferFrom` into its lockbox; each outbound message must be verified by LayerZero. Return transfers burn destination OFT and release original WHITE from the lockbox to the user. Supply invariant: locked originals = outstanding bridged tokens. |
| **Destination mint / burn**          | Ethereum/BSC `PlayChainToken` mints on verified inbound messages and burns on outbound messages; both functions are restricted to `BRIDGE_ROLE`. `deploy.ts` grants this role to `DESTINATION_ADAPTER_ADDRESS` when provided. No public mint exists.                                             |

## Notes

- Original token has **no public mint, burn, pause, whitelist, or transfer fee**; blacklist is owner-controlled.
- Bridge must target the proxy address `0xd5b4...73df`, not the implementation address.
- Verify LayerZero GateLayer endpoint support and run a small-value testnet/mainnet trial before activation.
- Do **not** redeploy or modify the original token without separate owner authorization.
