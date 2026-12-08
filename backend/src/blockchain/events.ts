import type { Abi, Log } from "viem";
import { getPublicClient } from "./client.js";
import type { ChainKey } from "./config.js";

export async function getContractEvents(
  chainKey: ChainKey,
  contractAddress: string,
  abi: Abi,
  eventName: string,
  fromBlock?: bigint,
): Promise<readonly Log[]> {
  const events = await getPublicClient(chainKey).getContractEvents({
    address: contractAddress as `0x${string}`,
    abi,
    eventName: eventName as never,
    fromBlock,
  });
  return events as readonly Log[];
}

export function watchContractEvents(
  chainKey: ChainKey,
  contractAddress: string,
  abi: Abi,
  eventName: string,
  onLogs: (logs: Log[]) => void,
) {
  return getPublicClient(chainKey).watchContractEvent({
    address: contractAddress as `0x${string}`,
    abi,
    eventName: eventName as never,
    onLogs,
  });
}
