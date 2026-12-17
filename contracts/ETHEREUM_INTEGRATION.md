# Ethereum Destination Integration

The same design is used for BSC (chain 56); only `localEid` and contract addresses differ. Ethereum mainnet is chain 1 with LayerZero EID 30101.

## Components

| Component                      | Role                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| `PlayChainToken.sol`           | Destination ERC-20 WHITE representation; mint/burn restricted to `BRIDGE_ROLE`.             |
| `DestinationTokenAdapter.sol`  | Receives verified messages, mints via `credit`, burns via `debit`, emits monitoring events. |
| Backend `ContractEventIndexer` | Indexes bridge events into `contract_events`.                                               |

## Flow

**Inbound (GateLayer → Ethereum):** a verifier with `MESSAGE_ROLE` calls `credit(to, sourceEid, amount, messageId)`. The adapter marks the message processed and calls `token.mint(to, amount)`, emitting `TokenMinted` and ERC-20 `Transfer`. Duplicate `messageId` reverts.

**Return (Ethereum → GateLayer):** user approves the adapter, then calls `debit(amount, destinationEid, nonce)`. The adapter burns the user's tokens via `BRIDGE_ROLE` (allowance enforced) and emits `ReturnBurned` with a deterministic messageId. Reused nonces revert.

## Deployment

```powershell
npm run deploy:ethereum            # token + economy
npm run deploy:eth-adapter         # adapter + BRIDGE_ROLE grant
```

Set `DESTINATION_TOKEN_ADDRESS` to the deployed token address and `DESTINATION_EID=30101` (use `30102` with `deploy:bsc-adapter` for BSC). The adapter address becomes `ETHEREUM_ADAPTER_ADDRESS` / `BSC_ADAPTER_ADDRESS` in the backend.

## Event monitoring

Indexed signatures are defined in `backend/src/blockchain/bridge-config.ts`: `DepositLocked`, `ReleaseCompleted`, `TokenMinted`, `ReturnBurned`, `BridgeMint`, `BridgeBurn`.

Status: implemented and unit-tested locally. Live message reception requires LayerZero endpoint/peer wiring and a small-value trial.
