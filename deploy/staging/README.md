# Phase 13 — Staging & Testnet Deployment

## Contents

- `.env.example` — staging environment variables (copy to `.env`, never commit).
- `docker-compose.yml` — PostgreSQL, Redis, backend, frontend staging stack.
- `staging-chains.mjs` — Sepolia (11155111), BSC Testnet (97), GateLayer Testnet (100881) chain registry and LayerZero EIDs.
- `../../contracts/scripts/deploy-staging.mjs` — deploys testnet contracts and grants roles.
- `../../contracts/scripts/verify-staging.mjs` — checks deployed bytecode and explorer verification.
- `../../contracts/scripts/bridge-testnet-rehearsal.mjs` — lock/mint, burn/release, duplicate rejection, failure/retry and supply accounting rehearsal.

## 1. Frontend (13.1)

1. Export the Unity WebGL build into `frontend/public/build/` (`Build/build.loader.js`, `.data.br`, `.framework.js.br`, `.wasm.br`, `StreamingAssets/`).
2. Build the staging frontend with `NEXT_PUBLIC_STAGING=true` and the deployed testnet addresses/RPCs. Wallet connectors (`injected()`), `CHAINS`, `NetworkSelector`, `NetworkGuard`, and game chain checks automatically target Sepolia/BSC Testnet/GateLayer Testnet.
3. `docker compose --env-file .env up -d --build frontend` serves on port 3000.

## 2. Backend (13.2)

1. Provision PostgreSQL and Redis (included in `docker-compose.yml`) and a strong `DATABASE_URL`, `JWT_SECRET`, `SESSION_SECRET`.
2. Configure `ETHEREUM_RPC_URL` (Sepolia), `BSC_RPC_URL` (BSC Testnet), `GATELAYER_RPC_URL` (GateLayer testnet when available), deployed token/game/adapter addresses, and logging via stdout (`pino`).
3. `docker compose --env-file .env up -d --build backend` runs `prisma migrate deploy` then `node dist/server.js`.
4. Background workers: `/api/v1/indexing/run`, `/api/v1/history/sync`, `/api/v1/history/monitor`, and `/api/v1/indexing/retry-queue/drain` are admin-guarded; schedule with an external cron/CI job using an admin session.

## 3. Smart contracts (13.3)

```sh
cd contracts
npm ci
HARDHAT_NETWORK=sepolia node scripts/deploy-staging.mjs
HARDHAT_NETWORK=bscTestnet node scripts/deploy-staging.mjs
HARDHAT_NETWORK=gatelayerTestnet node scripts/deploy-staging.mjs
HARDHAT_NETWORK=sepolia node scripts/verify-staging.mjs
HARDHAT_NETWORK=bscTestnet node scripts/verify-staging.mjs
```

Required secrets: `DEPLOYER_PRIVATE_KEY`, `SEPOLIA_RPC_URL`, `BSC_TESTNET_RPC_URL`, optional `STAGING_ADMIN_ADDRESS` (multisig) and explorer API keys. Deployment JSON is written to `contracts/deployments/staging-<network>.json` (gitignored).

Role configuration performed by `deploy-staging.mjs`:

- `DEFAULT_ADMIN_ROLE` and `BRIDGE_ROLE` granted to configured admin on `PlayChainToken`.
- `BRIDGE_ROLE` granted to `DestinationTokenAdapter` (mint on inbound, burn on outbound).
- `RELEASE_ROLE` and `MESSAGE_ROLE` granted to admin on `GateLayerTokenAdapter`.
- `MESSAGE_ROLE` granted to admin on `DestinationTokenAdapter`.
- `GAME_ROLE`/`CONFIG_ROLE` held by admin on `GameEconomy` for staging configuration.

## 4. Bridge (13.4)

Run the local rehearsal (no external funds required):

```sh
node contracts/scripts/bridge-testnet-rehearsal.mjs
```

It verifies lock-and-mint, duplicate message rejection, failed destination delivery while paused, retry after unpause, and supply conservation.

Live testnet bridge messaging additionally requires LayerZero testnet endpoint/peer/DVN configuration and the adapter addresses populated in `deploy/staging/.env`. Do not deploy `MockBridgeLockbox.sol` as staging bridge infrastructure.

## 5. User acceptance (13.5)

See `reports/phase-13-user-acceptance.md`.
