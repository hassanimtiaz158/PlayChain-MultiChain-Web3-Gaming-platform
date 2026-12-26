-- AlterTable
ALTER TABLE "ContractEvent" ADD COLUMN     "blockHash" TEXT,
ADD COLUMN     "confirmations" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'confirmed',
ADD COLUMN     "verified" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "IndexerCheckpoint" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    "lastBlock" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexerCheckpoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndexerRetryQueue" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "lastError" TEXT,
    "payload" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexerRetryQueue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventReconciliation" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    "fromBlock" BIGINT NOT NULL,
    "toBlock" BIGINT NOT NULL,
    "expected" INTEGER NOT NULL,
    "found" INTEGER NOT NULL,
    "missing" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IndexerCheckpoint_chainId_sourceId_key" ON "IndexerCheckpoint"("chainId", "sourceId");

-- CreateIndex
CREATE INDEX "IndexerRetryQueue_status_nextAttemptAt_idx" ON "IndexerRetryQueue"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "IndexerRetryQueue_chainId_txHash_logIndex_key" ON "IndexerRetryQueue"("chainId", "txHash", "logIndex");

-- CreateIndex
CREATE INDEX "EventReconciliation_chainId_sourceId_createdAt_idx" ON "EventReconciliation"("chainId", "sourceId", "createdAt");

-- CreateIndex
CREATE INDEX "ContractEvent_chainId_status_idx" ON "ContractEvent"("chainId", "status");

-- AddForeignKey
ALTER TABLE "IndexerCheckpoint" ADD CONSTRAINT "IndexerCheckpoint_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndexerRetryQueue" ADD CONSTRAINT "IndexerRetryQueue_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventReconciliation" ADD CONSTRAINT "EventReconciliation_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;
