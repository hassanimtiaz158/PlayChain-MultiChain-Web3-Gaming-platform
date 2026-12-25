import { parseUnits } from "viem";
import { getTokenBalance } from "../../blockchain/contracts.js";
import { getChainConfig } from "../../blockchain/config.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";

export const GAMEPLAY_CHAIN_IDS = [1, 56];

export type UpgradeConfigItem = {
  chainId: number;
  upgradeId: string;
  name: string;
  price: string;
  maxLevel: number;
  minTokenBalance: string;
  enabled: boolean;
};

export type BoostConfigItem = {
  chainId: number;
  boostType: string;
  name: string;
  price: string;
  value: string;
  durationSeconds: number;
  minTokenBalance: string;
  enabled: boolean;
};

const BASE_UPGRADES: Omit<UpgradeConfigItem, "chainId">[] = [
  {
    upgradeId: "1",
    name: "Health Core",
    price: "0.05",
    maxLevel: 5,
    minTokenBalance: "0",
    enabled: true,
  },
  {
    upgradeId: "2",
    name: "Armor Plating",
    price: "0.1",
    maxLevel: 5,
    minTokenBalance: "10",
    enabled: true,
  },
  {
    upgradeId: "3",
    name: "Speed Module",
    price: "0.2",
    maxLevel: 3,
    minTokenBalance: "50",
    enabled: true,
  },
];

const BASE_BOOSTS: Omit<BoostConfigItem, "chainId">[] = [
  {
    boostType: "HP",
    name: "Health Boost",
    price: "0.02",
    value: "2",
    durationSeconds: 3600,
    minTokenBalance: "0",
    enabled: true,
  },
  {
    boostType: "Armor",
    name: "Armor Boost",
    price: "0.02",
    value: "3",
    durationSeconds: 3600,
    minTokenBalance: "10",
    enabled: true,
  },
  {
    boostType: "Speed",
    name: "Speed Boost",
    price: "0.02",
    value: "2",
    durationSeconds: 1800,
    minTokenBalance: "25",
    enabled: true,
  },
  {
    boostType: "Luck",
    name: "Luck Boost",
    price: "0.02",
    value: "2",
    durationSeconds: 1800,
    minTokenBalance: "100",
    enabled: true,
  },
];

export const DEFAULT_UPGRADES: UpgradeConfigItem[] = GAMEPLAY_CHAIN_IDS.flatMap(
  (chainId) => BASE_UPGRADES.map((item) => ({ chainId, ...item })),
);
export const DEFAULT_BOOSTS: BoostConfigItem[] = GAMEPLAY_CHAIN_IDS.flatMap(
  (chainId) => BASE_BOOSTS.map((item) => ({ chainId, ...item })),
);

function assertGameplayChain(chainId: number): void {
  if (!GAMEPLAY_CHAIN_IDS.includes(chainId)) {
    throw new AppError(
      400,
      "UNSUPPORTED_NETWORK",
      "Upgrades and boosts are only supported on Ethereum and BSC",
    );
  }
}

export class UpgradeCatalogService {
  async list(chainId?: number): Promise<UpgradeConfigItem[]> {
    const stored = await prisma.upgradeConfig.findMany({
      where: chainId ? { chainId } : undefined,
    });
    const overrides = new Map(
      stored.map((item) => [`${item.chainId}:${item.upgradeId}`, item]),
    );
    return DEFAULT_UPGRADES.filter(
      (item) => !chainId || item.chainId === chainId,
    ).map((item) => {
      const override = overrides.get(`${item.chainId}:${item.upgradeId}`);
      return override
        ? {
            ...item,
            name: override.name,
            price: override.price,
            maxLevel: override.maxLevel,
            minTokenBalance: override.minTokenBalance,
            enabled: override.enabled,
          }
        : item;
    });
  }

  upsert(input: UpgradeConfigItem) {
    assertGameplayChain(input.chainId);
    const data = {
      name: input.name,
      price: input.price,
      maxLevel: input.maxLevel,
      minTokenBalance: input.minTokenBalance,
      enabled: input.enabled,
    };
    return prisma.upgradeConfig.upsert({
      where: {
        chainId_upgradeId: {
          chainId: input.chainId,
          upgradeId: input.upgradeId,
        },
      },
      create: {
        chainId: input.chainId,
        upgradeId: input.upgradeId,
        ...data,
      },
      update: data,
    });
  }

  async resolve(
    chainId: number,
    upgradeId: string,
  ): Promise<UpgradeConfigItem | null> {
    const stored = await prisma.upgradeConfig.findUnique({
      where: { chainId_upgradeId: { chainId, upgradeId } },
    });
    const fallback = DEFAULT_UPGRADES.find(
      (item) => item.chainId === chainId && item.upgradeId === upgradeId,
    );
    const item: UpgradeConfigItem | undefined = stored
      ? {
          chainId,
          upgradeId,
          name: stored.name,
          price: stored.price,
          maxLevel: stored.maxLevel,
          minTokenBalance: stored.minTokenBalance,
          enabled: stored.enabled,
        }
      : fallback;
    if (!item || !item.enabled) return null;
    return item;
  }
}

export class BoostCatalogService {
  async list(chainId?: number): Promise<BoostConfigItem[]> {
    const stored = await prisma.boostConfig.findMany({
      where: chainId ? { chainId } : undefined,
    });
    const overrides = new Map(
      stored.map((item) => [`${item.chainId}:${item.boostType}`, item]),
    );
    return DEFAULT_BOOSTS.filter(
      (item) => !chainId || item.chainId === chainId,
    ).map((item) => {
      const override = overrides.get(`${item.chainId}:${item.boostType}`);
      return override
        ? {
            ...item,
            name: override.name,
            price: override.price,
            value: override.value,
            durationSeconds: override.durationSeconds,
            minTokenBalance: override.minTokenBalance,
            enabled: override.enabled,
          }
        : item;
    });
  }

  upsert(input: BoostConfigItem) {
    assertGameplayChain(input.chainId);
    const data = {
      name: input.name,
      price: input.price,
      value: input.value,
      durationSeconds: input.durationSeconds,
      minTokenBalance: input.minTokenBalance,
      enabled: input.enabled,
    };
    return prisma.boostConfig.upsert({
      where: {
        chainId_boostType: {
          chainId: input.chainId,
          boostType: input.boostType,
        },
      },
      create: {
        chainId: input.chainId,
        boostType: input.boostType,
        ...data,
      },
      update: data,
    });
  }

  async resolve(
    chainId: number,
    boostType: string,
  ): Promise<BoostConfigItem | null> {
    const stored = await prisma.boostConfig.findUnique({
      where: { chainId_boostType: { chainId, boostType } },
    });
    const fallback = DEFAULT_BOOSTS.find(
      (item) => item.chainId === chainId && item.boostType === boostType,
    );
    const item: BoostConfigItem | undefined = stored
      ? {
          chainId,
          boostType,
          name: stored.name,
          price: stored.price,
          value: stored.value,
          durationSeconds: stored.durationSeconds,
          minTokenBalance: stored.minTokenBalance,
          enabled: stored.enabled,
        }
      : fallback;
    if (!item || !item.enabled) return null;
    return item;
  }
}

export async function assertTokenRequirement(
  walletAddress: string,
  chainId: number,
  minTokenBalance: string,
): Promise<void> {
  const minimum = Number(minTokenBalance || "0");
  if (!Number.isFinite(minimum) || minimum <= 0) return;

  const chain = getChainConfig(chainId);
  if (!chain?.tokenAddress || !chain.gameplay) {
    throw new AppError(
      503,
      "TOKEN_CONTRACT_NOT_CONFIGURED",
      "Payment token contract is not configured for this network",
    );
  }
  const chainKey = chainId === 1 ? "ethereum" : "bsc";
  let balance: bigint;
  try {
    balance = await getTokenBalance(
      chainKey,
      chain.tokenAddress,
      walletAddress,
    );
  } catch {
    throw new AppError(
      502,
      "TOKEN_BALANCE_CHECK_FAILED",
      "Could not verify token balance",
    );
  }
  if (balance < parseUnits(minTokenBalance, 18)) {
    throw new AppError(
      400,
      "INSUFFICIENT_TOKEN_BALANCE",
      "Wallet does not meet the token holding requirement",
    );
  }
}
