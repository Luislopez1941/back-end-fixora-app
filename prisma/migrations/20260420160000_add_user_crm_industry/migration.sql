-- CreateEnum
CREATE TYPE "IndustryCode" AS ENUM ('beauty', 'mechanic', 'phone_repair', 'health', 'home_services', 'other');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "crm_industry" "IndustryCode";
