import type { FastifyRequest } from "fastify";
import { UnauthorizedError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";

export type AuthPayload = {
  sub: string;
  sessionId: string;
  walletAddress: string;
  chainId: number;
};

export async function authenticate(request: FastifyRequest): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    throw new UnauthorizedError("Invalid or expired session");
  }

  const payload = currentUser(request);
  if (
    !payload.sessionId ||
    !payload.walletAddress ||
    !payload.chainId ||
    !payload.sub
  ) {
    throw new UnauthorizedError("Invalid or expired session");
  }

  const session = await prisma.session.findUnique({
    where: { id: payload.sessionId },
  });
  if (
    !session ||
    session.userId !== payload.sub ||
    session.expiresAt.getTime() <= Date.now() ||
    session.walletAddress.toLowerCase() !==
      payload.walletAddress.toLowerCase() ||
    session.chainId !== payload.chainId
  ) {
    throw new UnauthorizedError("Invalid or expired session");
  }
}

export function currentUser(request: FastifyRequest): AuthPayload {
  return request.user as AuthPayload;
}
