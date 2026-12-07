import { defineChain } from "viem";
import { createConfig, http, injected } from "wagmi";
import { bsc, mainnet } from "wagmi/chains";
import { CHAINS } from "@/app/chain/config";

const gatelayer = defineChain({
  id: CHAINS.gatelayer.id,
  name: CHAINS.gatelayer.name,
  nativeCurrency: { name: "GateToken", symbol: "GT", decimals: 18 },
  rpcUrls: {
    default: {
      http: [
        process.env.NEXT_PUBLIC_GATELAYER_RPC_URL ||
          "https://gatelayer-mainnet.gatenode.cc",
      ],
    },
  },
  blockExplorers: {
    default: {
      name: "GateScan",
      url: "https://www.gatescan.org/gatelayer",
    },
  },
});

const ethereumRpc =
  process.env.NEXT_PUBLIC_ETHEREUM_RPC_URL ||
  "https://ethereum-rpc.publicnode.com";
const bscRpc = process.env.NEXT_PUBLIC_BSC_RPC_URL || "https://bsc.drpc.org";

export const wagmiConfig = createConfig({
  chains: [mainnet, bsc, gatelayer],
  connectors: [injected()],
  multiInjectedProviderDiscovery: true,
  transports: {
    [mainnet.id]: http(ethereumRpc),
    [bsc.id]: http(bscRpc),
    [gatelayer.id]: http(process.env.NEXT_PUBLIC_GATELAYER_RPC_URL),
  },
  ssr: true,
});
