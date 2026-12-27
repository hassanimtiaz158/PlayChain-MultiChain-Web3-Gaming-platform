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

  it("defines exactly one unique route for each ordered chain pair", () => {
    const chains = ["ethereum", "bsc", "gatelayer"] as const;
    const pairs = chains.flatMap((from) =>
      chains.filter((to) => to !== from).map((to) => `${from}->${to}`),
    );
    const configured = BRIDGE_ROUTES.map(
      (route) => `${route.from}->${route.to}`,
    );

    expect(configured).toHaveLength(6);
    expect(new Set(configured).size).toBe(6);
    expect(configured.sort()).toEqual(pairs.sort());
    expect(new Set(BRIDGE_ROUTES.map((route) => route.id)).size).toBe(6);

    for (const route of BRIDGE_ROUTES) {
      expect(getBridgeRoute(route.from, route.to)).toEqual(route);
      expect(getBridgeRoute(route.from, route.from)).toBeNull();
    }
  });

  it("keeps endpoint, messaging and EID configuration distinct and valid", () => {
    const eids = Object.values(LAYERZERO_EIDS);
    expect(new Set(eids).size).toBe(3);
    expect(eids.every((eid) => Number.isInteger(eid) && eid > 0)).toBe(true);

    for (const chain of ["ethereum", "bsc", "gatelayer"] as const) {
      expect(LAYERZERO_ENDPOINTS[chain]).toMatch(/^0x[0-9a-fA-F]{40}$/);
      expect(LAYERZERO_ENDPOINTS[chain]).not.toBe(
        "0x0000000000000000000000000000000000000000",
      );
    }
    expect(LAYERZERO_ENDPOINTS.ethereum.toLowerCase()).not.toBe(
      LAYERZERO_ENDPOINTS.gatelayer.toLowerCase(),
    );
    expect(LAYERZERO_ENDPOINTS.bsc.toLowerCase()).not.toBe(
      LAYERZERO_ENDPOINTS.gatelayer.toLowerCase(),
    );

    const messagingAddresses = Object.values(GATELAYER_MESSAGING);
    expect(
      new Set(messagingAddresses.map((value) => value.toLowerCase())).size,
    ).toBe(messagingAddresses.length);
    for (const value of messagingAddresses) {
      expect(value).toMatch(/^0x[0-9a-fA-F]{40}$/);
    }
  });

  it("does not silently disable bridge security assumptions", () => {
    expect(BRIDGE_SECURITY.requiredDvns).toBeGreaterThanOrEqual(2);
    expect(BRIDGE_SECURITY.confirmations).toBeGreaterThanOrEqual(15);
    expect(BRIDGE_SECURITY.libraryGracePeriod).toBeGreaterThanOrEqual(0);
    expect(BRIDGE_SECURITY.enforcedReceiveGas).toBeGreaterThan(0n);
    expect(BRIDGE_SECURITY.rateLimitsEnabled).toBe(true);
  });
});
