/*
  Warnings:

  - The `message_status` column on the `messages` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "public"."MessageStatus" AS ENUM ('sent', 'delivered', 'read', 'failed');

-- AlterTable
ALTER TABLE "public"."messages" ADD COLUMN     "delivered_at" TIMESTAMP(3),
DROP COLUMN "message_status",
ADD COLUMN     "message_status" "public"."MessageStatus" NOT NULL DEFAULT 'sent';
