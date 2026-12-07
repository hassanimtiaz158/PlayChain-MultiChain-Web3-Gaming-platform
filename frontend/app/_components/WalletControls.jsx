"use client";

import {
  useAccount,
  useConnect,
  useConnections,
  useDisconnect,
  useSwitchAccount,
} from "wagmi";
import NetworkSelector from "@/app/_components/NetworkSelector";

const shortAddress = (value) =>
  value ? `${value.slice(0, 6)}...${value.slice(-4)}` : "";

export default function WalletControls() {
  const { address, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const connections = useConnections();
  const { switchAccount } = useSwitchAccount();
  const { disconnect } = useDisconnect();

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
      <button onClick={() => disconnect()}>Disconnect</button>
    </div>
  );
}
