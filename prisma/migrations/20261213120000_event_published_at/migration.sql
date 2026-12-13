-- CreateEnum
CREATE TYPE "cart_item_removal_reason" AS ENUM ('event_unavailable');

-- AlterTable
ALTER TABLE "events" ADD COLUMN "published_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "cart_items" ADD COLUMN "removal_reason" "cart_item_removal_reason",
ADD COLUMN "removal_notice_seen_at" TIMESTAMPTZ;

-- CreateIndex
CREATE INDEX "events_published_at_idx" ON "events"("published_at");

-- Events that are visible today (they have a cover) stay published; the rest become drafts.
UPDATE "events" e
SET "published_at" = e."created_at"
WHERE EXISTS (
  SELECT 1 FROM "event_assets" a WHERE a."event_id" = e."id" AND a."asset_type" = 'cover_image'
);
