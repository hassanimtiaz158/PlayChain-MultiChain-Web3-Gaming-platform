import { createPublicClient, http, type PublicClient } from "viem";
import { CHAIN_CONFIG, type ChainKey } from "./config.js";

const clients = new Map<ChainKey, PublicClient>();

export function getPublicClient(chainKey: ChainKey): PublicClient {
  const existing = clients.get(chainKey);
  if (existing) return existing;

  const client = createPublicClient({
    transport: http(CHAIN_CONFIG[chainKey].rpcUrl),
  }) as PublicClient;
  clients.set(chainKey, client);
  return client;
}

export async function checkRpcHealth(chainKey: ChainKey) {
  const expected = CHAIN_CONFIG[chainKey];
  try {
    const chainId = await getPublicClient(chainKey).getChainId();
    return { chainKey, ok: chainId === expected.id, chainId };
  } catch {
    return { chainKey, ok: false, chainId: null };
  }
}

export async function getAllRpcHealth() {
  return Promise.all(
    (Object.keys(CHAIN_CONFIG) as ChainKey[]).map((key) => checkRpcHealth(key)),
  );
}
