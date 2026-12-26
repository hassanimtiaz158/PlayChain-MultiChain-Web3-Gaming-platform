import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfig, http, mock, useConnect, WagmiProvider } from "wagmi";
import { bsc, mainnet } from "wagmi/chains";
import GamePage from "./page";

const ACCOUNT = "0x1234567890123456789012345678901234567890";
const BOOST = { HP: 1, Armor: 2, Speed: 3, Luck: 4 };

const state = vi.hoisted(() => ({
  unityConfig: null,
  sendMessage: vi.fn(),
  listeners: {},
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  isLoaded: true,
}));

vi.mock("react-unity-webgl", () => ({
  Unity: (props) => (
    <div
      data-testid="unity"
      data-provider={String(Boolean(props.unityProvider))}
      data-visible={props.style?.visibility}
    />
  ),
  useUnityContext: (config) => {
    state.unityConfig = config;
    return {
      unityProvider: {},
      sendMessage: state.sendMessage,
      isLoaded: state.isLoaded,
      addEventListener: (name, handler) => {
        state.listeners[name] = handler;
      },
      removeEventListener: (name) => {
        delete state.listeners[name];
      },
    };
  },
}));

vi.mock("@/lib/api/client", () => ({
  apiGet: state.apiGet,
  apiPost: state.apiPost,
}));

vi.mock("antd", () => ({
  message: {
    useMessage: () => [{ error: vi.fn(), success: vi.fn() }, null],
  },
}));

function ConnectButton() {
  const { connect, connectors, isPending } = useConnect();
  return (
    <button
      disabled={isPending}
      onClick={() => connect({ connector: connectors[0] })}
    >
      Connect wallet
    </button>
  );
}

function renderGame() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const config = createConfig({
    chains: [mainnet, bsc],
    connectors: [mock({ accounts: [ACCOUNT] })],
    transports: { [mainnet.id]: http(), [bsc.id]: http() },
    ssr: false,
  });

  return render(
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ConnectButton />
        <GamePage />
      </QueryClientProvider>
    </WagmiProvider>,
  );
}

describe("Unity WebGL game page (end-to-end integration)", () => {
  beforeEach(() => {
    state.sendMessage.mockClear();
    state.apiGet.mockReset().mockResolvedValue(BOOST);
    state.apiPost.mockReset().mockResolvedValue({ id: "session-1" });
    state.isLoaded = true;
    for (const key of Object.keys(state.listeners)) delete state.listeners[key];
  });

  afterEach(() => cleanup());

  it("uses the original build paths and pushes boost data into Unity", async () => {
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() =>
      expect(screen.getByTestId("unity")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("unity")).toHaveAttribute(
      "data-visible",
      "visible",
    );
    expect(state.unityConfig).toMatchObject({
      loaderUrl: "/build/Build/build.loader.js",
      dataUrl: "/build/Build/build.data.br",
      frameworkUrl: "/build/Build/build.framework.js.br",
      codeUrl: "/build/Build/build.wasm.br",
      streamingAssetsUrl: "/build/StreamingAssets",
    });
    await waitFor(() => {
      expect(state.sendMessage).toHaveBeenCalledWith(
        "MainMenu",
        "BoostingData",
        BOOST,
      );
    });
  });

  it("registers Unity events and creates a session on ReactPlayGame", async () => {
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => expect(state.listeners.ReactPlayGame).toBeDefined());
    await act(async () => {
      await state.listeners.ReactPlayGame({ started: true });
    });

    expect(state.apiPost).toHaveBeenCalledWith(
      "/game/sessions",
      expect.objectContaining({ walletAddress: ACCOUNT, chainId: 1 }),
    );
  });

  it("submits the score on ReactGameOver using the created session", async () => {
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => expect(state.listeners.ReactPlayGame).toBeDefined());
    await act(async () => {
      await state.listeners.ReactPlayGame({ started: true });
    });
    await act(async () => {
      await state.listeners.ReactGameOver({ score: 42 });
    });

    expect(state.apiPost).toHaveBeenCalledWith(
      "/scores",
      expect.objectContaining({ sessionId: "session-1", chainId: 1 }),
    );
    expect(state.apiPost).toHaveBeenCalledWith(
      "/rewards/process",
      expect.objectContaining({ sessionId: "session-1", chainId: 1 }),
    );
    expect(state.apiPost).toHaveBeenCalledWith(
      "/game/sessions/session-1/end",
      {},
    );
    expect(state.apiGet).toHaveBeenCalledWith(
      `/game/progress?wallet=${ACCOUNT}&chainId=1`,
    );
    expect(state.apiGet).toHaveBeenCalledWith("/game/config?chainId=1");
  });

  it("saves player progress from ReactProgress events", async () => {
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => expect(state.listeners.ReactPlayGame).toBeDefined());
    await act(async () => {
      await state.listeners.ReactPlayGame({ started: true });
    });
    await waitFor(() => expect(state.listeners.ReactProgress).toBeDefined());
    await act(async () => {
      await state.listeners.ReactProgress({ level: 3, energy: 12 });
    });

    expect(state.apiPost).toHaveBeenCalledWith(
      "/game/sessions/session-1/progress",
      { level: 3, energy: 12 },
    );
  });

  it("hides the Unity canvas and shows a loader until the build is ready", async () => {
    state.isLoaded = false;
    const { container } = renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() =>
      expect(screen.getByTestId("unity")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("unity")).toHaveAttribute(
      "data-visible",
      "hidden",
    );
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("displays and dismisses game session errors", async () => {
    state.apiPost
      .mockReset()
      .mockRejectedValueOnce(new Error("API request failed: 500"));
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => expect(state.listeners.ReactPlayGame).toBeDefined());
    await act(async () => {
      await state.listeners.ReactPlayGame({ started: true });
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "API request failed: 500",
    );
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("submits verified token payments from ReactPayment events", async () => {
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet" }));

    await waitFor(() => expect(state.listeners.ReactPayment).toBeDefined());
    await act(async () => {
      await state.listeners.ReactPayment({
        kind: "energy",
        itemId: "basic",
        amount: "0.03",
        txHash: "0xabc123",
        nonce: 1,
      });
    });

    expect(state.apiPost).toHaveBeenCalledWith(
      "/payments/submit",
      expect.objectContaining({
        walletAddress: ACCOUNT,
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        amount: "0.03",
        txHash: "0xabc123",
        nonce: 1,
      }),
    );
    expect(state.sendMessage).toHaveBeenCalledWith(
      "MainMenu",
      "PaymentVerified",
      {},
    );
  });
});
