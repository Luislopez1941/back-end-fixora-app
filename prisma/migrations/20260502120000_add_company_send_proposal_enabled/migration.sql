-- Company.send_proposal_enabled (schema already had the field; users got it in 20260418130000).
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "send_proposal_enabled" BOOLEAN NOT NULL DEFAULT false;
