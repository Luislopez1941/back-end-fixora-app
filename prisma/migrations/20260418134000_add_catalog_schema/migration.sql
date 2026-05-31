-- CreateEnum
CREATE TYPE "public"."CatalogDiscountType" AS ENUM ('percentage', 'fixed_amount');

-- CreateEnum
CREATE TYPE "public"."CatalogPromotionScope" AS ENUM ('all_catalog', 'category', 'item');

-- AlterTable
ALTER TABLE "public"."users" ADD COLUMN "catalog_enabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "public"."catalog_categories" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "image_url" TEXT,
    "parent_id" INTEGER,
    "level" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_items" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "category_id" INTEGER NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "main_image_url" TEXT,
    "gallery_images" JSONB,
    "base_price" DECIMAL(10,2),
    "currency" VARCHAR(8) NOT NULL DEFAULT 'MXN',
    "has_variable_price" BOOLEAN NOT NULL DEFAULT false,
    "direct_discount_type" "public"."CatalogDiscountType",
    "direct_discount_value" DECIMAL(10,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_promotions" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "scope" "public"."CatalogPromotionScope" NOT NULL DEFAULT 'all_catalog',
    "category_id" INTEGER,
    "catalog_item_id" INTEGER,
    "discount_type" "public"."CatalogDiscountType" NOT NULL,
    "discount_value" DECIMAL(10,2) NOT NULL,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "max_uses" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_coupons" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "promotion_id" INTEGER,
    "category_id" INTEGER,
    "catalog_item_id" INTEGER,
    "code" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "discount_type" "public"."CatalogDiscountType" NOT NULL,
    "discount_value" DECIMAL(10,2) NOT NULL,
    "minimum_amount" DECIMAL(10,2),
    "maximum_discount" DECIMAL(10,2),
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "max_uses" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "max_uses_per_user" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_coupon_redemptions" (
    "id" SERIAL NOT NULL,
    "coupon_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "reservation_id" INTEGER,
    "amount_discounted" DECIMAL(10,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "catalog_categories_slug_key" ON "public"."catalog_categories"("slug");

-- CreateIndex
CREATE INDEX "catalog_categories_parent_id_idx" ON "public"."catalog_categories"("parent_id");

-- CreateIndex
CREATE INDEX "catalog_categories_slug_idx" ON "public"."catalog_categories"("slug");

-- CreateIndex
CREATE INDEX "catalog_items_user_id_is_active_idx" ON "public"."catalog_items"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_items_category_id_idx" ON "public"."catalog_items"("category_id");

-- CreateIndex
CREATE INDEX "catalog_promotions_user_id_is_active_idx" ON "public"."catalog_promotions"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_promotions_category_id_idx" ON "public"."catalog_promotions"("category_id");

-- CreateIndex
CREATE INDEX "catalog_promotions_catalog_item_id_idx" ON "public"."catalog_promotions"("catalog_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_coupons_code_key" ON "public"."catalog_coupons"("code");

-- CreateIndex
CREATE INDEX "catalog_coupons_code_idx" ON "public"."catalog_coupons"("code");

-- CreateIndex
CREATE INDEX "catalog_coupons_is_active_idx" ON "public"."catalog_coupons"("is_active");

-- CreateIndex
CREATE INDEX "catalog_coupons_promotion_id_idx" ON "public"."catalog_coupons"("promotion_id");

-- CreateIndex
CREATE INDEX "catalog_coupon_redemptions_coupon_id_idx" ON "public"."catalog_coupon_redemptions"("coupon_id");

-- CreateIndex
CREATE INDEX "catalog_coupon_redemptions_user_id_idx" ON "public"."catalog_coupon_redemptions"("user_id");

-- AddForeignKey
ALTER TABLE "public"."catalog_categories" ADD CONSTRAINT "catalog_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."catalog_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_items" ADD CONSTRAINT "catalog_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_items" ADD CONSTRAINT "catalog_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."catalog_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."catalog_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_catalog_item_id_fkey" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupons" ADD CONSTRAINT "catalog_coupons_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupons" ADD CONSTRAINT "catalog_coupons_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "public"."catalog_promotions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupons" ADD CONSTRAINT "catalog_coupons_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."catalog_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupons" ADD CONSTRAINT "catalog_coupons_catalog_item_id_fkey" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupon_redemptions" ADD CONSTRAINT "catalog_coupon_redemptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "public"."catalog_coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupon_redemptions" ADD CONSTRAINT "catalog_coupon_redemptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
