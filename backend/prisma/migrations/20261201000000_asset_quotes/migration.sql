ALTER TABLE "InvestmentAsset"
  ADD COLUMN "quoteSource" TEXT,
  ADD COLUMN "quoteKey" TEXT,
  ADD COLUMN "quoteDivisor" INTEGER,
  ADD COLUMN "quoteCheckedAt" TIMESTAMP(3),
  ADD COLUMN "quoteDate" TEXT;
