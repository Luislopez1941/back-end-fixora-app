ALTER TABLE "job_proposals" ADD COLUMN IF NOT EXISTS "location_address" TEXT;
ALTER TABLE "job_proposals" ADD COLUMN IF NOT EXISTS "location_lat" DOUBLE PRECISION;
ALTER TABLE "job_proposals" ADD COLUMN IF NOT EXISTS "location_lng" DOUBLE PRECISION;
ALTER TABLE "job_proposals" ADD COLUMN IF NOT EXISTS "location_note" TEXT;
