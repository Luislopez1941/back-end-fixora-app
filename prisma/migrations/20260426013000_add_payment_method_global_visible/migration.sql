ALTER TABLE "payment_method_types"
  ADD COLUMN IF NOT EXISTS "is_global_visible" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "payment_method_types_is_global_visible_is_active_idx"
  ON "payment_method_types" ("is_global_visible", "is_active");
