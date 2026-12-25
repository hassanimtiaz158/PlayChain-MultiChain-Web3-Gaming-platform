"use client";

import {
  useAccount,
  useChainId,
  useConnect,
  useConnections,
  useDisconnect,
  useSwitchAccount,
} from "wagmi";
import NetworkSelector from "@/app/_components/NetworkSelector";
import { useAuth } from "@/lib/auth/AuthProvider";

const shortAddress = (value) =>
  value ? `${value.slice(0, 6)}...${value.slice(-4)}` : "";

export default function WalletControls() {
  const { address, isConnected } = useAccount();
  const chainIdFromWallet = useChainId();
  const { connect, connectors, isPending } = useConnect();
  const connections = useConnections();
  const { switchAccount } = useSwitchAccount();
  const { disconnect } = useDisconnect();
  const { status, error, authenticate } = useAuth();

  if (!isConnected || !address) {
    return (
      <div className="flex flex-wrap gap-2">
        {connectors.map((connector) => (
          <button
            key={connector.uid}
            className="text-[var(--color-text-brand)]"
            disabled={isPending}
            onClick={() => connect({ connector })}
          >
            Connect {connector.name}
          </button>
        ))}
      </div>
    );
  }

  const accounts = connections.flatMap((connection) =>
    connection.accounts.map((account) => ({
      connector: connection.connector,
      account,
      key: `${connection.connector.uid}-${account}`,
    })),
  );

  return (
    <div className="flex flex-wrap items-center gap-3">
      <NetworkSelector />
      <select
        aria-label="Active account"
        value={address}
        onChange={(event) => {
          const selected = accounts.find(
            (item) => item.account === event.target.value,
          );
          if (selected) switchAccount({ connector: selected.connector });
        }}
      >
        {accounts.map((item) => (
          <option key={item.key} value={item.account}>
            {shortAddress(item.account)}
          </option>
        ))}
      </select>
      {status === "authenticated" ? (
        <span>Signed in</span>
      ) : status === "error" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>{error ?? "Sign-in failed"}</span>
          <button onClick={() => authenticate(address, chainIdFromWallet)}>
            Sign in
          </button>
        </div>
      ) : null}
      <button onClick={() => disconnect()}>Disconnect</button>
    </div>
  );
}
