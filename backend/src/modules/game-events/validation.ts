import { AppError } from "../../lib/errors.js";

export const ALLOWED_EVENT_TYPES = new Set([
  "ReactPlayGame",
  "ReactGameOver",
  "PlayerAction",
  "BoostApplied",
]);

export const MAX_SCORE = 1_000_000;
export const MAX_SCORE_PER_MINUTE = 10_000;
export const MIN_SESSION_DURATION_MS = 1_000;
export const MAX_PAYLOAD_LENGTH = 8_192;

export function validateEventType(eventType: string): void {
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    throw new AppError(
      400,
      "INVALID_EVENT_TYPE",
      "Unsupported game event type",
    );
  }
}

export function validatePayload(payload: string): void {
  if (payload.length > MAX_PAYLOAD_LENGTH) {
    throw new AppError(
      400,
      "PAYLOAD_TOO_LARGE",
      "Game event payload is too large",
    );
  }
}

export function validateScore(score: number, durationMs: number) {
  if (!Number.isFinite(score) || score < 0 || !Number.isInteger(score)) {
    throw new AppError(
      400,
      "INVALID_SCORE",
      "Score must be a non-negative integer",
    );
  }
  if (score > MAX_SCORE) {
    throw new AppError(400, "INVALID_SCORE", "Score exceeds the maximum");
  }

  const minutes = Math.max(durationMs, MIN_SESSION_DURATION_MS) / 60_000;
  const suspicious = score > MAX_SCORE_PER_MINUTE * minutes;
  return { value: score, suspicious };
}
