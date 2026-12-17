# Phase 7.1 — Bridge Configuration

## Provider selection

**LayerZero V2 OFT Adapter** is the selected provider. It is the established adapter pattern for an existing ERC-20 that cannot mint/burn after initialization. Final production approval depends on GateLayer endpoint support, adapter compatibility with the token's blacklist behavior, and a small-value trial.

| Network           | Chain ID | LayerZero EID | EndpointV2                                   |
| ----------------- | -------: | ------------: | -------------------------------------------- |
| Ethereum Mainnet  |        1 |         30101 | `0x1a44076050125825900e736c501f859c50fE728c` |
| BNB Smart Chain   |       56 |         30102 | `0x1a44076050125825900e736c501f859c50fE728c` |
| GateLayer Mainnet |    10088 |         30389 | `0xcb566e3B6934Fa77258d68ea18E931fa75e1aaAa` |

Endpoint IDs from LayerZero docs; GateLayer values from the official Gate Chain LayerZero guide. EIDs are not chain IDs.

## GateLayer adapter

The adapter locks the original WHITE token at `0xd5b45862ba301255c93d811564bfb47ccc4e73df` and sends verified messages. It must not be blacklisted by the token owner. The adapter address is configured via `GATELAYER_ADAPTER_ADDRESS`.

Official GateLayer messaging contracts:

| Contract                | Address                                      |
| ----------------------- | -------------------------------------------- |
| SendUln302              | `0xe1844c5D63a9543023008D332Bd3d2e6f1FE1043` |
| ReceiveUln302           | `0x2367325334447C5E1E0f1b3a6fB947b262F58312` |
| Executor                | `0x4208D6E27538189bB48E603D6123A94b8Abe0A0b` |
| Blocked Message Library | `0x26463a4af811c256f669524ec2dc1ba7e7a83c37` |

## Destination integrations

Ethereum and BSC each run a `PlayChainToken` representation plus an OFT Adapter. Bridge-controlled mint/burn is granted only to the adapter contract through `BRIDGE_ROLE`. Addresses are configured via `ETHEREUM_ADAPTER_ADDRESS` and `BSC_ADAPTER_ADDRESS`; token addresses via `WHITE_TOKEN_ETHEREUM_ADDRESS` and `WHITE_TOKEN_BSC_ADDRESS`.

## Trusted endpoints and peers

Each OApp/OFT must call `setPeer(eid, bytes32(peer))` for every counterpart on every chain. Peer addresses are intentionally not hardcoded; they are filled after deployment. Routes: GateLayer↔Ethereum, GateLayer↔BSC, Ethereum↔BSC, BSC↔Ethereum.

## Message libraries and security parameters

- Send library: `SendUln302`; receive library: `ReceiveUln302`.
- Required DVNs: **at least 2 independent operators** (`BRIDGE_REQUIRED_DVNS`, default 2).
- Source confirmations: default 15 (`BRIDGE_CONFIRMATIONS`).
- `enforcedOptions` gas: 200,000; library grace period: 0.
- Rate limits enabled; transfer limits configurable.
- Status tracking uses the PRD states from `CREATED` through `REFUNDED`.

## Administrative roles

| Role                               | Holder             | Purpose                                              |
| ---------------------------------- | ------------------ | ---------------------------------------------------- |
| LayerZero OApp Owner               | multisig           | `setPeer`, library config, DVNs, executor, ownership |
| LayerZero Delegate                 | operations account | day-to-day pathway config                            |
| `BRIDGE_ROLE` on destination token | OFT Adapter        | mint on inbound, burn on outbound                    |
| `DEFAULT_ADMIN_ROLE` on token      | multisig           | pause/unpause, role management                       |
| Backend `admin_users`              | audited accounts   | bridge monitoring and recovery                       |

⚠️ Deployment, peer wiring, library/DVN configuration and owner handover are still pending. No bridge is active yet.
