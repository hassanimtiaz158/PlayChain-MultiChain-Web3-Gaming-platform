import type { Abi } from "viem";
import { prisma } from "../lib/prisma.js";
import { getContractEvents } from "./events.js";
import { getChainConfig, type ChainKey } from "./config.js";
import {
  getIndexingSources,
  type IndexingCategory,
  type IndexingSource,
} from "./indexing-sources.js";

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
          address: contractAddress,
          blockNumber: event.blockNumber ?? null,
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

  /** Indexes all configured on-chain sources (or a filtered subset). */
  async indexSources(
    filter: { category?: IndexingCategory; chainId?: number } = {},
    fromBlock?: bigint,
  ) {
    const sources = getIndexingSources(filter);
    const results: Array<{
      sourceId: string;
      chainId: number;
      address: string;
      eventName: string;
      found: number;
      indexed: number;
      error?: string;
    }> = [];

    for (const source of sources) {
      for (const eventName of source.eventNames) {
        try {
          const result = await this.index(
            source.chainKey,
            source.address,
            source.abi,
            eventName,
            fromBlock,
          );
          results.push({
            sourceId: source.id,
            chainId: result.chainId,
            address: source.address,
            eventName,
            found: result.found,
            indexed: result.indexed,
          });
        } catch (error) {
          results.push({
            sourceId: source.id,
            chainId: source.chainId,
            address: source.address,
            eventName,
            found: 0,
            indexed: 0,
            error: error instanceof Error ? error.message : "Indexing failed",
          });
        }
      }
    }

    return {
      sources: sources.length,
      found: results.reduce((total, item) => total + item.found, 0),
      indexed: results.reduce((total, item) => total + item.indexed, 0),
      results,
    };
  }

  listEvents(filter: {
    chainId?: number;
    eventName?: string;
    address?: string;
  }) {
    return prisma.contractEvent.findMany({
      where: {
        ...(filter.chainId ? { chainId: filter.chainId } : {}),
        ...(filter.eventName ? { eventName: filter.eventName } : {}),
        ...(filter.address ? { address: filter.address } : {}),
      },
      orderBy: [{ chainId: "asc" }, { blockNumber: "asc" }],
    });
  }

  sources(filter: { category?: IndexingCategory; chainId?: number } = {}) {
    return getIndexingSources(filter).map((source: IndexingSource) => ({
      id: source.id,
      categories: source.categories,
      chainKey: source.chainKey,
      chainId: source.chainId,
      address: source.address,
      eventNames: source.eventNames,
    }));
  }
}
