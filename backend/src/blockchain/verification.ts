import { parseEventLogs, type Abi } from "viem";
import { getPublicClient } from "./client.js";
import { getChainConfig, type ChainKey } from "./config.js";

export type VerifyReceiptOptions = {
  expectedContract?: string;
  expectedEvent?: string;
  eventAbi?: Abi;
  confirmations?: number;
};

export async function verifyTransactionReceipt(
  chainKey: ChainKey,
  hash: string,
  options: VerifyReceiptOptions = {},
) {
  const client = getPublicClient(chainKey);
  const receipt = await client.getTransactionReceipt({
    hash: hash as `0x${string}`,
  });

  if (receipt.status !== "success") {
    throw new Error("Transaction reverted");
  }

  if (
    options.expectedContract &&
    receipt.to?.toLowerCase() !== options.expectedContract.toLowerCase()
  ) {
    throw new Error("Unexpected emitting contract");
  }

  if (options.confirmations) {
    const latest = await client.getBlockNumber();
    if (latest - receipt.blockNumber < options.confirmations) {
      throw new Error("Insufficient confirmations");
    }
  }

  const logs = options.eventAbi
    ? parseEventLogs({
        abi: options.eventAbi,
        logs: receipt.logs,
        eventName: options.expectedEvent as never,
      })
    : [];

  return {
    verified: true,
    chainId: getChainConfig(chainKey)?.id ?? 0,
    blockNumber: receipt.blockNumber,
    transactionHash: receipt.transactionHash,
    contractAddress: receipt.to,
    logs,
  };
}
