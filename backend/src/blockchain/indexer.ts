import type { Abi } from "viem";
import { prisma } from "../lib/prisma.js";
import { getContractEvents } from "./events.js";
import { getChainConfig, type ChainKey } from "./config.js";

export class ContractEventIndexer {
  async index(
    chainKey: ChainKey,
    contractAddress: string,
    abi: Abi,
    eventName: string,
    fromBlock?: bigint,
  ) {
    const chain = getChainConfig(chainKey);
    if (!chain) throw new Error("Unknown chain");

    const events = await getContractEvents(
      chainKey,
      contractAddress,
      abi,
      eventName,
      fromBlock,
    );

    let indexed = 0;
    for (const event of events) {
      if (!event.transactionHash || event.logIndex == null) continue;

      await prisma.contractEvent.upsert({
        where: {
          chainId_txHash_logIndex: {
            chainId: chain.id,
            txHash: event.transactionHash,
            logIndex: event.logIndex,
          },
        },
        create: {
          chainId: chain.id,
          txHash: event.transactionHash,
          logIndex: event.logIndex,
          eventName,
          payload: JSON.stringify(
            "args" in event ? (event.args ?? {}) : {},
            (_key, value) =>
              typeof value === "bigint" ? value.toString() : value,
          ),
        },
        update: {},
      });
      indexed += 1;
    }

    return { chainId: chain.id, eventName, found: events.length, indexed };
  }
}
