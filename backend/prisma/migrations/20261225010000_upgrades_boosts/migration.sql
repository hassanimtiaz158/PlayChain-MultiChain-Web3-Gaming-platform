-- CreateTable
CREATE TABLE "UpgradeConfig" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "upgradeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" TEXT NOT NULL,
    "maxLevel" INTEGER NOT NULL DEFAULT 10,
    "minTokenBalance" TEXT NOT NULL DEFAULT '0',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UpgradeConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoostConfig" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "boostType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "durationSeconds" INTEGER NOT NULL DEFAULT 3600,
    "minTokenBalance" TEXT NOT NULL DEFAULT '0',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoostConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UpgradeConfig_chainId_enabled_idx" ON "UpgradeConfig"("chainId", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "UpgradeConfig_chainId_upgradeId_key" ON "UpgradeConfig"("chainId", "upgradeId");

-- CreateIndex
CREATE INDEX "BoostConfig_chainId_enabled_idx" ON "BoostConfig"("chainId", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "BoostConfig_chainId_boostType_key" ON "BoostConfig"("chainId", "boostType");

-- AddForeignKey
ALTER TABLE "UpgradeConfig" ADD CONSTRAINT "UpgradeConfig_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoostConfig" ADD CONSTRAINT "BoostConfig_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;
