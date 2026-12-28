-- One live winner per prize: at most one non-voided live prize round per prize.
-- Partial index: Prisma schema cannot express it, so it lives only in this migration.
CREATE UNIQUE INDEX "raffle_rounds_one_live_winner_per_prize" ON "raffle_rounds"("prize_id") WHERE "mode" = 'live' AND "kind" = 'prize' AND "voided_at" IS NULL;
