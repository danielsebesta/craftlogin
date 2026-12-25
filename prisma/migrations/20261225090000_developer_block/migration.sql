-- Any verified player can become a developer, so access ends with a block instead of a missing row.
ALTER TABLE "Developer" ADD COLUMN "blockedAt" TIMESTAMPTZ(3);
