// Static env references so Next.js can inline NEXT_PUBLIC_* values at build time.
import { CHAINS } from "@/app/chain/config";

const WHITE_TOKEN_ADDRESSES = {
  [CHAINS.ethereum.id]: process.env.NEXT_PUBLIC_WHITE_TOKEN_ETHEREUM,
  [CHAINS.bsc.id]: process.env.NEXT_PUBLIC_WHITE_TOKEN_BSC,
};

const GAME_CONTRACT_ADDRESSES = {
  [CHAINS.ethereum.id]: process.env.NEXT_PUBLIC_GAME_CONTRACT_ETHEREUM,
  [CHAINS.bsc.id]: process.env.NEXT_PUBLIC_GAME_CONTRACT_BSC,
};

export function getTokenAddress(chainId) {
  return WHITE_TOKEN_ADDRESSES[chainId];
}

export function getGameContractAddress(chainId) {
  return GAME_CONTRACT_ADDRESSES[chainId];
}
