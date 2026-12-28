-- Si el ganador no responde: response rules per raffle, alternate rounds, deadlines and releases.

-- CreateEnum
CREATE TYPE "raffle_response_window" AS ENUM ('during_live', 'after_live');

-- CreateEnum
CREATE TYPE "raffle_release_reason" AS ENUM ('no_response');

-- AlterEnum (the new value is not used in this migration, so it may run in its transaction)
ALTER TYPE "raffle_round_kind" ADD VALUE 'alternate';

-- AlterTable: raffles created before this change keep the defaults (during_live, 10, 0)
ALTER TABLE "raffles"
    ADD COLUMN "response_window" "raffle_response_window" NOT NULL DEFAULT 'during_live',
    ADD COLUMN "response_minutes" INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN "alternates_per_prize" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "raffle_rounds"
    ADD COLUMN "deadline_at" TIMESTAMPTZ,
    ADD COLUMN "responded_at" TIMESTAMPTZ,
    ADD COLUMN "released_at" TIMESTAMPTZ,
    ADD COLUMN "release_reason" "raffle_release_reason";

-- Backfill: existing prize rounds get the default 10 minutes from their spin.
UPDATE "raffle_rounds" SET "deadline_at" = "created_at" + INTERVAL '10 minutes' WHERE "kind" = 'prize';

-- One live winner per prize, now among the holders that were not released.
-- Partial index: Prisma schema cannot express it, so it lives only in migrations.
DROP INDEX "raffle_rounds_one_live_winner_per_prize";
CREATE UNIQUE INDEX "raffle_rounds_one_live_winner_per_prize" ON "raffle_rounds"("prize_id") WHERE "mode" = 'live' AND "kind" = 'prize' AND "voided_at" IS NULL AND "released_at" IS NULL;
