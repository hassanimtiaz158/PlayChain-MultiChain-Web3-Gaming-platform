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
import { apiPost } from "@/lib/api/client";
import {
  createGameSession,
  endGameSession,
  getGameBoost,
  getGameConfig,
  getPlayerProgress,
  saveSessionProgress,
  startGameSession,
  submitScore,
} from "@/lib/game/api";
import { GAMEPLAY_CHAIN_KEYS } from "@/app/chain/config";
import StatusBanner from "@/app/_components/StatusBanner";

const EMPTY_BOOST = { HP: 0, Armor: 0, Speed: 0, Luck: 0 };
const GAMEPLAY_CHAIN_IDS =
  process.env.NEXT_PUBLIC_STAGING === "true" ? [11155111, 97] : [1, 56];
const PRIMARY_GAMEPLAY_CHAIN_ID = GAMEPLAY_CHAIN_IDS[0];

export default function GamePage() {
  const [messageApi, contextHolder] = message.useMessage();
  const [gameSessionId, setGameSessionId] = useState(null);
  const [isGameActive, setIsGameActive] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [txHash, setTxHash] = useState(null);
  const [gameError, setGameError] = useState(null);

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
    queryFn: () => getGameBoost(address, chainId),
  });

  const { data: gameConfig } = useQuery({
    queryKey: ["game-config", chainId],
    retry: 0,
    queryFn: () => getGameConfig(chainId),
  });

  const { data: progress } = useQuery({
    queryKey: ["progress", address, chainId],
    enabled: !!address,
    retry: 0,
    queryFn: () => getPlayerProgress(address, chainId),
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
    if (isLoaded) {
      sendMessage("MainMenu", "BoostingData", boostingData);
      if (progress) sendMessage("MainMenu", "ProgressData", progress);
      if (gameConfig) sendMessage("MainMenu", "GameConfig", gameConfig);
    }
  }, [isLoaded, boostingData, progress, gameConfig, sendMessage]);

  const handlePlayGame = useCallback(
    async (playGameData) => {
      if (!address) return;
      const chainKey =
        chainId === GAMEPLAY_CHAIN_IDS[0]
          ? "ethereum"
          : chainId === GAMEPLAY_CHAIN_IDS[1]
            ? "bsc"
            : null;
      if (!chainKey || !GAMEPLAY_CHAIN_KEYS.includes(chainKey)) {
        messageApi.error("Unsupported network. Switch to Ethereum or BSC.");
        return;
      }
      try {
        const session = await createGameSession({
          walletAddress: address,
          chainId,
          playGameData,
        });
        await startGameSession(session.id);
        setGameSessionId(session.id);
        setTxHash(session.txHash ?? null);
        setIsGameActive(true);
      } catch (error) {
        setGameError(error);
        messageApi.error(error.message);
      }
    },
    [address, chainId, messageApi],
  );

  const handleGameOver = useCallback(
    async (gameOverData) => {
      if (!isGameActive || !gameSessionId) return;
      try {
        await submitScore({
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
        await endGameSession(gameSessionId);
        setIsGameActive(false);
        setGameSessionId(null);
      } catch (error) {
        setGameError(error);
        messageApi.error(error.message);
      }
    },
    [address, chainId, gameSessionId, isGameActive, messageApi],
  );

  const handlePayment = useCallback(
    async (paymentData) => {
      if (!address) return;
      if (!GAMEPLAY_CHAIN_IDS.includes(chainId)) {
        messageApi.error("Unsupported network. Switch to a gameplay network.");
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
        setGameError(error);
        messageApi.error(error.message);
      }
    },
    [address, chainId, messageApi, sendMessage],
  );

  const handleProgress = useCallback(
    async (progressData) => {
      if (!gameSessionId) return;
      try {
        await saveSessionProgress(gameSessionId, {
          ...(progressData?.level !== undefined
            ? { level: Number(progressData.level) }
            : {}),
          ...(progressData?.energy !== undefined
            ? { energy: Number(progressData.energy) }
            : {}),
        });
      } catch (error) {
        setGameError(error);
        messageApi.error(error.message);
      }
    },
    [gameSessionId, messageApi],
  );

  useEffect(() => {
    addEventListener("ReactPlayGame", handlePlayGame);
    addEventListener("ReactGameOver", handleGameOver);
    addEventListener("ReactPayment", handlePayment);
    addEventListener("ReactProgress", handleProgress);
    return () => {
      removeEventListener("ReactPlayGame", handlePlayGame);
      removeEventListener("ReactGameOver", handleGameOver);
      removeEventListener("ReactPayment", handlePayment);
      removeEventListener("ReactProgress", handleProgress);
    };
  }, [
    addEventListener,
    removeEventListener,
    handlePlayGame,
    handleGameOver,
    handlePayment,
    handleProgress,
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
      {gameError && (
        <div className="p-2">
          <StatusBanner
            tone="error"
            error={gameError}
            onRetry={() => setGameError(null)}
            retryLabel="Dismiss"
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2">
        <NetworkSelector />
        <TokenBalance />
      </div>
      <TransactionStatus hash={txHash} chainId={chainId} />
      {!GAMEPLAY_CHAIN_IDS.includes(chainId) ? (
        <div className="flex h-full flex-col items-center justify-center gap-4">
          <p>Unsupported network. Select a supported gameplay network.</p>
          <button
            className="text-[var(--color-text-brand)]"
            onClick={() => switchChain({ chainId: PRIMARY_GAMEPLAY_CHAIN_ID })}
          >
            Switch to gameplay network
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
