import { NotFoundError } from "../lib/errors.js";

export function requireFound<T>(value: T | null, message: string): T {
  if (value === null) throw new NotFoundError(message);
  return value;
}
