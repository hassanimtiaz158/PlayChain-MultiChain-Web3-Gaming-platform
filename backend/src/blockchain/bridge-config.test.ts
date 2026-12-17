import { describe, expect, it } from "vitest";
import {
  BRIDGE_ADAPTER_ADDRESSES,
  BRIDGE_EVENTS,
  BRIDGE_ROUTES,
  BRIDGE_SECURITY,
  BRIDGE_STATUSES,
  GATELAYER_MESSAGING,
  LAYERZERO_EIDS,
  LAYERZERO_ENDPOINTS,
  getBridgeRoute,
} from "./bridge-config.js";

describe("Bridge configuration", () => {
  it("uses the official LayerZero endpoint IDs", () => {
    expect(LAYERZERO_EIDS).toEqual({
      ethereum: 30101,
      bsc: 30102,
      gatelayer: 30389,
    });
  });

  it("registers EndpointV2 and message libraries for all chains", () => {
    for (const chain of ["ethereum", "bsc", "gatelayer"] as const) {
      expect(LAYERZERO_ENDPOINTS[chain]).toMatch(/^0x[0-9a-fA-F]{40}$/);
    }
    expect(GATELAYER_MESSAGING.sendUln302).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(GATELAYER_MESSAGING.receiveUln302).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(GATELAYER_MESSAGING.executor).toMatch(/^0x[0-9a-fA-F]{40}$/);
  });

  it("defines all supported routes", () => {
    expect(BRIDGE_ROUTES).toHaveLength(6);
    expect(getBridgeRoute("gatelayer", "ethereum")).toMatchObject({
      id: "gatelayer-to-ethereum",
    });
    expect(getBridgeRoute("bsc", "ethereum")).toMatchObject({
      id: "bsc-to-ethereum",
    });
    expect(getBridgeRoute("ethereum", "ethereum")).toBeNull();
  });

  it("applies conservative security defaults", () => {
    expect(BRIDGE_SECURITY.requiredDvns).toBeGreaterThanOrEqual(2);
    expect(BRIDGE_SECURITY.confirmations).toBeGreaterThanOrEqual(15);
    expect(BRIDGE_SECURITY.rateLimitsEnabled).toBe(true);
  });

  it("tracks bridge statuses and adapter role addresses", () => {
    expect(BRIDGE_STATUSES).toContain("SOURCE_CONFIRMED");
    expect(BRIDGE_STATUSES).toContain("REFUNDED");
    expect(Object.keys(BRIDGE_ADAPTER_ADDRESSES)).toEqual([
      "gatelayer",
      "ethereum",
      "bsc",
    ]);
    expect(BRIDGE_EVENTS.depositLocked).toContain("DepositLocked");
    expect(BRIDGE_EVENTS.tokenMinted).toContain("TokenMinted");
    expect(BRIDGE_EVENTS.returnBurned).toContain("ReturnBurned");
  });
});
