import { createServer } from "node:http";
import {
  decodeEventLog,
  encodeAbiParameters,
  encodeEventTopics,
  keccak256,
  parseAbi,
  toHex,
} from "viem";

/**
 * Deterministic local JSON-RPC stub for Phase 12.7 E2E runs.
 *
 * It serves only canned receipts / balances used by the E2E harness; it is not
 * a chain simulator and must never be used as production bridge or payment
 * infrastructure.
 */

export const TOKEN_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

export const GAME_ECONOMY_EVENT_ABI = parseAbi([
  "event Payment(address indexed player, uint256 amount)",
  "event Purchase(address indexed player, uint256 indexed packageId, uint256 price)",
  "event UpgradePurchased(address indexed player, uint256 indexed upgradeId, uint256 level)",
  "event BoostActivated(address indexed player, uint256 indexed boostId, uint256 until)",
  "event Reward(address indexed player, uint256 indexed rewardId, uint256 amount)",
]);

export async function createLocalChain(options = {}) {
  const receipts = new Map(); // `${chainId}:${hash.toLowerCase()}` -> receipt
  const balances = new Map(); // `${chainId}:${token.toLowerCase()}:${wallet.toLowerCase()}` -> bigint
  const allowances = new Map();
  const blockNumbers = new Map([
    [1, 21_000_000n],
    [56, 41_000_000n],
    [10088, 10_000_000n],
  ]);
  let requestCount = 0;

  function key(chainId, hash) {
    return `${chainId}:${String(hash).toLowerCase()}`;
  }
  function balanceKey(chainId, token, wallet) {
    return `${chainId}:${String(token).toLowerCase()}:${String(wallet).toLowerCase()}`;
  }

  function registerReceipt({ txHash, to, eventName, args, blockNumber }) {
    const chainId = options.chainId;
    const abi = GAME_ECONOMY_EVENT_ABI;
    const event = abi.find(
      (item) => item.type === "event" && item.name === eventName,
    );
    if (!event) throw new Error(`Unknown E2E event: ${eventName}`);
    const topics = encodeEventTopics({ abi, eventName, args });
    const nonIndexed = event.inputs.filter((input) => !input.indexed);
    const data =
      nonIndexed.length === 0
        ? "0x"
        : encodeAbiParameters(
            nonIndexed,
            nonIndexed.map((input) => args[input.name]),
          );
    const hashLower = String(txHash).toLowerCase();
    const receipt = {
      transactionHash: hashLower,
      transactionIndex: "0x0",
      blockHash: keccak256(
        toHex(`block:${chainId}:${blockNumber ?? blockNumbers.get(chainId)}`),
      ),
      blockNumber: toHex(blockNumber ?? blockNumbers.get(chainId)),
      from: "0x0000000000000000000000000000000000000001",
      to,
      cumulativeGasUsed: "0x5208",
      gasUsed: "0x5208",
      contractAddress: null,
      logs: [
        {
          address: to,
          topics,
          data,
          blockNumber: toHex(blockNumber ?? blockNumbers.get(chainId)),
          transactionHash: hashLower,
          transactionIndex: "0x0",
          blockHash: keccak256(
            toHex(
              `block:${chainId}:${blockNumber ?? blockNumbers.get(chainId)}`,
            ),
          ),
          logIndex: "0x0",
          removed: false,
        },
      ],
      logsBloom: `0x${"0".repeat(512)}`,
      status: "0x1",
      effectiveGasPrice: "0x1",
      type: "0x2",
    };
    receipts.set(key(chainId, hashLower), receipt);
    return receipt;
  }

  function setBalance({ chainId, token, wallet, balance }) {
    balances.set(balanceKey(chainId, token, wallet), BigInt(balance));
  }

  function setAllowance({ chainId, token, owner, spender, amount }) {
    allowances.set(
      balanceKey(chainId, token, `${owner}:${spender}`),
      BigInt(amount),
    );
  }

  function handle(method, params) {
    requestCount += 1;
    const [p0, p1, p2] = params ?? [];
    switch (method) {
      case "eth_chainId":
        return null; // resolved per-port chain below
      case "eth_blockNumber":
        return toHex(blockNumbers.get(options.chainId));
      case "eth_getTransactionReceipt": {
        const receipt = receipts.get(key(options.chainId, p0));
        return receipt ?? null;
      }
      case "eth_getLogs": {
        const filter = p0 ?? {};
        const addresses = Array.isArray(filter.address)
          ? filter.address
          : filter.address
            ? [filter.address]
            : null;
        const topics = Array.isArray(filter.topics) ? filter.topics : null;
        const fromBlock =
          typeof filter.fromBlock === "string" ? BigInt(filter.fromBlock) : 0n;
        const toBlock =
          typeof filter.toBlock === "string"
            ? BigInt(filter.toBlock)
            : blockNumbers.get(options.chainId);
        const all = [...receipts.values()].flatMap((r) => r.logs);
        return all.filter((log) => {
          if (
            addresses &&
            !addresses.some(
              (a) => String(a).toLowerCase() === log.address.toLowerCase(),
            )
          ) {
            return false;
          }
          const logBlock = BigInt(log.blockNumber);
          if (logBlock < fromBlock || logBlock > toBlock) return false;
          if (topics && topics[0] && topics[0] !== null) {
            const wanted = Array.isArray(topics[0]) ? topics[0] : [topics[0]];
            if (
              !wanted.some(
                (t) =>
                  String(t).toLowerCase() ===
                  String(log.topics[0]).toLowerCase(),
              )
            ) {
              return false;
            }
          }
          return true;
        });
      }
      case "eth_call": {
        const data = String(p0?.data ?? "");
        const to = String(p0?.to ?? "");
        // balanceOf(address) selector = 0x70a08231
        if (data.startsWith("0x70a08231")) {
          const wallet = `0x${data.slice(34, 74)}`;
          const value =
            balances.get(balanceKey(options.chainId, to, wallet)) ?? 0n;
          return toHex(value, { size: 32 });
        }
        // allowance(address,address) selector = 0xdd62ed3e
        if (data.startsWith("0xdd62ed3e")) {
          const owner = `0x${data.slice(34, 74)}`;
          const spender = `0x${data.slice(74, 114)}`;
          const value =
            allowances.get(
              balanceKey(options.chainId, to, `${owner}:${spender}`),
            ) ?? 0n;
          return toHex(value, { size: 32 });
        }
        return toHex(0n, { size: 32 });
      }
      case "eth_getBalance":
        return "0xde0b6b3a7640000";
      case "eth_getCode":
        return "0x60806040";
      case "eth_gasPrice":
        return "0x3b9aca00";
      case "eth_estimateGas":
        return "0x5208";
      case "eth_getBlockByNumber":
        return {
          number: toHex(blockNumbers.get(options.chainId)),
          hash: keccak256(toHex(`block:${options.chainId}`)),
          parentHash: keccak256(toHex(`parent:${options.chainId}`)),
          timestamp: toHex(Math.floor(Date.now() / 1000)),
          gasLimit: "0x1c9c380",
          gasUsed: "0x0",
          transactions: [],
        };
      default:
        return null;
    }
  }

  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "invalid json" }));
        return;
      }
      const respond = (item) => {
        const result =
          item.method === "eth_chainId"
            ? toHex(options.chainId)
            : handle(item.method, item.params);
        return {
          jsonrpc: "2.0",
          id: item.id,
          result,
        };
      };
      const response = Array.isArray(payload)
        ? payload.map(respond)
        : respond(payload);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(response));
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  return {
    rpcUrl: `http://127.0.0.1:${port}`,
    chainId: options.chainId,
    registerReceipt,
    setBalance,
    setAllowance,
    getRequestCount: () => requestCount,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export function decodeReceiptEvent(abi, logs, eventName) {
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({ abi, ...log });
      if (decoded.eventName === eventName) return decoded;
    } catch {
      // Ignore logs that do not match the ABI.
    }
  }
  return null;
}
