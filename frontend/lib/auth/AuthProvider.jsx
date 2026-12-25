"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAccount, useChainId, useSignMessage } from "wagmi";
import {
  AUTH_EXPIRED_EVENT,
  apiGet,
  apiPost,
  clearAuthToken,
  getAuthIdentity,
  getAuthToken,
  setAuthIdentity,
  setAuthToken,
} from "@/lib/api/client";

const AuthContext = createContext({
  token: null,
  user: null,
  status: "disconnected",
  error: null,
  authenticate: async () => null,
  logout: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

function matchesIdentity(identity, address, chainId) {
  return (
    identity &&
    identity.address?.toLowerCase() === address?.toLowerCase() &&
    identity.chainId === chainId
  );
}

export default function AuthProvider({ children }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();

  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("disconnected");
  const [error, setError] = useState(null);
  const inFlight = useRef(null);

  const reset = useCallback(() => {
    clearAuthToken();
    setToken(null);
    setUser(null);
    setStatus("disconnected");
    setError(null);
  }, []);

  const authenticate = useCallback(
    async (walletAddress, networkId) => {
      if (!walletAddress) return null;
      const key = `${walletAddress.toLowerCase()}:${networkId}`;
      if (inFlight.current === key) return null;
      inFlight.current = key;
      setStatus("authenticating");
      setError(null);
      clearAuthToken();

      try {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const challenge = await apiPost(
              "/auth/nonce",
              { walletAddress, chainId: networkId },
              { skipAuthExpired: true },
            );
            const signature = await signMessageAsync({
              message: challenge.message,
            });
            const result = await apiPost(
              "/auth/verify",
              {
                walletAddress,
                chainId: networkId,
                nonce: challenge.nonce,
                signature,
              },
              { skipAuthExpired: true },
            );
            setAuthToken(result.token);
            setAuthIdentity({ address: walletAddress, chainId: networkId });
            setToken(result.token);
            setUser(result.user ?? null);
            setStatus("authenticated");
            return result.token;
          } catch (err) {
            // Retry once when the nonce expired or was already consumed.
            if (attempt === 1 || !String(err?.message).includes("401")) {
              throw err;
            }
          }
        }
        return null;
      } catch (err) {
        setStatus("error");
        setError(err?.message ?? "Wallet authentication failed");
        return null;
      } finally {
        inFlight.current = null;
      }
    },
    [signMessageAsync],
  );

  useEffect(() => {
    if (!isConnected || !address || !chainId) {
      clearAuthToken();
      return undefined;
    }

    const stored = getAuthToken();
    const identity = getAuthIdentity();
    if (stored && matchesIdentity(identity, address, chainId)) {
      let cancelled = false;
      apiGet("/auth/me", { skipAuthExpired: true })
        .then((verified) => {
          if (cancelled) return;
          setToken(stored);
          setUser(verified);
          setStatus("authenticated");
        })
        .catch(() => {
          if (!cancelled) authenticate(address, chainId);
        });
      return () => {
        cancelled = true;
      };
    }

    void Promise.resolve().then(() => authenticate(address, chainId));
    return undefined;
  }, [address, isConnected, chainId, authenticate]);

  useEffect(() => {
    const handleExpired = () => {
      if (isConnected && address && chainId) authenticate(address, chainId);
      else clearAuthToken();
    };
    if (typeof window === "undefined") return undefined;
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, [address, chainId, isConnected, authenticate, reset]);

  const logout = useCallback(async () => {
    if (getAuthToken()) {
      try {
        await apiPost("/auth/logout", {}, { skipAuthExpired: true });
      } catch {
        // Best effort; local session is always cleared.
      }
    }
    reset();
  }, [reset]);

  const active = Boolean(isConnected && address && chainId);
  return (
    <AuthContext.Provider
      value={{
        token: active ? token : null,
        user: active ? user : null,
        status: active ? status : "disconnected",
        error: active ? error : null,
        authenticate,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
