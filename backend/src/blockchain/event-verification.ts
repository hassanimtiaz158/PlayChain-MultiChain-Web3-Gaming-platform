import {
  decodeEventLog,
  getAbiItem,
  toEventSelector,
  type Abi,
  type Log,
} from "viem";
import { getChainConfig, type ChainKey } from "./config.js";
import { getPublicClient } from "./client.js";

export type VerifyEventInput = {
  chainKey: ChainKey;
  address: string;
  abi: Abi;
  eventName: string;
  log: Pick<
    Log,
    | "address"
    | "topics"
    | "data"
    | "transactionHash"
    | "blockNumber"
    | "blockHash"
    | "logIndex"
  >;
  requiredConfirmations?: number;
  expectedParams?: Record<string, string | number | bigint>;
};

export type EventVerificationResult = {
  verified: boolean;
  reasons: string[];
  chainId: number;
  blockNumber?: bigint | null;
  blockHash?: string | null;
  transactionHash?: string | null;
  confirmations?: number;
  eventName?: string;
  args?: Record<string, unknown>;
};

/** Verifies a single on-chain log against contract, chain, receipt and ABI expectations. */
export async function verifyContractEvent(
  input: VerifyEventInput,
): Promise<EventVerificationResult> {
  const { chainKey, address, abi, eventName, log } = input;
  const expectedChain = getChainConfig(chainKey);
  const reasons: string[] = [];
  if (!expectedChain) {
    throw new Error(`Unknown chain: ${chainKey}`);
  }

  const result: EventVerificationResult = {
    verified: false,
    reasons,
    chainId: expectedChain.id,
    blockNumber: log.blockNumber,
    blockHash: log.blockHash,
    transactionHash: log.transactionHash,
  };

  const client = getPublicClient(chainKey);

  // Chain ID
  try {
    const actualChainId = await client.getChainId();
    if (actualChainId !== expectedChain.id) {
      reasons.push(
        `Chain ID mismatch: expected ${expectedChain.id}, got ${actualChainId}`,
      );
    }
  } catch {
    reasons.push("Chain ID could not be verified");
  }

  // Contract address
  if (log.address?.toLowerCase() !== address.toLowerCase()) {
    reasons.push(
      `Contract address mismatch: expected ${address}, got ${log.address}`,
    );
  }

  // Event signature
  const abiItem = getAbiItem({ abi, name: eventName });
  if (!abiItem || abiItem.type !== "event") {
    reasons.push(`Event ${eventName} is not defined in the ABI`);
  } else {
    const expectedTopic = toEventSelector(abiItem).toLowerCase();
    const actualTopic = log.topics?.[0]?.toLowerCase();
    if (actualTopic !== expectedTopic) {
      reasons.push(`Event signature mismatch for ${eventName}`);
    }
  }

  // Transaction receipt, hash and block number
  const txHash = log.transactionHash;
  if (!txHash) {
    reasons.push("Missing transaction hash");
  } else {
    try {
      const receipt = await client.getTransactionReceipt({
        hash: txHash as `0x${string}`,
      });
      if (receipt.status !== "success") {
        reasons.push("Transaction receipt status is not success");
      }
      if (receipt.transactionHash.toLowerCase() !== txHash.toLowerCase()) {
        reasons.push("Transaction hash mismatch");
      }
      if (log.blockNumber != null && receipt.blockNumber !== log.blockNumber) {
        reasons.push(
          `Block number mismatch: log ${log.blockNumber}, receipt ${receipt.blockNumber}`,
        );
      }
      const emittedByContract = receipt.logs.some(
        (entry) =>
          entry.address?.toLowerCase() === address.toLowerCase() &&
          entry.topics?.[0]?.toLowerCase() === log.topics?.[0]?.toLowerCase(),
      );
      if (!emittedByContract) {
        reasons.push(
          "Receipt does not contain this log from the expected contract",
        );
      }

      // Confirmation threshold
      const required = input.requiredConfirmations ?? 0;
      if (required > 0) {
        const latest = await client.getBlockNumber();
        const confirmations =
          latest - receipt.blockNumber + 1n > 0n
            ? Number(latest - receipt.blockNumber + 1n)
            : 0;
        result.confirmations = confirmations;
        if (confirmations < required) {
          reasons.push(
            `Insufficient confirmations: ${confirmations} of ${required}`,
          );
        }
      }
    } catch {
      reasons.push("Transaction receipt unavailable");
    }
  }

  // Event parameters
  try {
    const decoded = decodeEventLog({
      abi,
      data: log.data,
      topics: log.topics,
    });
    if (decoded.eventName !== eventName) {
      reasons.push(
        `Decoded event ${decoded.eventName} does not match ${eventName}`,
      );
    }
    const args = (decoded.args ?? {}) as Record<string, unknown>;
    result.args = args;
    result.eventName = decoded.eventName;
    for (const [key, value] of Object.entries(input.expectedParams ?? {})) {
      const actual = args[key];
      if (
        actual === undefined ||
        String(actual).toLowerCase() !== String(value).toLowerCase()
      ) {
        reasons.push(`Event parameter ${key} mismatch`);
      }
    }
  } catch {
    reasons.push("Event parameters could not be decoded");
  }

  result.verified = reasons.length === 0;
  return result;
}
