-- The photo picked in each spin among those of the ticket: the live screen shows it with the winner.

-- AlterTable
ALTER TABLE "raffle_rounds" ADD COLUMN "photo_id" UUID;

-- AddForeignKey
ALTER TABLE "raffle_rounds" ADD CONSTRAINT "raffle_rounds_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "photos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
