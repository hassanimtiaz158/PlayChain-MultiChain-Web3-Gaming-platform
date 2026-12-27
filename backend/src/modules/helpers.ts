import type { FastifyRequest } from "fastify";
import { ForbiddenError, NotFoundError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { currentUser } from "./auth/middleware.js";

export function requireFound<T>(value: T | null, message: string): T {
  if (value === null) throw new NotFoundError(message);
  return value;
}

export function authenticatedUserId(request: FastifyRequest): string {
  return currentUser(request).sub;
}

export function assertAuthenticatedUser(
  userId: string | undefined,
  request: FastifyRequest,
): string {
  const authenticated = authenticatedUserId(request);
  if (userId && userId !== authenticated) {
    throw new ForbiddenError("Cannot act on behalf of another user");
  }
  return userId ?? authenticated;
}

export async function resolveWalletUser(
  walletAddress: string,
  chainId: number,
) {
  const wallet = await prisma.wallet.findFirst({
    where: { address: walletAddress, chainId },
  });
  if (!wallet) {
    throw new NotFoundError("Wallet is not registered for this network");
  }
  return wallet;
}

export async function resolveOwnedWallet(
  walletAddress: string,
  chainId: number,
  request: FastifyRequest,
) {
  const wallet = await resolveWalletUser(walletAddress, chainId);
  if (wallet.userId !== authenticatedUserId(request)) {
    throw new ForbiddenError("Wallet is not owned by the authenticated user");
  }
  return wallet;
}

export async function assertOwnedGameSession(
  sessionId: string,
  request: FastifyRequest,
) {
  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
  });
  if (!session) throw new NotFoundError("Game session not found");
  if (session.userId !== authenticatedUserId(request)) {
    throw new ForbiddenError(
      "Game session is not owned by the authenticated user",
    );
  }
  return session;
}

export async function assertOwnedReward(
  rewardId: string,
  request: FastifyRequest,
) {
  const reward = await prisma.rewardRecord.findUnique({
    where: { id: rewardId },
  });
  if (!reward) throw new NotFoundError("Reward not found");
  if (reward.userId !== authenticatedUserId(request)) {
    throw new ForbiddenError("Reward is not owned by the authenticated user");
  }
  return reward;
}

export async function assertOwnedBridgeTransaction(
  transactionId: string,
  request: FastifyRequest,
) {
  const transaction = await prisma.bridgeTransaction.findUnique({
    where: { id: transactionId },
  });
  if (!transaction) throw new NotFoundError("Bridge transaction not found");
  if (transaction.userId !== authenticatedUserId(request)) {
    throw new ForbiddenError(
      "Bridge transaction is not owned by the authenticated user",
    );
  }
  return transaction;
}
