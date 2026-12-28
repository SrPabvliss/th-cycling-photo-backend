-- CreateEnum
CREATE TYPE "raffle_ticket_mode" AS ENUM ('per_person', 'per_order', 'per_photo');

-- CreateEnum
CREATE TYPE "raffle_round_mode" AS ENUM ('rehearsal', 'live');

-- CreateEnum
CREATE TYPE "raffle_round_kind" AS ENUM ('elimination', 'prize');

-- CreateEnum
CREATE TYPE "raffle_void_reason" AS ENUM ('accidental', 'not_eligible', 'other');

-- CreateEnum
CREATE TYPE "raffle_prize_status" AS ENUM ('to_contact', 'contacted', 'confirmed', 'delivered', 'undeliverable');

-- CreateTable
CREATE TABLE "raffles" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "scheduled_at" TIMESTAMPTZ NOT NULL,
    "paid_from" DATE NOT NULL,
    "paid_to" DATE NOT NULL,
    "all_events" BOOLEAN NOT NULL DEFAULT true,
    "include_gifted" BOOLEAN NOT NULL DEFAULT false,
    "ticket_mode" "raffle_ticket_mode" NOT NULL DEFAULT 'per_order',
    "live_stage" JSONB,
    "remote_seen_at" TIMESTAMPTZ,
    "frozen_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raffles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raffle_events" (
    "raffle_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,

    CONSTRAINT "raffle_events_pkey" PRIMARY KEY ("raffle_id","event_id")
);

-- CreateTable
CREATE TABLE "raffle_prizes" (
    "id" UUID NOT NULL,
    "raffle_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "photo_url" VARCHAR(500),
    "photo_key" VARCHAR(300),
    "status" "raffle_prize_status" NOT NULL DEFAULT 'to_contact',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raffle_prizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raffle_prize_notes" (
    "id" UUID NOT NULL,
    "prize_id" UUID NOT NULL,
    "text" VARCHAR(1000) NOT NULL,
    "is_status_change" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raffle_prize_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raffle_tickets" (
    "id" UUID NOT NULL,
    "raffle_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "order_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "photo_id" UUID,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "place" VARCHAR(220),
    "event_name" VARCHAR(200) NOT NULL,
    "email" VARCHAR(255),
    "phone" VARCHAR(20),
    "effective_at" TIMESTAMPTZ NOT NULL,
    "is_gifted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "raffle_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raffle_rounds" (
    "id" UUID NOT NULL,
    "raffle_id" UUID NOT NULL,
    "mode" "raffle_round_mode" NOT NULL,
    "seq" INTEGER NOT NULL,
    "kind" "raffle_round_kind" NOT NULL,
    "prize_id" UUID,
    "ticket_number" INTEGER NOT NULL,
    "order_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "place" VARCHAR(220),
    "event_name" VARCHAR(200) NOT NULL,
    "voided_at" TIMESTAMPTZ,
    "void_reason" "raffle_void_reason",
    "void_note" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raffle_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "raffle_events_event_id_idx" ON "raffle_events"("event_id");

-- CreateIndex
CREATE UNIQUE INDEX "raffle_prizes_raffle_id_position_key" ON "raffle_prizes"("raffle_id", "position");

-- CreateIndex
CREATE INDEX "raffle_prize_notes_prize_id_created_at_idx" ON "raffle_prize_notes"("prize_id", "created_at");

-- CreateIndex
CREATE INDEX "raffle_tickets_raffle_id_user_id_idx" ON "raffle_tickets"("raffle_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "raffle_tickets_raffle_id_number_key" ON "raffle_tickets"("raffle_id", "number");

-- CreateIndex
CREATE INDEX "raffle_rounds_raffle_id_mode_idx" ON "raffle_rounds"("raffle_id", "mode");

-- CreateIndex
CREATE UNIQUE INDEX "raffle_rounds_raffle_id_mode_seq_key" ON "raffle_rounds"("raffle_id", "mode", "seq");

-- AddForeignKey
ALTER TABLE "raffle_events" ADD CONSTRAINT "raffle_events_raffle_id_fkey" FOREIGN KEY ("raffle_id") REFERENCES "raffles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raffle_events" ADD CONSTRAINT "raffle_events_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raffle_prizes" ADD CONSTRAINT "raffle_prizes_raffle_id_fkey" FOREIGN KEY ("raffle_id") REFERENCES "raffles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raffle_prize_notes" ADD CONSTRAINT "raffle_prize_notes_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "raffle_prizes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raffle_tickets" ADD CONSTRAINT "raffle_tickets_raffle_id_fkey" FOREIGN KEY ("raffle_id") REFERENCES "raffles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raffle_rounds" ADD CONSTRAINT "raffle_rounds_raffle_id_fkey" FOREIGN KEY ("raffle_id") REFERENCES "raffles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raffle_rounds" ADD CONSTRAINT "raffle_rounds_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "raffle_prizes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

