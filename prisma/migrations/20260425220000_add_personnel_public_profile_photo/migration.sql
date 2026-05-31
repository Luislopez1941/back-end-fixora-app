ALTER TABLE "reservation_personnel"
  ADD COLUMN IF NOT EXISTS "public_visible" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "profile_photo" TEXT;

CREATE INDEX IF NOT EXISTS "reservation_personnel_public_visible_idx"
  ON "reservation_personnel" ("public_visible");
