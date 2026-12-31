// Chain-specific configuration boundary.
// Reusable game logic in app/game/ must not import from this file.
// Values are read from environment variables so no addresses or keys are hardcoded.

const isStaging = process.env.NEXT_PUBLIC_STAGING === "true";

export const CHAINS = {
  ethereum: {
    id: isStaging ? 11155111 : 1,
    name: isStaging ? "Sepolia" : "Ethereum",
    rpcEnv: "NEXT_PUBLIC_ETHEREUM_RPC_URL",
    tokenEnv: "NEXT_PUBLIC_WHITE_TOKEN_ETHEREUM",
    gameContractEnv: "NEXT_PUBLIC_GAME_CONTRACT_ETHEREUM",
    gameplay: true,
  },
  bsc: {
    id: isStaging ? 97 : 56,
    name: isStaging ? "BNB Smart Chain Testnet" : "BNB Smart Chain",
    rpcEnv: "NEXT_PUBLIC_BSC_RPC_URL",
    tokenEnv: "NEXT_PUBLIC_WHITE_TOKEN_BSC",
    gameContractEnv: "NEXT_PUBLIC_GAME_CONTRACT_BSC",
    gameplay: true,
  },
  gatelayer: {
    id: isStaging ? 100881 : 10088,
    name: isStaging ? "GateLayer Testnet" : "GateLayer",
    rpcEnv: "NEXT_PUBLIC_GATELAYER_RPC_URL",
    tokenEnv: "NEXT_PUBLIC_WHITE_TOKEN_GATELAYER",
    gameplay: false,
  },
};

export const GAMEPLAY_CHAIN_KEYS = ["ethereum", "bsc"];

export function getChainConfig(chainId) {
  return Object.values(CHAINS).find((chain) => chain.id === chainId) ?? null;
}
