-- CreateTable
CREATE TABLE "TransactionHistory" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "txHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "walletAddress" TEXT,
    "contractAddress" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "blockNumber" BIGINT,
    "blockHash" TEXT,
    "confirmations" INTEGER NOT NULL DEFAULT 0,
    "eventName" TEXT,
    "userId" TEXT,
    "gameSessionId" TEXT,
    "gameOperation" TEXT,
    "metadata" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransactionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TransactionHistory_userId_chainId_occurredAt_idx" ON "TransactionHistory"("userId", "chainId", "occurredAt");

-- CreateIndex
CREATE INDEX "TransactionHistory_walletAddress_chainId_idx" ON "TransactionHistory"("walletAddress", "chainId");

-- CreateIndex
CREATE INDEX "TransactionHistory_chainId_status_idx" ON "TransactionHistory"("chainId", "status");

-- CreateIndex
CREATE INDEX "TransactionHistory_gameSessionId_idx" ON "TransactionHistory"("gameSessionId");

-- CreateIndex
CREATE INDEX "TransactionHistory_type_status_idx" ON "TransactionHistory"("type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TransactionHistory_chainId_txHash_logIndex_key" ON "TransactionHistory"("chainId", "txHash", "logIndex");

-- AddForeignKey
ALTER TABLE "TransactionHistory" ADD CONSTRAINT "TransactionHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionHistory" ADD CONSTRAINT "TransactionHistory_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionHistory" ADD CONSTRAINT "TransactionHistory_gameSessionId_fkey" FOREIGN KEY ("gameSessionId") REFERENCES "GameSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
