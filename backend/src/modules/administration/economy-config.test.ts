import { beforeEach, describe, expect, it, vi } from "vitest";
import { EconomyConfigService } from "./economy-config.js";

const spies = vi.hoisted(() => ({
  priceUpsert: vi.fn(),
  rewardUpsert: vi.fn(),
  upgradeUpsert: vi.fn(),
  boostUpsert: vi.fn(),
  findMany: vi.fn().mockResolvedValue([]),
  adminFindUnique: vi.fn(),
  adminUpsert: vi.fn(),
  auditCreate: vi.fn(),
  auditFindMany: vi.fn().mockResolvedValue([]),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    economyPrice: {
      upsert: spies.priceUpsert,
      findMany: spies.findMany,
    },
    rewardRule: {
      upsert: spies.rewardUpsert,
      findMany: spies.findMany,
    },
    upgradeConfig: {
      upsert: spies.upgradeUpsert,
      findMany: spies.findMany,
    },
    boostConfig: {
      upsert: spies.boostUpsert,
      findMany: spies.findMany,
    },
    adminUser: {
      findUnique: spies.adminFindUnique,
      upsert: spies.adminUpsert,
    },
    adminAuditLog: {
      create: spies.auditCreate,
      findMany: spies.auditFindMany,
    },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  spies.priceUpsert.mockImplementation(
    async ({ create }: { create: unknown }) => ({
      id: "price-1",
      ...(create as object),
    }),
  );
  spies.rewardUpsert.mockImplementation(
    async ({ create }: { create: unknown }) => ({
      id: "rule-1",
      ...(create as object),
    }),
  );
  spies.upgradeUpsert.mockImplementation(
    async ({ create }: { create: unknown }) => ({
      id: "upgrade-cfg-1",
      ...(create as object),
    }),
  );
  spies.boostUpsert.mockImplementation(
    async ({ create }: { create: unknown }) => ({
      id: "boost-cfg-1",
      ...(create as object),
    }),
  );
  spies.adminFindUnique.mockResolvedValue({
    id: "admin-1",
    address: "0xadmin",
  });
  spies.adminUpsert.mockResolvedValue({
    id: "system-admin",
    address: "system",
  });
  spies.auditCreate.mockImplementation(async ({ data }: { data: unknown }) => ({
    id: "audit-1",
    ...(data as object),
  }));
});

describe("Economy configuration and audit logging", () => {
  it("updates all economy sections and logs every administrative change", async () => {
    const economy = new EconomyConfigService();
    const actor = { adminAddress: "0xadmin" };

    await economy.updatePrice(
      { chainId: 1, kind: "energy", itemId: "basic", price: "0.04", bonus: 30 },
      actor,
    );
    await economy.updateRewardRule(
      {
        chainId: 1,
        rewardId: "2",
        name: "Silver",
        minScore: 500,
        amount: "6",
      },
      actor,
    );
    await economy.updateUpgradeConfig(
      {
        chainId: 56,
        upgradeId: "1",
        name: "Health Core",
        price: "0.06",
        maxLevel: 6,
        minTokenBalance: "5",
      },
      actor,
    );
    await economy.updateBoostConfig(
      {
        chainId: 56,
        boostType: "HP",
        name: "Health Boost",
        price: "0.03",
        value: "4",
        durationSeconds: 7200,
        minTokenBalance: "20",
      },
      actor,
    );

    expect(spies.auditCreate).toHaveBeenCalledTimes(4);
    expect(
      spies.auditCreate.mock.calls.map(([{ data }]) => data.action),
    ).toEqual([
      "economy.price.update",
      "economy.rewardRule.update",
      "economy.upgradeConfig.update",
      "economy.boostConfig.update",
    ]);
    expect(spies.auditCreate.mock.calls[0][0].data).toMatchObject({
      adminId: "admin-1",
    });
    expect(spies.auditCreate.mock.calls[0][0].data.payload).toContain(
      '"price":"0.04"',
    );
    expect(spies.auditCreate.mock.calls[3][0].data.payload).toContain(
      '"durationSeconds":7200',
    );
  });

  it("records a system actor when no administrator is specified", async () => {
    const economy = new EconomyConfigService();
    await economy.updatePrice({
      chainId: 1,
      kind: "service",
      itemId: "game-pass",
      price: "0.02",
    });

    expect(spies.adminUpsert).toHaveBeenCalledWith({
      where: { address: "system" },
      create: { address: "system", role: "system" },
      update: {},
    });
    expect(spies.auditCreate.mock.calls[0][0].data).toMatchObject({
      adminId: "system-admin",
      action: "economy.price.update",
    });
  });

  it("exposes a chain-specific snapshot and filtered audit logs", async () => {
    const economy = new EconomyConfigService();
    const snapshot = await economy.snapshot(1);
    expect(Object.keys(snapshot)).toEqual([
      "chainId",
      "prices",
      "rewardRules",
      "upgrades",
      "boosts",
    ]);
    expect(snapshot.chainId).toBe(1);

    await economy.listAuditLogs("economy.price.update");
    expect(spies.auditFindMany).toHaveBeenCalledWith({
      where: { action: "economy.price.update" },
      orderBy: { createdAt: "desc" },
    });
  });

  it("rejects configuration updates on unsupported networks", async () => {
    const economy = new EconomyConfigService();
    await expect(
      economy.updatePrice({
        chainId: 10088,
        kind: "energy",
        itemId: "basic",
        price: "0.04",
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_NETWORK" });
    expect(spies.auditCreate).not.toHaveBeenCalled();
  });
});
