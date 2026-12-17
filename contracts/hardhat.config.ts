import { configVariable, defineConfig } from "hardhat/config";
import hardhatToolboxViem from "@nomicfoundation/hardhat-toolbox-viem";

const privateKey = configVariable("DEPLOYER_PRIVATE_KEY");

export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: {
    version: "0.8.28",
  },
  networks: {
    sepolia: {
      type: "http",
      chainType: "l1",
      url: configVariable("SEPOLIA_RPC_URL"),
      accounts: [privateKey],
    },
    bscTestnet: {
      type: "http",
      chainType: "l1",
      url: configVariable("BSC_TESTNET_RPC_URL"),
      accounts: [privateKey],
    },
    ethereum: {
      type: "http",
      chainType: "l1",
      url: configVariable("ETHEREUM_RPC_URL"),
      accounts: [privateKey],
    },
    bsc: {
      type: "http",
      chainType: "l1",
      url: configVariable("BSC_RPC_URL"),
      accounts: [privateKey],
    },
    gatelayer: {
      type: "http",
      chainType: "l1",
      chainId: 10088,
      url: configVariable("GATELAYER_RPC_URL"),
      accounts: [privateKey],
    },
  },
  chainDescriptors: {
    1: {
      name: "Ethereum Mainnet",
      blockExplorers: {
        etherscan: {
          name: "Etherscan",
          url: "https://etherscan.io",
          apiUrl: "https://api.etherscan.io/v2/api",
        },
      },
    },
    56: {
      name: "BNB Smart Chain Mainnet",
      blockExplorers: {
        etherscan: {
          name: "BscScan",
          url: "https://bscscan.com",
          apiUrl: "https://api.etherscan.io/v2/api",
        },
      },
    },
    10088: {
      name: "GateLayer Mainnet",
      blockExplorers: {
        etherscan: {
          name: "GateScan",
          url: "https://www.gatescan.org/gatelayer",
          apiUrl: "https://www.gatescan.org/gatelayer/api",
        },
      },
    },
  },
  verify: {
    etherscan: {
      apiKey: configVariable("ETHERSCAN_API_KEY"),
    },
  },
});
