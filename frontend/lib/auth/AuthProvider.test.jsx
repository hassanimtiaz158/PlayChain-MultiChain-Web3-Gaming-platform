import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthProvider, { useAuth } from "./AuthProvider";
import { AUTH_EXPIRED_EVENT } from "@/lib/api/client";

const ACCOUNT = "0x1234567890123456789012345678901234567890";
const NEW_ACCOUNT = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";

const state = vi.hoisted(() => ({
  address: "0x1234567890123456789012345678901234567890",
  isConnected: true,
  chainId: 1,
  signMessageAsync: vi.fn(),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  setAuthToken: vi.fn(),
  setAuthIdentity: vi.fn(),
  getAuthToken: vi.fn(),
  getAuthIdentity: vi.fn(),
  clearAuthToken: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useAccount: () => ({
    address: state.address,
    isConnected: state.isConnected,
  }),
  useChainId: () => state.chainId,
  useSignMessage: () => ({ signMessageAsync: state.signMessageAsync }),
}));

vi.mock("@/lib/api/client", () => ({
  AUTH_EXPIRED_EVENT: "playchain:auth-expired",
  apiGet: state.apiGet,
  apiPost: state.apiPost,
  setAuthToken: state.setAuthToken,
  setAuthIdentity: state.setAuthIdentity,
  getAuthToken: state.getAuthToken,
  getAuthIdentity: state.getAuthIdentity,
  clearAuthToken: state.clearAuthToken,
}));

function Status() {
  const { status, error, token, authenticate, logout } = useAuth();
  return (
    <div>
      <span data-testid="auth-status">{status}</span>
      <span data-testid="auth-token">{token ?? ""}</span>
      {error && <span data-testid="auth-error">{error}</span>}
      <button onClick={() => authenticate(state.address, state.chainId)}>
        Sign in
      </button>
      <button onClick={() => logout()}>Log out</button>
    </div>
  );
}

function renderAuth() {
  return render(
    <AuthProvider>
      <Status />
    </AuthProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.address = ACCOUNT;
  state.isConnected = true;
  state.chainId = 1;
  state.getAuthToken.mockReturnValue(null);
  state.getAuthIdentity.mockReturnValue(null);
  state.signMessageAsync.mockResolvedValue("0xsignature");
  state.apiGet.mockResolvedValue({ id: "user-1" });
  state.apiPost.mockImplementation(async (path) => {
    if (path === "/auth/nonce") {
      return {
        nonce: "1:nonce",
        message: `PlayChain authentication\nNonce: 1:nonce`,
      };
    }
    if (path === "/auth/verify") {
      return { token: "jwt-token", user: { id: "user-1" } };
    }
    return { success: true };
  });
});

afterEach(() => cleanup());

describe("Frontend wallet authentication integration", () => {
  it("requests a nonce, signs it, verifies the signature and stores the JWT", async () => {
    renderAuth();

    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "authenticated",
      ),
    );
    expect(state.apiPost).toHaveBeenCalledWith(
      "/auth/nonce",
      { walletAddress: ACCOUNT, chainId: 1 },
      { skipAuthExpired: true },
    );
    expect(state.signMessageAsync).toHaveBeenCalledWith({
      message: expect.stringContaining("PlayChain authentication"),
    });
    expect(state.apiPost).toHaveBeenCalledWith(
      "/auth/verify",
      expect.objectContaining({
        walletAddress: ACCOUNT,
        chainId: 1,
        nonce: "1:nonce",
        signature: "0xsignature",
      }),
      { skipAuthExpired: true },
    );
    expect(state.setAuthToken).toHaveBeenCalledWith("jwt-token");
    expect(state.setAuthIdentity).toHaveBeenCalledWith({
      address: ACCOUNT,
      chainId: 1,
    });
    expect(screen.getByTestId("auth-token").textContent).toBe("jwt-token");
  });

  it("clears the old session and authenticates when the wallet changes", async () => {
    const { rerender } = renderAuth();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "authenticated",
      ),
    );

    state.address = NEW_ACCOUNT;
    rerender(
      <AuthProvider>
        <Status />
      </AuthProvider>,
    );

    await waitFor(() =>
      expect(state.apiPost).toHaveBeenCalledWith(
        "/auth/nonce",
        { walletAddress: NEW_ACCOUNT, chainId: 1 },
        { skipAuthExpired: true },
      ),
    );
    expect(state.clearAuthToken).toHaveBeenCalled();
  });

  it("retries with a fresh nonce on expiry and re-authenticates on 401 events", async () => {
    let verifyCalls = 0;
    state.apiPost.mockImplementation(async (path) => {
      if (path === "/auth/nonce") {
        return {
          nonce: `1:nonce-${verifyCalls}`,
          message: "PlayChain authentication",
        };
      }
      if (path === "/auth/verify") {
        verifyCalls += 1;
        if (verifyCalls === 1) throw new Error("API request failed: 401");
        return { token: "jwt-token", user: { id: "user-1" } };
      }
      return { success: true };
    });

    renderAuth();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "authenticated",
      ),
    );
    expect(verifyCalls).toBe(2);

    await act(async () => {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    });
    await waitFor(() => expect(verifyCalls).toBe(3));
  });

  it("clears authentication when the wallet disconnects", async () => {
    const { rerender } = renderAuth();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "authenticated",
      ),
    );

    state.isConnected = false;
    rerender(
      <AuthProvider>
        <Status />
      </AuthProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "disconnected",
      ),
    );
    expect(state.clearAuthToken).toHaveBeenCalled();
  });
});
