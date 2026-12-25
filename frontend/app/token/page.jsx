import TokenMetadata from "@/app/_components/TokenMetadata";
import TokenBalance from "@/app/_components/TokenBalance";
import TokenTransactions from "@/app/_components/TokenTransactions";
import PurchaseInterface from "@/app/_components/PurchaseInterface";
import RewardInterface from "@/app/_components/RewardInterface";
import UpgradeInterface from "@/app/_components/UpgradeInterface";
import BoostInterface from "@/app/_components/BoostInterface";
import BridgeInterface from "@/app/_components/BridgeInterface";
import NetworkSelector from "@/app/_components/NetworkSelector";
import WalletControls from "@/app/_components/WalletControls";
import NetworkGuard from "@/app/_components/NetworkGuard";
import BalanceGuard from "@/app/_components/BalanceGuard";

export default function TokenPage() {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <h1 className="text-3xl text-[var(--color-text-brand)]">
        PlayChain Token
      </h1>
      <NetworkSelector />
      <WalletControls />
      <NetworkGuard />
      <BalanceGuard />
      <TokenMetadata />
      <TokenBalance />
      <TokenTransactions />
      <PurchaseInterface />
      <RewardInterface />
      <UpgradeInterface />
      <BoostInterface />
      <BridgeInterface />
    </main>
  );
}
