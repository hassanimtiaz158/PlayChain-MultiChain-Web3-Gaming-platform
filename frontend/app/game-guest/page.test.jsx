import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GuestGamePage from "./page";

const BOOST = { HP: 1, Armor: 2, Speed: 3, Luck: 4 };

const state = vi.hoisted(() => ({
  unityConfig: null,
  sendMessage: vi.fn(),
  listeners: {},
  apiGet: vi.fn(),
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

vi.mock("@/lib/api/client", () => ({ apiGet: state.apiGet }));

function renderGuestGame() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <GuestGamePage />
    </QueryClientProvider>,
  );
}

describe("Unity WebGL guest game page (end-to-end integration)", () => {
  beforeEach(() => {
    state.sendMessage.mockClear();
    state.apiGet.mockReset().mockResolvedValue(BOOST);
    state.isLoaded = true;
    for (const key of Object.keys(state.listeners)) delete state.listeners[key];
  });

  afterEach(() => cleanup());

  it("uses the original build paths and pushes boost data into Unity", async () => {
    renderGuestGame();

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

  it("loads guest boost data from the new API", async () => {
    renderGuestGame();

    await waitFor(() => {
      expect(state.apiGet).toHaveBeenCalledWith("/game/boost/guest");
    });
  });

  it("shows a loading spinner while guest boost data is fetched", async () => {
    state.apiGet.mockReturnValue(new Promise(() => {}));
    const { container } = renderGuestGame();

    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
    expect(screen.queryByTestId("unity")).not.toBeInTheDocument();
  });

  it("hides the Unity canvas and shows a loader until the build is ready", async () => {
    state.isLoaded = false;
    const { container } = renderGuestGame();

    await waitFor(() =>
      expect(screen.getByTestId("unity")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("unity")).toHaveAttribute(
      "data-visible",
      "hidden",
    );
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("does not register game-event handlers in guest mode", async () => {
    renderGuestGame();

    await waitFor(() =>
      expect(screen.getByTestId("unity")).toBeInTheDocument(),
    );
    expect(Object.keys(state.listeners)).toHaveLength(0);
  });
});
