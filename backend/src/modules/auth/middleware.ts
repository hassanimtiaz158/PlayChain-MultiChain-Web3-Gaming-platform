import type { FastifyRequest } from "fastify";
import { UnauthorizedError } from "../../lib/errors.js";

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
}

export function currentUser(request: FastifyRequest): AuthPayload {
  return request.user as AuthPayload;
}
