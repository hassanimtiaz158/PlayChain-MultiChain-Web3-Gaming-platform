"use client";

import { useEffect, useState } from "react";
import { Unity, useUnityContext } from "react-unity-webgl";
import { useQuery } from "@tanstack/react-query";
import Loading from "@/app/loading";
import { apiGet } from "@/lib/api/client";

const EMPTY_BOOST = { HP: 0, Armor: 0, Speed: 0, Luck: 0 };

export default function GuestGamePage() {
  const [isPortrait, setIsPortrait] = useState(false);

  const { unityProvider, sendMessage, isLoaded } = useUnityContext({
    loaderUrl: "/build/Build/build.loader.js",
    dataUrl: "/build/Build/build.data.br",
    frameworkUrl: "/build/Build/build.framework.js.br",
    codeUrl: "/build/Build/build.wasm.br",
    streamingAssetsUrl: "/build/StreamingAssets",
  });

  const { data: boostingData = EMPTY_BOOST, isFetching } = useQuery({
    queryKey: ["boosting-guest"],
    retry: 0,
    queryFn: () => apiGet("/game/boost/guest"),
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

  if (isFetching) return <Loading />;

  const enterFullScreen = (event) => {
    const element = event.currentTarget;
    if (element?.requestFullscreen) element.requestFullscreen();
  };

  return (
    <div
      className="absolute left-0 top-0 h-[100dvh] w-screen"
      onTouchStart={enterFullScreen}
    >
      {isPortrait ? (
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
