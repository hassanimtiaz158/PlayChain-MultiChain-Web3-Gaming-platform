import { BRIDGE_STATUSES } from "../../blockchain/bridge-config.js";
import { AppError } from "../../lib/errors.js";

export type BridgeStatus = (typeof BRIDGE_STATUSES)[number];

const ALLOWED: Record<BridgeStatus, readonly BridgeStatus[]> = {
  CREATED: ["SOURCE_PENDING", "FAILED"],
  SOURCE_PENDING: ["SOURCE_CONFIRMED", "FAILED", "RETRY_REQUIRED"],
  SOURCE_CONFIRMED: ["MESSAGE_PENDING", "FAILED", "RETRY_REQUIRED"],
  MESSAGE_PENDING: ["DESTINATION_PENDING", "FAILED", "RETRY_REQUIRED"],
  DESTINATION_PENDING: ["COMPLETED", "FAILED", "RETRY_REQUIRED"],
  COMPLETED: [],
  FAILED: [
    "SOURCE_PENDING",
    "MESSAGE_PENDING",
    "DESTINATION_PENDING",
    "RETRY_REQUIRED",
    "REFUND_PENDING",
  ],
  RETRY_REQUIRED: [
    "SOURCE_PENDING",
    "MESSAGE_PENDING",
    "DESTINATION_PENDING",
    "REFUND_PENDING",
  ],
  REFUND_PENDING: ["REFUNDED", "FAILED"],
  REFUNDED: [],
};

export function isBridgeStatus(value: unknown): value is BridgeStatus {
  return (
    typeof value === "string" &&
    (BRIDGE_STATUSES as readonly string[]).includes(value)
  );
}

export function assertBridgeStatus(value: unknown): BridgeStatus {
  if (!isBridgeStatus(value)) {
    throw new AppError(400, "INVALID_STATUS", "Unknown bridge status");
  }
  return value;
}

export function canTransition(from: BridgeStatus, to: BridgeStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function assertTransition(from: BridgeStatus, to: BridgeStatus): void {
  if (!canTransition(from, to)) {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      `Cannot transition from ${from} to ${to}`,
    );
  }
}
