# PlayChain Smart Contracts

## Contracts

- `PlayChainToken.sol` — ERC-20 WHITE representation with `BRIDGE_ROLE` mint/burn, pausing, and admin role.
- `GameEconomy.sol` — token payments, rewards, upgrades and boosts with `GAME_ROLE`, pausing and reentrancy protection.
- `GateLayerTokenAdapter.sol` — locks the original GateLayer token, emits bridge messages and controls release. See `GATELAYER_ADAPTER.md` and `BRIDGE_OPERATIONS.md`.
- `DestinationTokenAdapter.sol` — receives verified messages, mints/burns destination WHITE on Ethereum/BSC. See `ETHEREUM_INTEGRATION.md` and `BSC_INTEGRATION.md`.

OpenZeppelin Contracts 5.6.1 provides ERC-20, AccessControl, Pausable, SafeERC20 and ReentrancyGuard.

## Configuration

RPC URLs and the deployer key are Hardhat configuration variables — never commit them:

- `DEPLOYER_PRIVATE_KEY`
- `SEPOLIA_RPC_URL`, `BSC_TESTNET_RPC_URL`
- `ETHEREUM_RPC_URL`, `BSC_RPC_URL`, `GATELAYER_RPC_URL`
- `ETHERSCAN_API_KEY`

```powershell
npx hardhat keystore set DEPLOYER_PRIVATE_KEY
npx hardhat keystore set ETHERSCAN_API_KEY
```

## Compile and test

```powershell
cd contracts
npm run compile
npm test
```

## Deploy

```powershell
npm run deploy:sepolia
npm run deploy:bscTestnet
npm run deploy:ethereum
npm run deploy:bsc
npm run deploy:gatelayer
```

The script deploys `PlayChainToken` and `GameEconomy`, grants `BRIDGE_ROLE` to the deployer, and prints both addresses.

## Verify

```powershell
# PowerShell
./scripts/verify.ps1 -Network sepolia -Address 0x... -ConstructorArgs <adminAddress>

# Bash
bash scripts/verify.sh sepolia 0x... <adminAddress>
```

Production contracts must receive an independent security review before mainnet use.
