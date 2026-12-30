import { randomUUID } from "node:crypto";
import { verifyMessage } from "viem";
import { env } from "../../config/env.js";
import { NotFoundError, UnauthorizedError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";

export const buildAuthMessage = (
  walletAddress: string,
  chainId: number,
  nonce: string,
): string =>
  `PlayChain authentication\nWallet: ${walletAddress}\nChain: ${chainId}\nNonce: ${nonce}`;

export class AuthService {
  async createNonce(walletAddress: string, chainId: number) {
    const nonce = `${chainId}:${randomUUID()}`;
    const expiresAt = new Date(Date.now() + env.AUTH_NONCE_TTL_SECONDS * 1000);

    const session = await prisma.session.create({
      data: {
        walletAddress,
        chainId,
        nonce,
        expiresAt,
      },
    });

    return {
      nonce,
      message: buildAuthMessage(walletAddress, chainId, nonce),
      expiresAt: session.expiresAt,
    };
  }

  async verify(
    walletAddress: string,
    chainId: number,
    nonce: string,
    signature: string,
  ) {
    const session = await prisma.session.findUnique({ where: { nonce } });
    if (!session) throw new UnauthorizedError("Unknown nonce");
    if (session.consumed) throw new UnauthorizedError("Nonce already used");
    if (session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedError("Nonce expired");
    }
    if (
      session.walletAddress.toLowerCase() !== walletAddress.toLowerCase() ||
      session.chainId !== chainId
    ) {
      throw new UnauthorizedError("Nonce does not match wallet or chain");
    }

    const message = buildAuthMessage(walletAddress, chainId, nonce);
    const valid = await verifyMessage({
      address: walletAddress as `0x${string}`,
      message,
      signature: signature as `0x${string}`,
    }).catch(() => false);
    if (!valid) throw new UnauthorizedError("Invalid wallet signature");

    return prisma.$transaction(async (tx) => {
      // Match wallets case-insensitively so the same address on another chain
      // links to the existing user instead of creating a duplicate account.
      const existingWallets = await tx.wallet.findMany({
        where: { address: { equals: walletAddress, mode: "insensitive" } },
        orderBy: { createdAt: "asc" },
      });
      const wallet = existingWallets.find((item) => item.chainId === chainId);

      let user;
      if (wallet) {
        const existing = await tx.user.findUnique({
          where: { id: wallet.userId },
        });
        if (!existing) throw new NotFoundError("User not found");
        user = existing;
      } else if (existingWallets[0]) {
        const existing = await tx.user.findUnique({
          where: { id: existingWallets[0].userId },
        });
        if (!existing) throw new NotFoundError("User not found");
        user = existing;
        await tx.wallet.create({
          data: { userId: user.id, address: walletAddress, chainId },
        });
      } else {
        user = await tx.user.create({ data: {} });
        await tx.wallet.create({
          data: { userId: user.id, address: walletAddress, chainId },
        });
      }

      const updated = await tx.session.update({
        where: { id: session.id },
        data: { userId: user.id, consumed: true },
      });

      return { user, session: updated };
    });
  }

  async getUser(id: string) {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundError("User not found");
    return user;
  }

  async logout(sessionId: string) {
    await prisma.session.deleteMany({ where: { id: sessionId } });
  }
}
