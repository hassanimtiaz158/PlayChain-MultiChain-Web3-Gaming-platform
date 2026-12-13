import { prisma } from "../../lib/prisma.js";

const EMPTY_BOOST = { HP: 0, Armor: 0, Speed: 0, Luck: 0 };

export class GameSessionService {
  list() {
    return prisma.gameSession.findMany();
  }

  create(data: { userId: string; chainId: number }) {
    return prisma.gameSession.create({ data });
  }

  findById(id: string) {
    return prisma.gameSession.findUnique({ where: { id } });
  }

  end(id: string) {
    return prisma.gameSession.update({
      where: { id },
      data: { status: "completed", endedAt: new Date() },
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

  guestBoost() {
    return EMPTY_BOOST;
  }
}
