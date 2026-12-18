-- AlterTable
ALTER TABLE "GameEvent" ADD COLUMN     "eventKey" TEXT,
ADD COLUMN     "suspicious" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "validated" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "GameEvent_eventKey_key" ON "GameEvent"("eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerScore_gameSessionId_key" ON "PlayerScore"("gameSessionId");
