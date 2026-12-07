// Static env references so Next.js can inline NEXT_PUBLIC_* values at build time.

const WHITE_TOKEN_ADDRESSES = {
  1: process.env.NEXT_PUBLIC_WHITE_TOKEN_ETHEREUM,
  56: process.env.NEXT_PUBLIC_WHITE_TOKEN_BSC,
};

const GAME_CONTRACT_ADDRESSES = {
  1: process.env.NEXT_PUBLIC_GAME_CONTRACT_ETHEREUM,
  56: process.env.NEXT_PUBLIC_GAME_CONTRACT_BSC,
};

export function getTokenAddress(chainId) {
  return WHITE_TOKEN_ADDRESSES[chainId];
}

export function getGameContractAddress(chainId) {
  return GAME_CONTRACT_ADDRESSES[chainId];
}
