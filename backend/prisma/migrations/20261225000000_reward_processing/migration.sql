-- AlterTable
ALTER TABLE "RewardRecord" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "claimedAt" TIMESTAMP(3),
ADD COLUMN     "gameSessionId" TEXT,
ADD COLUMN     "nonce" INTEGER,
ADD COLUMN     "rewardId" TEXT;

-- CreateTable
CREATE TABLE "RewardRule" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "rewardId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minScore" INTEGER NOT NULL,
    "amount" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RewardRule_chainId_enabled_idx" ON "RewardRule"("chainId", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRule_chainId_rewardId_key" ON "RewardRule"("chainId", "rewardId");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRule_chainId_minScore_key" ON "RewardRule"("chainId", "minScore");

-- CreateIndex
CREATE INDEX "RewardRecord_chainId_status_idx" ON "RewardRecord"("chainId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRecord_gameSessionId_key" ON "RewardRecord"("gameSessionId");

-- AddForeignKey
ALTER TABLE "RewardRecord" ADD CONSTRAINT "RewardRecord_gameSessionId_fkey" FOREIGN KEY ("gameSessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRule" ADD CONSTRAINT "RewardRule_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;
