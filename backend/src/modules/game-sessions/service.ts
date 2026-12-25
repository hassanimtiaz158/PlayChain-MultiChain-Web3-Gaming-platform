import { AppError, NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";

const EMPTY_BOOST = { HP: 0, Armor: 0, Speed: 0, Luck: 0 };

export type CreateSessionInput = {
  userId?: string;
  walletAddress?: string;
  chainId: number;
  playGameData?: unknown;
};

export class GameSessionService {
  list() {
    return prisma.gameSession.findMany();
  }

  async create(data: CreateSessionInput) {
    let userId = data.userId;
    let walletId: string | undefined;

    if (data.walletAddress) {
      const wallet = await prisma.wallet.findFirst({
        where: { address: data.walletAddress, chainId: data.chainId },
      });
      if (!wallet) {
        throw new NotFoundError("Wallet is not registered for this network");
      }
      walletId = wallet.id;
      userId = userId ?? wallet.userId;
    }

    if (!userId) {
      throw new AppError(400, "USER_REQUIRED", "A user or wallet is required");
    }

    return prisma.gameSession.create({
      data: { userId, walletId, chainId: data.chainId, status: "created" },
    });
  }

  async findById(id: string) {
    const session = await prisma.gameSession.findUnique({ where: { id } });
    if (!session) throw new NotFoundError("Game session not found");
    return session;
  }

  async start(id: string) {
    const session = await this.findById(id);
    if (session.status !== "created") {
      throw new AppError(
        409,
        "INVALID_SESSION_STATUS",
        "Only a created session can be started",
      );
    }
    return prisma.gameSession.update({
      where: { id },
      data: { status: "active" },
    });
  }

  async end(id: string) {
    const session = await this.findById(id);
    if (!["created", "active"].includes(session.status)) {
      throw new AppError(
        409,
        "INVALID_SESSION_STATUS",
        "Session is already finished",
      );
    }
    return prisma.gameSession.update({
      where: { id },
      data: { status: "completed", endedAt: new Date() },
    });
  }

  async assertActive(id: string) {
    const session = await this.findById(id);
    if (session.status !== "active") {
      throw new AppError(
        409,
        "INVALID_SESSION_STATUS",
        "Game session is not active",
      );
    }
    return session;
  }

  async saveProgress(id: string, data: { level?: number; energy?: number }) {
    const session = await this.findById(id);
    return prisma.playerProgress.upsert({
      where: {
        userId_chainId: { userId: session.userId, chainId: session.chainId },
      },
      create: {
        userId: session.userId,
        chainId: session.chainId,
        level: data.level ?? 1,
        energy: data.energy ?? 0,
      },
      update: {
        ...(data.level !== undefined ? { level: data.level } : {}),
        ...(data.energy !== undefined ? { energy: data.energy } : {}),
      },
    });
  }

  async boost(walletAddress: string, chainId: number) {
    const wallet = await prisma.wallet.findFirst({
      where: { address: walletAddress, chainId },
    });
    if (!wallet) return EMPTY_BOOST;

    const boosts = await prisma.playerBoost.findMany({
      where: { userId: wallet.userId, chainId },
    });
    return boosts.reduce(
      (
        stats: { HP: number; Armor: number; Speed: number; Luck: number },
        boost: { boostType: string; value: string },
      ) => ({
        ...stats,
        [boost.boostType]: Number(boost.value) || 0,
      }),
      { ...EMPTY_BOOST },
    );
  }

  async getProgressByWallet(walletAddress: string, chainId: number) {
    const wallet = await prisma.wallet.findFirst({
      where: { address: walletAddress, chainId },
    });
    const fallback = { chainId, level: 1, energy: 0 };
    if (!wallet) return fallback;

    const progress = await prisma.playerProgress.findUnique({
      where: { userId_chainId: { userId: wallet.userId, chainId } },
    });
    return progress ?? { ...fallback, userId: wallet.userId };
  }

  getProgressBySession(id: string) {
    return this.findById(id).then((session) =>
      prisma.playerProgress.findUnique({
        where: {
          userId_chainId: { userId: session.userId, chainId: session.chainId },
        },
      }),
    );
  }

  guestBoost() {
    return EMPTY_BOOST;
  }
}
