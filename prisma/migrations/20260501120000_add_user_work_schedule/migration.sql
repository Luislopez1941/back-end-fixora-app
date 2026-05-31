-- Work schedule (free-form JSON, e.g. time ranges per weekday).
ALTER TABLE "users" ADD COLUMN "work_schedule" JSONB;
