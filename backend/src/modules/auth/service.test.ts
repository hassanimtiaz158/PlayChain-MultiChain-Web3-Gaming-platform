import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthService, buildAuthMessage } from "./service.js";

const WALLET = "0x1234567890123456789012345678901234567890";
const OTHER_WALLET = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";
const NONCE = "1:test-nonce";

const spies = vi.hoisted(() => ({
  verifyMessage: vi.fn(),
  sessionCreate: vi.fn(),
  sessionFindUnique: vi.fn(),
  sessionUpdate: vi.fn(),
  sessionDeleteMany: vi.fn(),
  sessionFindMany: vi.fn(),
  walletFindUnique: vi.fn(),
  walletFindMany: vi.fn(),
  walletCreate: vi.fn(),
  userFindUnique: vi.fn(),
  userCreate: vi.fn(),
}));

vi.mock("viem", () => ({
  verifyMessage: spies.verifyMessage,
}));

vi.mock("../../config/env.js", () => ({
  env: { AUTH_NONCE_TTL_SECONDS: 300 },
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    session: {
      create: spies.sessionCreate,
      findUnique: spies.sessionFindUnique,
      update: spies.sessionUpdate,
      deleteMany: spies.sessionDeleteMany,
      findMany: spies.sessionFindMany,
    },
    wallet: {
      findUnique: spies.walletFindUnique,
      findMany: spies.walletFindMany,
      create: spies.walletCreate,
    },
    user: {
      findUnique: spies.userFindUnique,
      create: spies.userCreate,
    },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

const baseSession = () => ({
  id: "session-1",
  userId: WALLET,
  walletAddress: WALLET,
  chainId: 1,
  nonce: NONCE,
  consumed: false,
  expiresAt: new Date(Date.now() + 60_000),
});

beforeEach(() => {
  vi.clearAllMocks();
  spies.verifyMessage.mockResolvedValue(true);
  spies.sessionCreate.mockImplementation(
    async ({ data }: { data: object }) => ({
      id: "session-new",
      ...data,
    }),
  );
  spies.sessionFindUnique.mockResolvedValue(baseSession());
  spies.sessionUpdate.mockImplementation(
    async ({ data }: { data: object }) => ({
      ...baseSession(),
      ...data,
    }),
  );
  spies.sessionDeleteMany.mockResolvedValue({ count: 1 });
  spies.sessionFindMany.mockResolvedValue([]);
  spies.walletFindUnique.mockResolvedValue(null);
  spies.walletFindMany.mockResolvedValue([]);
  spies.walletCreate.mockImplementation(async ({ data }: { data: object }) => ({
    id: "wallet-1",
    ...data,
  }));
  spies.userFindUnique.mockResolvedValue({ id: "user-1", status: "active" });
  spies.userCreate.mockResolvedValue({ id: "user-1", status: "active" });
});

describe("AuthService", () => {
  it("creates and persists a chain-scoped nonce and signing message", async () => {
    const service = new AuthService();
    const before = Date.now();
    const result = await service.createNonce(WALLET, 56);

    expect(result.nonce).toMatch(/^56:/);
    expect(result.message).toBe(buildAuthMessage(WALLET, 56, result.nonce));
    expect(result.expiresAt).toBeInstanceOf(Date);
    expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 300_000);
    expect(spies.sessionCreate).toHaveBeenCalledWith({
      data: {
        walletAddress: WALLET,
        chainId: 56,
        nonce: result.nonce,
        expiresAt: result.expiresAt,
      },
    });
  });

  it("rejects unknown, consumed, expired and mismatched challenges", async () => {
    const service = new AuthService();

    spies.sessionFindUnique.mockResolvedValueOnce(null);
    await expect(
      service.verify(WALLET, 1, "1:unknown", "0xsig"),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED", message: "Unknown nonce" });

    spies.sessionFindUnique.mockResolvedValueOnce({
      ...baseSession(),
      consumed: true,
    });
    await expect(
      service.verify(WALLET, 1, NONCE, "0xsig"),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Nonce already used",
    });

    spies.sessionFindUnique.mockResolvedValueOnce({
      ...baseSession(),
      expiresAt: new Date(Date.now() - 1_000),
    });
    await expect(
      service.verify(WALLET, 1, NONCE, "0xsig"),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED", message: "Nonce expired" });

    await expect(
      service.verify(OTHER_WALLET, 1, NONCE, "0xsig"),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Nonce does not match wallet or chain",
    });
    await expect(
      service.verify(WALLET, 56, NONCE, "0xsig"),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Nonce does not match wallet or chain",
    });
    expect(spies.verifyMessage).not.toHaveBeenCalled();
    expect(spies.sessionUpdate).not.toHaveBeenCalled();
  });

  it("rejects invalid or unreadable wallet signatures", async () => {
    const service = new AuthService();

    spies.verifyMessage.mockResolvedValueOnce(false);
    await expect(
      service.verify(WALLET, 1, NONCE, "0xbad"),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Invalid wallet signature",
    });

    spies.verifyMessage.mockRejectedValueOnce(new Error("decode failed"));
    await expect(
      service.verify(WALLET, 1, NONCE, "0xbad"),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Invalid wallet signature",
    });
    expect(spies.sessionUpdate).not.toHaveBeenCalled();
  });

  it("reuses an existing wallet user and consumes the nonce transactionally", async () => {
    const service = new AuthService();
    spies.sessionFindUnique.mockResolvedValueOnce({
      ...baseSession(),
      walletAddress: WALLET.toUpperCase(),
    });
    spies.walletFindMany.mockResolvedValueOnce([
      {
        id: "wallet-1",
        userId: "user-1",
        address: WALLET,
        chainId: 1,
      },
    ]);

    const result = await service.verify(WALLET, 1, NONCE, "0xsig");

    expect(spies.verifyMessage).toHaveBeenCalledWith({
      address: WALLET,
      message: buildAuthMessage(WALLET, 1, NONCE),
      signature: "0xsig",
    });
    expect(spies.walletFindMany).toHaveBeenCalledWith({
      where: { address: { equals: WALLET, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
    });
    expect(spies.userFindUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
    });
    expect(spies.userCreate).not.toHaveBeenCalled();
    expect(spies.walletCreate).not.toHaveBeenCalled();
    expect(spies.sessionUpdate).toHaveBeenCalledWith({
      where: { id: "session-1" },
      data: { userId: "user-1", consumed: true },
    });
    expect(result.user).toMatchObject({ id: "user-1" });
    expect(result.session).toMatchObject({ consumed: true });
  });

  it("creates a user and network wallet for a first-time signer", async () => {
    const service = new AuthService();
    spies.sessionFindUnique.mockResolvedValueOnce({
      ...baseSession(),
      chainId: 56,
      nonce: "56:new-nonce",
    });
    spies.userCreate.mockResolvedValueOnce({
      id: "user-new",
      status: "active",
    });

    const result = await service.verify(WALLET, 56, "56:new-nonce", "0xsig");

    expect(spies.userCreate).toHaveBeenCalledWith({ data: {} });
    expect(spies.walletCreate).toHaveBeenCalledWith({
      data: { userId: "user-new", address: WALLET, chainId: 56 },
    });
    expect(spies.sessionUpdate).toHaveBeenCalledWith({
      where: { id: "session-1" },
      data: { userId: "user-new", consumed: true },
    });
    expect(result.user).toMatchObject({ id: "user-new" });
  });

  it("links the same wallet on a second chain to the existing user", async () => {
    const service = new AuthService();
    spies.sessionFindUnique.mockResolvedValueOnce({
      ...baseSession(),
      chainId: 56,
      nonce: "56:cross-chain",
    });
    spies.walletFindMany.mockResolvedValueOnce([
      {
        id: "wallet-1",
        userId: "user-1",
        address: WALLET.toLowerCase(),
        chainId: 1,
      },
    ]);

    const result = await service.verify(
      WALLET.toUpperCase(),
      56,
      "56:cross-chain",
      "0xsig",
    );

    expect(spies.userCreate).not.toHaveBeenCalled();
    expect(spies.walletCreate).toHaveBeenCalledWith({
      data: { userId: "user-1", address: WALLET.toUpperCase(), chainId: 56 },
    });
    expect(spies.sessionUpdate).toHaveBeenCalledWith({
      where: { id: "session-1" },
      data: { userId: "user-1", consumed: true },
    });
    expect(result.user).toMatchObject({ id: "user-1" });
  });

  it("fails when an existing wallet references a missing user", async () => {
    const service = new AuthService();
    spies.walletFindMany.mockResolvedValueOnce([
      {
        id: "wallet-1",
        userId: "missing-user",
        address: WALLET,
        chainId: 1,
      },
    ]);
    spies.userFindUnique.mockResolvedValueOnce(null);

    await expect(
      service.verify(WALLET, 1, NONCE, "0xsig"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(spies.walletCreate).not.toHaveBeenCalled();
    expect(spies.sessionUpdate).not.toHaveBeenCalled();
  });

  it("reads users and deletes sessions on logout", async () => {
    const service = new AuthService();

    await expect(service.getUser("user-1")).resolves.toMatchObject({
      id: "user-1",
    });
    spies.userFindUnique.mockResolvedValueOnce(null);
    await expect(service.getUser("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await service.logout("session-1");
    expect(spies.sessionDeleteMany).toHaveBeenCalledWith({
      where: { id: "session-1" },
    });
    expect(spies.sessionFindMany).not.toHaveBeenCalled();
  });
});
