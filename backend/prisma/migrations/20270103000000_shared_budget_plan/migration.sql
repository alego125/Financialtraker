CREATE TABLE "SharedBudgetPlan" (
  "partnershipId" TEXT PRIMARY KEY REFERENCES "Partnership"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "budgets" JSONB NOT NULL DEFAULT '[]',
  "exchangeRate" DECIMAL(12,4)
);
