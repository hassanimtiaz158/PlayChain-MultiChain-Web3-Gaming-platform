"use client";

import { useCallback, useEffect, useState } from "react";
import { Unity, useUnityContext } from "react-unity-webgl";
import { useAccount, useChainId, useSwitchChain } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { message } from "antd";
import Loading from "@/app/loading";
import WalletControls from "@/app/_components/WalletControls";
import TransactionStatus from "@/app/_components/TransactionStatus";
import NetworkSelector from "@/app/_components/NetworkSelector";
import TokenBalance from "@/app/_components/TokenBalance";
import { apiGet, apiPost } from "@/lib/api/client";
import { GAMEPLAY_CHAIN_KEYS } from "@/app/chain/config";

const EMPTY_BOOST = { HP: 0, Armor: 0, Speed: 0, Luck: 0 };

export default function GamePage() {
  const [messageApi, contextHolder] = message.useMessage();
  const [gameSessionId, setGameSessionId] = useState(null);
  const [isGameActive, setIsGameActive] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [txHash, setTxHash] = useState(null);

  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();

  const {
    unityProvider,
    sendMessage,
    isLoaded,
    addEventListener,
    removeEventListener,
  } = useUnityContext({
    loaderUrl: "/build/Build/build.loader.js",
    dataUrl: "/build/Build/build.data.br",
    frameworkUrl: "/build/Build/build.framework.js.br",
    codeUrl: "/build/Build/build.wasm.br",
    streamingAssetsUrl: "/build/StreamingAssets",
  });

  const { data: boostingData = EMPTY_BOOST, isFetching } = useQuery({
    queryKey: ["boosting", address, chainId],
    enabled: !!address,
    retry: 0,
    queryFn: () => apiGet(`/game/boost?wallet=${address}&chainId=${chainId}`),
  });

  useEffect(() => {
    const checkOrientation = () =>
      setIsPortrait(window.innerHeight > window.innerWidth);
    checkOrientation();
    window.addEventListener("resize", checkOrientation);
    window.addEventListener("orientationchange", checkOrientation);
    return () => {
      window.removeEventListener("resize", checkOrientation);
      window.removeEventListener("orientationchange", checkOrientation);
    };
  }, []);

  useEffect(() => {
    if (isLoaded) sendMessage("MainMenu", "BoostingData", boostingData);
  }, [isLoaded, boostingData, sendMessage]);

  const handlePlayGame = useCallback(
    async (playGameData) => {
      if (!address) return;
      const chainKey =
        chainId === 1 ? "ethereum" : chainId === 56 ? "bsc" : null;
      if (!chainKey || !GAMEPLAY_CHAIN_KEYS.includes(chainKey)) {
        messageApi.error("Unsupported network. Switch to Ethereum or BSC.");
        return;
      }
      try {
        const session = await apiPost("/game/sessions", {
          walletAddress: address,
          chainId,
          playGameData,
        });
        await apiPost(`/game/sessions/${session.id}/start`, {});
        setGameSessionId(session.id);
        setTxHash(session.txHash ?? null);
        setIsGameActive(true);
      } catch (error) {
        messageApi.error(error.message);
      }
    },
    [address, chainId, messageApi],
  );

  const handleGameOver = useCallback(
    async (gameOverData) => {
      if (!isGameActive || !gameSessionId) return;
      try {
        await apiPost("/scores", {
          walletAddress: address,
          chainId,
          sessionId: gameSessionId,
          score: gameOverData?.score ?? gameOverData?.data?.score ?? 0,
          gameOverData,
        });
        try {
          await apiPost("/rewards/process", {
            sessionId: gameSessionId,
            chainId,
          });
        } catch {
          // Reward eligibility is non-blocking for finishing the game.
        }
        setIsGameActive(false);
        setGameSessionId(null);
      } catch (error) {
        messageApi.error(error.message);
      }
    },
    [address, chainId, gameSessionId, isGameActive, messageApi],
  );

  const handlePayment = useCallback(
    async (paymentData) => {
      if (!address) return;
      if (chainId !== 1 && chainId !== 56) {
        messageApi.error("Unsupported network. Switch to Ethereum or BSC.");
        return;
      }
      try {
        const result = await apiPost("/payments/submit", {
          walletAddress: address,
          chainId,
          kind: paymentData?.kind ?? "energy",
          itemId: String(paymentData?.itemId ?? "basic"),
          amount: paymentData?.amount,
          txHash: paymentData?.txHash,
          nonce: Number(paymentData?.nonce),
        });
        setTxHash(result?.transactionHash ?? result?.payment?.txHash ?? null);
        sendMessage("MainMenu", "PaymentVerified", result?.effect ?? {});
        messageApi.success("Payment verified");
      } catch (error) {
        messageApi.error(error.message);
      }
    },
    [address, chainId, messageApi, sendMessage],
  );

  useEffect(() => {
    addEventListener("ReactPlayGame", handlePlayGame);
    addEventListener("ReactGameOver", handleGameOver);
    addEventListener("ReactPayment", handlePayment);
    return () => {
      removeEventListener("ReactPlayGame", handlePlayGame);
      removeEventListener("ReactGameOver", handleGameOver);
      removeEventListener("ReactPayment", handlePayment);
    };
  }, [
    addEventListener,
    removeEventListener,
    handlePlayGame,
    handleGameOver,
    handlePayment,
  ]);

  if (!isConnected || isFetching) {
    return (
      <div className="absolute left-0 top-0 flex h-[100dvh] w-full items-center justify-center">
        {contextHolder}
        {isFetching ? <Loading /> : <WalletControls />}
      </div>
    );
  }

  const enterFullScreen = (event) => {
    const element = event.currentTarget;
    if (element?.requestFullscreen) element.requestFullscreen();
  };

  return (
    <div
      id="game-container"
      className="absolute left-0 top-0 h-[100dvh] w-screen"
      onTouchStart={enterFullScreen}
    >
      {contextHolder}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2">
        <NetworkSelector />
        <TokenBalance />
      </div>
      <TransactionStatus hash={txHash} chainId={chainId} />
      {chainId !== 1 && chainId !== 56 ? (
        <div className="flex h-full flex-col items-center justify-center gap-4">
          <p>Unsupported network. Select Ethereum or BNB Smart Chain.</p>
          <button
            className="text-[var(--color-text-brand)]"
            onClick={() => switchChain({ chainId: 1 })}
          >
            Switch to Ethereum
          </button>
        </div>
      ) : isPortrait ? (
        <div className="flex h-full items-center justify-center p-5 text-center">
          Please turn your device to landscape mode to play.
        </div>
      ) : (
        <div className="relative flex h-full justify-center">
          {!isLoaded && <Loading />}
          <Unity
            unityProvider={unityProvider}
            className="size-full"
            style={{ visibility: isLoaded ? "visible" : "hidden" }}
          />
        </div>
      )}
    </div>
  );
}
