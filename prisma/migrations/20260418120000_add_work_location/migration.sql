-- AlterTable
ALTER TABLE "public"."users" ADD COLUMN     "work_location" JSONB,
ADD COLUMN     "work_location_status" BOOLEAN NOT NULL DEFAULT false;
