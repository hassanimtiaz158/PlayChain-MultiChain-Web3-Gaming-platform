"use client";

import { WagmiProvider } from "wagmi";
import { wagmiConfig } from "@/lib/wagmi/config";

export default function WagmiProviders({ children }) {
  return <WagmiProvider config={wagmiConfig}>{children}</WagmiProvider>;
}
