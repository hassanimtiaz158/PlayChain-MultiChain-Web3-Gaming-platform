import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createConfig, http, mock, WagmiProvider } from "wagmi";
import { bsc, mainnet } from "wagmi/chains";
import WalletControls from "./WalletControls";

const ACCOUNT = "0x1234567890123456789012345678901234567890";

function renderWalletControls(chains = [mainnet, bsc]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const config = createConfig({
    chains,
    connectors: [mock({ accounts: [ACCOUNT] })],
    transports: {
      [mainnet.id]: http(),
      [bsc.id]: http(),
    },
    ssr: false,
  });

  return render(
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <WalletControls />
      </QueryClientProvider>
    </WagmiProvider>,
  );
}

describe("Ethereum wallet connection (end-to-end UI)", () => {
  afterEach(() => cleanup());

  it("connects a wallet and shows the Ethereum network", async () => {
    renderWalletControls();

    fireEvent.click(screen.getByRole("button", { name: /connect/i }));

    await waitFor(() => {
      expect(screen.getByText(/0x1234\.\.\.7890/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Network: Ethereum/i)).toBeInTheDocument();
  });

  it("switches from Ethereum to BSC", async () => {
    renderWalletControls();

    fireEvent.click(screen.getByRole("button", { name: /connect/i }));
    await waitFor(() => {
      expect(screen.getByText(/Network: Ethereum/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "BNB Smart Chain" }));

    await waitFor(() => {
      expect(screen.getByText(/Network: BNB Smart Chain/i)).toBeInTheDocument();
    });
  });

  it("connects a wallet on BSC and shows BNB Smart Chain", async () => {
    renderWalletControls([bsc, mainnet]);

    fireEvent.click(screen.getByRole("button", { name: /connect/i }));

    await waitFor(() => {
      expect(screen.getByText(/0x1234\.\.\.7890/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Network: BNB Smart Chain/i)).toBeInTheDocument();
  });

  it("switches from BSC to Ethereum", async () => {
    renderWalletControls([bsc, mainnet]);

    fireEvent.click(screen.getByRole("button", { name: /connect/i }));
    await waitFor(() => {
      expect(screen.getByText(/Network: BNB Smart Chain/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Ethereum" }));

    await waitFor(() => {
      expect(screen.getByText(/Network: Ethereum/i)).toBeInTheDocument();
    });
  });

  it("disconnects the wallet", async () => {
    renderWalletControls();

    fireEvent.click(screen.getByRole("button", { name: /connect/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /disconnect/i }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /disconnect/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /connect/i }),
      ).toBeInTheDocument();
    });
  });
});
