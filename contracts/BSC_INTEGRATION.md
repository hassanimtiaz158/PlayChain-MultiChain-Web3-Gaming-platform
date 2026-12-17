# BSC Destination Integration

BSC uses the same contracts and flow as Ethereum. Only network identifiers and addresses differ.

## Network configuration

| Property               | Value                                        |
| ---------------------- | -------------------------------------------- |
| Chain ID               | 56                                           |
| LayerZero EID          | 30102                                        |
| EndpointV2             | `0x1a44076050125825900e736c501f859c50fE728c` |
| RPC (default fallback) | `https://bsc.drpc.org`                       |
| Explorer               | BscScan (`https://bscscan.com`)              |
| Native gas token       | BNB                                          |

GateLayer origin EID remains 30389; Ethereum destination EID is 30101.

## Components

| Component                      | Role                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| `PlayChainToken.sol`           | Destination ERC-20 WHITE representation, 18 decimals, bridge-only mint/burn.                      |
| `DestinationTokenAdapter.sol`  | Receives verified messages (`credit`), mints, burns on return (`debit`), emits monitoring events. |
| Backend `ContractEventIndexer` | Indexes `TokenMinted`, `ReturnBurned`, `BridgeMint`, `BridgeBurn`.                                |

## Deployment

```powershell
npm run deploy:bsc            # token + economy on BSC
npm run deploy:bsc-adapter    # adapter + BRIDGE_ROLE grant
```

Set `DESTINATION_TOKEN_ADDRESS` to the deployed BSC token address and `DESTINATION_EID=30102`. The adapter address becomes `BSC_ADAPTER_ADDRESS` in the backend and `BSC_ADAPTER_ADDRESS` in `contracts/.env` where relevant.

## Flow

- **Inbound:** verifier with `MESSAGE_ROLE` calls `credit(to, 30389, amount, messageId)`; adapter mints WHITE to the player.
- **Return:** player approves adapter, calls `debit(amount, 30389, nonce)`; adapter burns WHITE and emits `ReturnBurned` for the GateLayer release.

## Verification

Hardhat's BSC chain descriptor (chain 56) uses Etherscan V2 API, so verification uses the same `ETHERSCAN_API_KEY` as Ethereum.

Status: contract-level implementation and tests are complete. Live deployment, peer wiring and a small-value trial are still required.
