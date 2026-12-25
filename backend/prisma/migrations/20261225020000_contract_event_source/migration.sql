-- AlterTable
ALTER TABLE "ContractEvent" ADD COLUMN     "address" TEXT,
ADD COLUMN     "blockNumber" BIGINT;

-- CreateIndex
CREATE INDEX "ContractEvent_chainId_address_eventName_idx" ON "ContractEvent"("chainId", "address", "eventName");
