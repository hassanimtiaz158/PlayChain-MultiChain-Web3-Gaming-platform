-- AlterTable
ALTER TABLE "GameEvent" ADD COLUMN     "chainId" INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX "GameEvent_chainId_eventType_idx" ON "GameEvent"("chainId", "eventType");

-- AddForeignKey
ALTER TABLE "GameEvent" ADD CONSTRAINT "GameEvent_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Network"("chainId") ON DELETE RESTRICT ON UPDATE CASCADE;
