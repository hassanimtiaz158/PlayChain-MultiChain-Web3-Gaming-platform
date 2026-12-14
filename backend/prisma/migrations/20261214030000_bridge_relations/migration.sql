-- AlterTable
ALTER TABLE "BridgeTransaction" ADD COLUMN     "destinationChainId" INTEGER,
ADD COLUMN     "sourceChainId" INTEGER;

-- CreateIndex
CREATE INDEX "BridgeTransaction_sourceChainId_destinationChainId_idx" ON "BridgeTransaction"("sourceChainId", "destinationChainId");

-- AddForeignKey
ALTER TABLE "BridgeTransaction" ADD CONSTRAINT "BridgeTransaction_sourceChainId_fkey" FOREIGN KEY ("sourceChainId") REFERENCES "Network"("chainId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BridgeTransaction" ADD CONSTRAINT "BridgeTransaction_destinationChainId_fkey" FOREIGN KEY ("destinationChainId") REFERENCES "Network"("chainId") ON DELETE SET NULL ON UPDATE CASCADE;
