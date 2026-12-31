/**
 * Phase 13 testnet chain registry.
 *
 * Chain IDs and LayerZero EIDs are fixed; RPC URLs can be overridden by env.
 * Staging uses Sepolia (11155111), BSC Testnet (97) and a GateLayer test
 * environment (100881) when available. Production chain IDs 1/56/10088 are
 * intentionally not used here.
 */
export const STAGING_CHAINS = {
  ethereum: {
    key: "ethereum",
    id: 11155111,
    name: "Sepolia",
    eid: 40161,
    rpcEnv: "SEPOLIA_RPC_URL",
    defaultRpc: "https://ethereum-sepolia-rpc.publicnode.com",
    explorer: "https://sepolia.etherscan.io",
    gameplay: true,
  },
  bsc: {
    key: "bsc",
    id: 97,
    name: "BNB Smart Chain Testnet",
    eid: 40168,
    rpcEnv: "BSC_TESTNET_RPC_URL",
    defaultRpc: "https://bsc-testnet-rpc.publicnode.com",
    explorer: "https://testnet.bscscan.com",
    gameplay: true,
  },
  gatelayer: {
    key: "gatelayer",
    id: 100881,
    name: "GateLayer Testnet",
    eid: 40389,
    rpcEnv: "GATELAYER_TESTNET_RPC_URL",
    defaultRpc: "",
    explorer: "https://www.gatescan.org/gatelayer-testnet",
    gameplay: false,
  },
};

export function stagingChain(key) {
  return STAGING_CHAINS[key];
}

export function stagingRpc(key, env = process.env) {
  const chain = stagingChain(key);
  return env[chain.rpcEnv] || chain.defaultRpc;
}
