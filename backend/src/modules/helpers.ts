import { NotFoundError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export function requireFound<T>(value: T | null, message: string): T {
  if (value === null) throw new NotFoundError(message);
  return value;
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
