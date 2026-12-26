-- Existing matches become due on the first scheduled attempt.
ALTER TABLE "Match" ADD COLUMN "nextDeliveryAt" TIMESTAMPTZ(3);
