# Destination WHITE Token Contracts

`PlayChainToken.sol` is the single destination token implementation deployed to both Ethereum mainnet (chain 1) and BNB Smart Chain (chain 56). The original GateLayer token is never redeployed or modified.

## Metadata

| Property       | Value                                                  |
| -------------- | ------------------------------------------------------ |
| Name           | `WHITE`                                                |
| Symbol         | `$WHITE`                                               |
| Decimals       | 18                                                     |
| Initial supply | 0 (destination supply grows only through bridge mints) |

These values match the original GateLayer token so bridged balances display consistently.

## Access control

- `DEFAULT_ADMIN_ROLE`: deployer/admin — can pause/unpause and grant/revoke roles.
- `BRIDGE_ROLE`: the LayerZero OFT Adapter on that chain — the only address allowed to `mint` and `burnFrom`.

Grant `BRIDGE_ROLE` to the adapter contract, never to an EOA. `scripts/deploy.ts` does this automatically when `DESTINATION_ADAPTER_ADDRESS` is set for the target network.

## Minting and burning

- `mint(to, amount)` — `BRIDGE_ROLE`, `whenNotPaused`.
- `burnFrom(account, amount)` — `BRIDGE_ROLE`, `whenNotPaused`.
- No public mint function exists.

Supply invariant: total destination supply on Ethereum + BSC must equal original WHITE locked in the GateLayer adapter.

## Events

- ERC-20: `Transfer`, `Approval`
- Bridge: `BridgeMint(to, amount)`, `BridgeBurn(from, amount)`
- Roles: `RoleGranted`, `RoleRevoked`
- Emergency: `Paused`, `Unpaused`

## Emergency controls

`DEFAULT_ADMIN_ROLE` can `pause()` / `unpause()` to halt transfers, mints and burns. Use a multisig/admin controller for this role in production. The blacklist exists only on the original GateLayer token, not on destination representations.

## Deployment and verification

```powershell
npm run deploy:ethereum
npm run deploy:bsc
./scripts/verify.ps1 -Network ethereum -Address 0x... -ConstructorArgs <adminAddress>
./scripts/verify.ps1 -Network bsc -Address 0x... -ConstructorArgs <adminAddress>
```

Production deployments require an independent security review before activation.
