-- «No hacer nada»: a raffle without a response deadline. Nothing is spun again and no alternates
-- are drawn; the organiser decides afterwards what to do with a prize nobody claims.

-- AlterEnum (the new value is not used in this migration, so it may run in its transaction)
ALTER TYPE "raffle_response_window" ADD VALUE 'manual';
