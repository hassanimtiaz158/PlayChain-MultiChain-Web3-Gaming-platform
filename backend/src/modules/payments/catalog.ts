import type { Abi } from "viem";

export const PAYMENT_KINDS = [
  "energy",
  "package",
  "upgrade",
  "boost",
  "service",
] as const;

export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export type CatalogItem = {
  chainId: number;
  kind: PaymentKind;
  itemId: string;
  price: string;
  bonus: number | null;
  enabled: boolean;
};

export const GAMEPLAY_CHAIN_IDS = [1, 56];

/** Prices are expressed in whole WHITE tokens (18 decimals are applied on chain). */
const BASE_CATALOG: Omit<CatalogItem, "chainId">[] = [
  { kind: "energy", itemId: "basic", price: "0.03", bonus: 25, enabled: true },
  {
    kind: "energy",
    itemId: "popular",
    price: "0.15",
    bonus: 50,
    enabled: true,
  },
  {
    kind: "energy",
    itemId: "premium",
    price: "0.25",
    bonus: 100,
    enabled: true,
  },
  { kind: "package", itemId: "basic", price: "0.03", bonus: 2, enabled: true },
  {
    kind: "package",
    itemId: "popular",
    price: "0.15",
    bonus: 3,
    enabled: true,
  },
  {
    kind: "package",
    itemId: "premium",
    price: "0.25",
    bonus: 5,
    enabled: true,
  },
  { kind: "upgrade", itemId: "1", price: "0.05", bonus: null, enabled: true },
  { kind: "upgrade", itemId: "2", price: "0.1", bonus: null, enabled: true },
  { kind: "upgrade", itemId: "3", price: "0.2", bonus: null, enabled: true },
  { kind: "boost", itemId: "HP", price: "0.02", bonus: 2, enabled: true },
  { kind: "boost", itemId: "Armor", price: "0.02", bonus: 3, enabled: true },
  { kind: "boost", itemId: "Speed", price: "0.02", bonus: 2, enabled: true },
  { kind: "boost", itemId: "Luck", price: "0.02", bonus: 2, enabled: true },
  {
    kind: "service",
    itemId: "game-pass",
    price: "0.01",
    bonus: null,
    enabled: true,
  },
];

export const DEFAULT_CATALOG: CatalogItem[] = GAMEPLAY_CHAIN_IDS.flatMap(
  (chainId) => BASE_CATALOG.map((item) => ({ chainId, ...item })),
);

export const EVENT_BY_KIND: Record<PaymentKind, string> = {
  energy: "Payment",
  package: "Purchase",
  upgrade: "UpgradePurchased",
  boost: "BoostActivated",
  service: "Payment",
};

export const GAME_ECONOMY_EVENT_ABI = [
  {
    type: "event",
    name: "Payment",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Purchase",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "packageId", type: "uint256", indexed: true },
      { name: "price", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "UpgradePurchased",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "upgradeId", type: "uint256", indexed: true },
      { name: "level", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BoostActivated",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "boostId", type: "uint256", indexed: true },
      { name: "until", type: "uint256", indexed: false },
    ],
  },
] as Abi;

export function pricesEqual(a: string, b: string): boolean {
  return Math.abs(Number(a) - Number(b)) < 1e-9;
}
