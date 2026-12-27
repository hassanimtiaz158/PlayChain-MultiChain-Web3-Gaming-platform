-- Authentication challenges exist before the wallet is mapped to an authenticated user.
ALTER TABLE "Session" ALTER COLUMN "userId" DROP NOT NULL;