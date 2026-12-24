-- CreateTable
CREATE TABLE "EconomyPrice" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "price" TEXT NOT NULL,
    "bonus" INTEGER,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EconomyPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GamePayment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "amount" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "nonce" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'verified',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GamePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EconomyPrice_chainId_kind_idx" ON "EconomyPrice"("chainId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "EconomyPrice_chainId_kind_itemId_key" ON "EconomyPrice"("chainId", "kind", "itemId");

-- CreateIndex
CREATE INDEX "GamePayment_userId_chainId_idx" ON "GamePayment"("userId", "chainId");

-- CreateIndex
CREATE INDEX "GamePayment_chainId_kind_idx" ON "GamePayment"("chainId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "GamePayment_chainId_txHash_key" ON "GamePayment"("chainId", "txHash");

-- CreateIndex
CREATE UNIQUE INDEX "GamePayment_userId_chainId_nonce_key" ON "GamePayment"("userId", "chainId", "nonce");

-- AddForeignKey
ALTER TABLE "EconomyPrice" ADD CONSTRAINT "EconomyPrice_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GamePayment" ADD CONSTRAINT "GamePayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GamePayment" ADD CONSTRAINT "GamePayment_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;
