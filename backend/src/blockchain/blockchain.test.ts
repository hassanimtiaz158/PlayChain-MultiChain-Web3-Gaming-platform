import { describe, expect, it } from "vitest";
import { CHAIN_CONFIG, getChainConfig } from "./config.js";

describe("Chain-specific configuration", () => {
  it("defines Ethereum, BSC and GateLayer with distinct chain IDs", () => {
    expect(CHAIN_CONFIG.ethereum.id).toBe(1);
    expect(CHAIN_CONFIG.bsc.id).toBe(56);
    expect(CHAIN_CONFIG.gatelayer.id).toBe(10088);
  });

  it("treats GateLayer as token origin only", () => {
    expect(CHAIN_CONFIG.gatelayer.gameplay).toBe(false);
    expect(CHAIN_CONFIG.ethereum.gameplay).toBe(true);
    expect(CHAIN_CONFIG.bsc.gameplay).toBe(true);
  });

  it("resolves chains by id or key", () => {
    expect(getChainConfig(56)?.name).toContain("BNB Smart Chain");
    expect(getChainConfig("gatelayer")?.id).toBe(10088);
    expect(getChainConfig(999)).toBeNull();
  });
});
