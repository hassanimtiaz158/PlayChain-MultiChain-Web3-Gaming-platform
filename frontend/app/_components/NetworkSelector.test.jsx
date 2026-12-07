import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { defineChain } from "viem";
import { createConfig, http, mock, useConnect, WagmiProvider } from "wagmi";
import { bsc, mainnet } from "wagmi/chains";
import NetworkSelector from "./NetworkSelector";

const ACCOUNT = "0x1234567890123456789012345678901234567890";

const gatelayer = defineChain({
  id: 10088,
  name: "GateLayer",
  nativeCurrency: { name: "GateToken", symbol: "GT", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://gatelayer-mainnet.gatenode.cc"] },
  },
});

function ConnectButton() {
  const { connect, connectors, isPending } = useConnect();
  return (
    <button
      disabled={isPending}
      onClick={() => connect({ connector: connectors[0] })}
    >
      Connect
    </button>
  );
}

function renderNetworkSelector(chains = [mainnet, bsc]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const config = createConfig({
    chains,
    connectors: [mock({ accounts: [ACCOUNT] })],
    transports: Object.fromEntries(chains.map((chain) => [chain.id, http()])),
    ssr: false,
  });

  return render(
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ConnectButton />
        <NetworkSelector />
      </QueryClientProvider>
    </WagmiProvider>,
  );
}

async function connectWallet() {
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
}

describe("Network switching (end-to-end)", () => {
  afterEach(() => cleanup());

  it("shows Ethereum as active and disables its button", async () => {
    renderNetworkSelector();
    await connectWallet();

    await waitFor(() => {
      expect(screen.getByText(/Network: Ethereum/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Ethereum" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "BNB Smart Chain" }),
    ).toBeEnabled();
  });

  it("switches from Ethereum to BSC", async () => {
    renderNetworkSelector();
    await connectWallet();
    await waitFor(() => {
      expect(screen.getByText(/Network: Ethereum/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "BNB Smart Chain" }));

    await waitFor(() => {
      expect(screen.getByText(/Network: BNB Smart Chain/i)).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "BNB Smart Chain" }),
    ).toBeDisabled();
  });

  it("switches from BSC back to Ethereum", async () => {
    renderNetworkSelector([bsc, mainnet]);
    await connectWallet();
    await waitFor(() => {
      expect(screen.getByText(/Network: BNB Smart Chain/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Ethereum" }));

    await waitFor(() => {
      expect(screen.getByText(/Network: Ethereum/i)).toBeInTheDocument();
    });
  });

  it("handles an unsupported network and offers a switch", async () => {
    renderNetworkSelector([gatelayer, mainnet, bsc]);
    await connectWallet();

    await waitFor(() => {
      expect(
        screen.getByText(/Unsupported \(chain 10088\)/i),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Switch to a supported network/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ethereum" }));

    await waitFor(() => {
      expect(screen.getByText(/Network: Ethereum/i)).toBeInTheDocument();
    });
  });
});
