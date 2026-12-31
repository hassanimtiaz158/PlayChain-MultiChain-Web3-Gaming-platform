import { defineChain } from "viem";
import { createConfig, http, injected } from "wagmi";
import { bsc, bscTestnet, mainnet, sepolia } from "wagmi/chains";
import { CHAINS } from "@/app/chain/config";

const isStaging = process.env.NEXT_PUBLIC_STAGING === "true";

const gatelayerMainnet = defineChain({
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

const gatelayerTestnet = defineChain({
  id: 100881,
  name: "GateLayer Testnet",
  nativeCurrency: { name: "GateToken", symbol: "GT", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.NEXT_PUBLIC_GATELAYER_RPC_URL || ""],
    },
  },
  blockExplorers: {
    default: {
      name: "GateScan Testnet",
      url: "https://www.gatescan.org/gatelayer-testnet",
    },
  },
});

const ethereumChain = isStaging ? sepolia : mainnet;
const bscChain = isStaging ? bscTestnet : bsc;
const gatelayerChain = isStaging ? gatelayerTestnet : gatelayerMainnet;
const ethereumRpc =
  process.env.NEXT_PUBLIC_ETHEREUM_RPC_URL ||
  ethereumChain.rpcUrls.default.http[0];
const bscRpc =
  process.env.NEXT_PUBLIC_BSC_RPC_URL || bscChain.rpcUrls.default.http[0];

export const wagmiConfig = createConfig({
  chains: [ethereumChain, bscChain, gatelayerChain],
  connectors: [injected()],
  multiInjectedProviderDiscovery: true,
  transports: {
    [ethereumChain.id]: http(ethereumRpc),
    [bscChain.id]: http(bscRpc),
    [gatelayerChain.id]: http(process.env.NEXT_PUBLIC_GATELAYER_RPC_URL),
  },
  ssr: true,
});
