-- CreateEnum
CREATE TYPE "public"."UserType" AS ENUM ('client', 'worker');

-- CreateEnum
CREATE TYPE "public"."JobUrgency" AS ENUM ('normal', 'urgent');

-- CreateEnum
CREATE TYPE "public"."JobStatus" AS ENUM ('open', 'active', 'in_progress', 'completed', 'cancelled', 'canceled', 'accepted', 'finished_work', 'completed_work', 'payment_completed', 'confirmed_payment', 'payment_pending', 'payment_failed', 'payment_refunded', 'payment_expired', 'payment_cancelled');

-- CreateEnum
CREATE TYPE "public"."ChatType" AS ENUM ('private', 'group');

-- CreateEnum
CREATE TYPE "public"."MessageType" AS ENUM ('normal', 'proposal');

-- CreateEnum
CREATE TYPE "public"."MessageStatus" AS ENUM ('sent', 'delivered', 'read', 'failed');

-- CreateEnum
CREATE TYPE "public"."ProposalStatus" AS ENUM ('active', 'accepted', 'canceled');

-- CreateEnum
CREATE TYPE "public"."ReservationStatus" AS ENUM ('pending', 'confirmed', 'in_progress', 'finished_work', 'completed_work', 'payment_pending', 'payment_completed', 'cancelled', 'completed', 'rejected', 'no_show', 'service_failed');

-- CreateEnum
CREATE TYPE "public"."SaleStatus" AS ENUM ('draft', 'pending', 'paid', 'cancelled', 'refunded');

-- CreateEnum
CREATE TYPE "public"."WorkExtraPurchaser" AS ENUM ('provider', 'client');

-- CreateEnum
CREATE TYPE "public"."WorkExtraSourceType" AS ENUM ('job', 'reservation', 'proposal');

-- CreateEnum
CREATE TYPE "public"."InvoiceFiscalStatus" AS ENUM ('draft', 'issued', 'cancelled');

-- CreateEnum
CREATE TYPE "public"."NotificationType" AS ENUM ('proposal_received', 'proposal_accepted', 'proposal_rejected', 'proposal_cancelled', 'proposal_updated', 'job_assigned', 'job_completed', 'job_cancelled', 'message_received', 'reservation_created', 'reservation_confirmed', 'reservation_cancelled', 'review_received', 'appointment_confirmed', 'appointment_cancelled', 'payment_received', 'payment_failed', 'service_completed', 'system');

-- CreateEnum
CREATE TYPE "public"."CatalogDiscountType" AS ENUM ('percentage', 'fixed_amount');

-- CreateEnum
CREATE TYPE "public"."CatalogPromotionScope" AS ENUM ('all_catalog', 'category', 'item');

-- CreateEnum
CREATE TYPE "public"."CatalogItemType" AS ENUM ('service', 'article');

-- CreateEnum
CREATE TYPE "public"."LoyaltyRewardType" AS ENUM ('free_visit', 'discount_percent', 'discount_fixed');

-- CreateEnum
CREATE TYPE "public"."CompanyType" AS ENUM ('individual', 'business');

-- CreateEnum
CREATE TYPE "public"."CompanyMembershipRole" AS ENUM ('owner', 'admin', 'manager', 'staff');

-- CreateEnum
CREATE TYPE "public"."IndustryCode" AS ENUM ('beauty', 'mechanic', 'phone_repair', 'health', 'home_services', 'retail', 'other');

-- CreateEnum
CREATE TYPE "public"."CrmWidgetType" AS ENUM ('kanban', 'calendar', 'pipeline', 'inbox', 'metrics', 'custom');

-- CreateEnum
CREATE TYPE "public"."WalletBucket" AS ENUM ('promotional', 'withdrawable', 'points');

-- CreateEnum
CREATE TYPE "public"."WalletTransactionKind" AS ENUM ('bonus', 'reward', 'refund', 'admin_adjustment', 'spend', 'expiration');

-- CreateEnum
CREATE TYPE "public"."DiscountFundedBy" AS ENUM ('professional', 'ally', 'platform');

-- CreateTable
CREATE TABLE "public"."users" (
    "id" SERIAL NOT NULL,
    "first_name" VARCHAR(255) NOT NULL,
    "second_name" VARCHAR(255),
    "first_surname" VARCHAR(255) NOT NULL,
    "second_last_name" VARCHAR(255),
    "country" VARCHAR(255),
    "email" VARCHAR(255) NOT NULL,
    "password" VARCHAR(255) NOT NULL,
    "profilePhoto" TEXT,
    "background" TEXT,
    "workPhotos" JSONB,
    "phone" VARCHAR(255) NOT NULL,
    "description" TEXT DEFAULT '',
    "gender" VARCHAR(50),
    "age" INTEGER,
    "professions" JSONB,
    "starts" JSONB,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "send_proposal_enabled" BOOLEAN NOT NULL DEFAULT true,
    "catalog_enabled" BOOLEAN NOT NULL DEFAULT false,
    "calendar" JSONB,
    "calendar_enabled" BOOLEAN NOT NULL DEFAULT false,
    "work_schedule" JSONB,
    "birthdate" TIMESTAMP(3),
    "completed_works" INTEGER NOT NULL DEFAULT 0,
    "paid_jobs" INTEGER NOT NULL DEFAULT 0,
    "finished_works" INTEGER NOT NULL DEFAULT 0,
    "income_month" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_year" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_total" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_month_last" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_year_last" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_total_last" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_month_last_year" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_year_last_year" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "income_total_last_year" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "reviewsCount" INTEGER NOT NULL DEFAULT 0,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "dni" VARCHAR(50),
    "type_user" "public"."UserType",
    "account_type" VARCHAR(120),
    "crm_industry" "public"."IndustryCode",
    "location_address" TEXT,
    "location_lat" DOUBLE PRECISION,
    "location_lng" DOUBLE PRECISION,
    "location_place_id" VARCHAR(255),
    "location_bounds" JSONB,
    "location_street" VARCHAR(255),
    "location_colony" VARCHAR(255),
    "location_city" VARCHAR(255),
    "location_state" VARCHAR(255),
    "location_postal_code" VARCHAR(10),
    "location_country" VARCHAR(255),
    "work_location" JSONB,
    "work_location_status" BOOLEAN NOT NULL DEFAULT false,
    "individual_service_delivery_mode" VARCHAR(100),
    "has_multiple_companies" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."companies" (
    "id" SERIAL NOT NULL,
    "owner_user_id" INTEGER NOT NULL,
    "type" "public"."CompanyType" NOT NULL DEFAULT 'business',
    "industry" "public"."IndustryCode" NOT NULL DEFAULT 'other',
    "legal_name" VARCHAR(255) NOT NULL,
    "trade_name" VARCHAR(255),
    "tax_id" VARCHAR(120),
    "email" VARCHAR(255),
    "phone" VARCHAR(255),
    "description" TEXT,
    "search_tags" TEXT,
    "professions" JSONB,
    "location_address" TEXT,
    "location_lat" DOUBLE PRECISION,
    "location_lng" DOUBLE PRECISION,
    "location_place_id" VARCHAR(255),
    "location_bounds" JSONB,
    "location_street" VARCHAR(255),
    "location_colony" VARCHAR(255),
    "location_city" VARCHAR(255),
    "location_state" VARCHAR(255),
    "location_postal_code" VARCHAR(10),
    "location_country" VARCHAR(255),
    "send_proposal_enabled" BOOLEAN NOT NULL DEFAULT false,
    "calendar" JSONB,
    "calendar_enabled" BOOLEAN NOT NULL DEFAULT false,
    "map_enabled" BOOLEAN NOT NULL DEFAULT false,
    "catalog_enabled" BOOLEAN NOT NULL DEFAULT false,
    "has_multiple_branches" BOOLEAN NOT NULL DEFAULT false,
    "logo_url" TEXT,
    "website_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."company_branches" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "industry_override" "public"."IndustryCode",
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(80),
    "phone" VARCHAR(255),
    "email" VARCHAR(255),
    "address" TEXT,
    "photo_url" TEXT,
    "search_tags" TEXT,
    "professions" JSONB,
    "location_lat" DOUBLE PRECISION,
    "location_lng" DOUBLE PRECISION,
    "location_place_id" VARCHAR(255),
    "location_bounds" JSONB,
    "location_street" VARCHAR(255),
    "location_colony" VARCHAR(255),
    "location_city" VARCHAR(255),
    "location_state" VARCHAR(255),
    "location_postal_code" VARCHAR(10),
    "location_country" VARCHAR(255),
    "is_main" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."user_company_memberships" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "company_id" INTEGER NOT NULL,
    "branch_id" INTEGER,
    "role" "public"."CompanyMembershipRole" NOT NULL DEFAULT 'staff',
    "is_default_company" BOOLEAN NOT NULL DEFAULT false,
    "is_default_branch" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "invited_at" TIMESTAMP(3),
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_company_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."industry_templates" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(120) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "industry" "public"."IndustryCode" NOT NULL,
    "description" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "industry_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."industry_template_views" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "widget_type" "public"."CrmWidgetType" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "industry_template_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."industry_template_fields" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "entity" VARCHAR(120) NOT NULL,
    "field_key" VARCHAR(120) NOT NULL,
    "label" VARCHAR(255) NOT NULL,
    "field_type" VARCHAR(80) NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "options" JSONB,
    "rules" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "industry_template_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."company_template_configs" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "template_id" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "stages" JSONB,
    "form_layout" JSONB,
    "automations" JSONB,
    "appointment_config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_template_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."branch_template_configs" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "template_id" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "stages" JSONB,
    "form_layout" JSONB,
    "automations" JSONB,
    "appointment_config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_template_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."business_hours" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "branch_id" INTEGER,
    "day_of_week" INTEGER NOT NULL,
    "open_time" VARCHAR(5) NOT NULL,
    "close_time" VARCHAR(5) NOT NULL,
    "break_start" VARCHAR(5),
    "break_end" VARCHAR(5),
    "timezone" VARCHAR(120) NOT NULL DEFAULT 'America/Mexico_City',
    "slot_minutes" INTEGER NOT NULL DEFAULT 30,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."jobs" (
    "id" SERIAL NOT NULL,
    "id_user" INTEGER NOT NULL,
    "receiver_id" INTEGER,
    "issuer_id" INTEGER,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "category" VARCHAR(255) NOT NULL,
    "budget" JSONB NOT NULL,
    "location" VARCHAR(255) NOT NULL,
    "urgency" "public"."JobUrgency" NOT NULL DEFAULT 'normal',
    "status" "public"."JobStatus" NOT NULL DEFAULT 'active',
    "professions" JSONB NOT NULL,
    "images" JSONB,
    "is_private" BOOLEAN NOT NULL DEFAULT false,
    "assigned_professional_id" INTEGER,
    "price" VARCHAR(255) NOT NULL,
    "price_range" BOOLEAN NOT NULL DEFAULT false,
    "price_min" DECIMAL(14,2),
    "price_max" DECIMAL(14,2),
    "proposalsCount" INTEGER NOT NULL DEFAULT 0,
    "postedTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "viewsCount" INTEGER NOT NULL DEFAULT 0,
    "requirements" JSONB,
    "timeline" VARCHAR(255),
    "workType" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rating_status_reviwer" BOOLEAN NOT NULL DEFAULT false,
    "rating_status_receiver" BOOLEAN NOT NULL DEFAULT false,
    "review_status_reviewer" BOOLEAN NOT NULL DEFAULT false,
    "review_status_receiver" BOOLEAN NOT NULL DEFAULT false,
    "rating_reviewer" INTEGER,
    "rating_receiver" INTEGER,
    "location_address" TEXT,
    "location_lat" DOUBLE PRECISION,
    "location_lng" DOUBLE PRECISION,
    "location_place_id" VARCHAR(255),
    "location_bounds" JSONB,
    "location_street" VARCHAR(255),
    "location_colony" VARCHAR(255),
    "location_city" VARCHAR(255),
    "location_state" VARCHAR(255),
    "location_postal_code" VARCHAR(10),
    "location_country" VARCHAR(255),

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."professions" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "professions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."chats" (
    "id" SERIAL NOT NULL,
    "chat_type" "public"."ChatType" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuer_id" INTEGER NOT NULL,
    "receiver_id" INTEGER NOT NULL,
    "message_text" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."messages" (
    "id" SERIAL NOT NULL,
    "issuer_id" INTEGER NOT NULL,
    "receiver_id" INTEGER NOT NULL,
    "chat_id" INTEGER NOT NULL,
    "message" TEXT,
    "title" TEXT,
    "type_message" "public"."MessageType" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unread_count" INTEGER NOT NULL DEFAULT 0,
    "last_message_sender" TEXT NOT NULL,
    "message_status" "public"."MessageStatus" NOT NULL DEFAULT 'sent',
    "is_online" BOOLEAN NOT NULL DEFAULT true,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."JobProposal" (
    "id" SERIAL NOT NULL,
    "message_id" INTEGER NOT NULL,
    "job_id" INTEGER,
    "user_id" INTEGER NOT NULL,
    "issuer_id" INTEGER NOT NULL,
    "receiver_id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "images" JSONB,
    "status" "public"."ProposalStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "price_total" INTEGER,
    "currency" VARCHAR(3) DEFAULT 'MXN',
    "location_address" TEXT,
    "location_lat" DOUBLE PRECISION,
    "location_lng" DOUBLE PRECISION,
    "last_editor_id" INTEGER,

    CONSTRAINT "JobProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."reviews" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "user_review_id" INTEGER,
    "comment" TEXT,
    "job_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."locations" (
    "id" SERIAL NOT NULL,
    "id_location" INTEGER NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(50) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."reservations" (
    "id" SERIAL NOT NULL,
    "issuer_id" INTEGER NOT NULL,
    "receiver_id" INTEGER NOT NULL,
    "personnel_id" INTEGER,
    "catalog_item_id" INTEGER,
    "selected_item_snapshot" JSONB,
    "payment_method_type_id" INTEGER,
    "payment_currency" VARCHAR(8),
    "payment_snapshot" JSONB,
    "date" TIMESTAMP(3) NOT NULL,
    "start_time" VARCHAR(10) NOT NULL,
    "end_time" VARCHAR(10) NOT NULL,
    "status" "public"."ReservationStatus" NOT NULL DEFAULT 'pending',
    "service_delivery_mode" VARCHAR(100),
    "service_location_snapshot" JSONB,
    "notes" TEXT,
    "attendance_snapshot" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."sales" (
    "id" SERIAL NOT NULL,
    "public_code" VARCHAR(64),
    "customer_user_id" INTEGER NOT NULL,
    "seller_user_id" INTEGER,
    "company_id" INTEGER,
    "branch_id" INTEGER,
    "reservation_id" INTEGER,
    "status" "public"."SaleStatus" NOT NULL DEFAULT 'draft',
    "currency" VARCHAR(8) NOT NULL DEFAULT 'MXN',
    "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discount_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payment_method_type_id" INTEGER,
    "notes" TEXT,
    "metadata" JSONB,
    "paid_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."sale_lines" (
    "id" SERIAL NOT NULL,
    "sale_id" INTEGER NOT NULL,
    "catalog_item_id" INTEGER,
    "line_no" INTEGER NOT NULL DEFAULT 1,
    "title" VARCHAR(500) NOT NULL,
    "item_type" "public"."CatalogItemType",
    "quantity" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "line_subtotal" DECIMAL(12,2) NOT NULL,
    "line_total" DECIMAL(12,2) NOT NULL,
    "item_snapshot" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."work_extra_items" (
    "id" SERIAL NOT NULL,
    "source_type" "public"."WorkExtraSourceType" NOT NULL,
    "job_id" INTEGER,
    "reservation_id" INTEGER,
    "proposal_id" INTEGER,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'MXN',
    "photo_url" TEXT,
    "purchased_by" "public"."WorkExtraPurchaser" NOT NULL DEFAULT 'client',
    "created_by_user_id" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_extra_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."invoices" (
    "id" SERIAL NOT NULL,
    "sale_id" INTEGER NOT NULL,
    "status" "public"."InvoiceFiscalStatus" NOT NULL DEFAULT 'draft',
    "series" VARCHAR(20),
    "folio" VARCHAR(40),
    "external_uuid" VARCHAR(100),
    "issued_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "document_snapshot" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."payment_method_types" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "company_id" INTEGER,
    "branch_id" INTEGER,
    "code" VARCHAR(120) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "is_global_visible" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_method_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."payment_method_type_scope_statuses" (
    "id" SERIAL NOT NULL,
    "payment_method_type_id" INTEGER NOT NULL,
    "user_id" INTEGER,
    "company_id" INTEGER,
    "branch_id" INTEGER,
    "scope_type" VARCHAR(40) NOT NULL,
    "scope_id" INTEGER NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_method_type_scope_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."reservation_personnel" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "company_id" INTEGER,
    "branch_id" INTEGER,
    "full_name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(120) NOT NULL,
    "role" VARCHAR(120),
    "phone" VARCHAR(120),
    "public_visible" BOOLEAN NOT NULL DEFAULT false,
    "profile_photo" TEXT,
    "calendar" JSONB,
    "calendar_enabled" BOOLEAN NOT NULL DEFAULT false,
    "salary_enabled" BOOLEAN NOT NULL DEFAULT false,
    "salary" DOUBLE PRECISION,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reservation_personnel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."personnel_catalog_items" (
    "id" SERIAL NOT NULL,
    "personnel_id" INTEGER NOT NULL,
    "catalog_item_id" INTEGER NOT NULL,
    "custom_price" DECIMAL(10,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "personnel_catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."personnel_transfers" (
    "id" SERIAL NOT NULL,
    "personnel_id" INTEGER NOT NULL,
    "from_company_id" INTEGER,
    "from_branch_id" INTEGER,
    "to_company_id" INTEGER,
    "to_branch_id" INTEGER,
    "moved_by_user_id" INTEGER,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "personnel_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."notifications" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "from_user_id" INTEGER,
    "type" "public"."NotificationType" NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "job_id" INTEGER,
    "proposal_id" INTEGER,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_categories" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "company_id" INTEGER,
    "branch_id" INTEGER,
    "name" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "image_url" TEXT,
    "parent_id" INTEGER,
    "level" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_global" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "erp_category_id" INTEGER,
    "erp_company_id" INTEGER,
    "erp_branch_id" INTEGER,
    "is_erp_synced" BOOLEAN NOT NULL DEFAULT false,
    "erp_synced_at" TIMESTAMP(3),

    CONSTRAINT "catalog_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_item_templates" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "company_id" INTEGER,
    "branch_id" INTEGER,
    "code" VARCHAR(120) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "industry" "public"."IndustryCode",
    "default_config" JSONB,
    "extensions_schema" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_item_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_items" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "company_id" INTEGER,
    "branch_id" INTEGER,
    "catalog_item_template_id" INTEGER,
    "item_type" "public"."CatalogItemType" NOT NULL DEFAULT 'service',
    "category_id" INTEGER NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "estimated_duration_enabled" BOOLEAN NOT NULL DEFAULT false,
    "estimated_duration_minutes" INTEGER,
    "template_data" JSONB,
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
    "erp_item_id" INTEGER,
    "erp_company_id" INTEGER,
    "erp_branch_id" INTEGER,
    "erp_category_id" INTEGER,
    "is_erp_synced" BOOLEAN NOT NULL DEFAULT false,
    "erp_synced_at" TIMESTAMP(3),

    CONSTRAINT "catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."catalog_promotions" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "company_id" INTEGER,
    "branch_id" INTEGER,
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
    "company_id" INTEGER,
    "branch_id" INTEGER,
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

-- CreateTable
CREATE TABLE "public"."loyalty_programs" (
    "id" SERIAL NOT NULL,
    "professional_id" INTEGER NOT NULL,
    "name" VARCHAR(255) NOT NULL DEFAULT 'Programa de fidelidad',
    "required_visits" INTEGER NOT NULL DEFAULT 3,
    "reward_type" "public"."LoyaltyRewardType" NOT NULL DEFAULT 'free_visit',
    "reward_value" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."loyalty_progress" (
    "id" SERIAL NOT NULL,
    "program_id" INTEGER NOT NULL,
    "client_id" INTEGER NOT NULL,
    "visits_count" INTEGER NOT NULL DEFAULT 0,
    "rewards_available" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."completed_works" (
    "id" SERIAL NOT NULL,
    "reservation_id" INTEGER NOT NULL,
    "worker_id" INTEGER NOT NULL,
    "client_id" INTEGER NOT NULL,
    "service_id" INTEGER,
    "service_name" VARCHAR(500) NOT NULL,
    "service_price" DECIMAL(12,2) NOT NULL,
    "materials_cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'MXN',
    "completed_at" TIMESTAMP(3) NOT NULL,
    "rating" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "completed_works_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."service_reviews" (
    "id" SERIAL NOT NULL,
    "reservation_id" INTEGER NOT NULL,
    "worker_id" INTEGER NOT NULL,
    "client_id" INTEGER NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."erp_connections" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "company_id" INTEGER,
    "erp_client_user_id" INTEGER NOT NULL,
    "erp_company_id" INTEGER NOT NULL,
    "erp_company_name" VARCHAR(255),
    "erp_branch_id" INTEGER,
    "erp_branch_name" VARCHAR(255),
    "erp_email" VARCHAR(255) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_synced_at" TIMESTAMP(3),
    "last_sync_result" JSONB,
    "last_sync_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "erp_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."wallets" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'MXN',
    "promotional_balance_cents" INTEGER NOT NULL DEFAULT 0,
    "withdrawable_balance_cents" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."wallet_transactions" (
    "id" SERIAL NOT NULL,
    "wallet_id" INTEGER NOT NULL,
    "bucket" "public"."WalletBucket" NOT NULL DEFAULT 'promotional',
    "kind" "public"."WalletTransactionKind" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "balance_after_cents" INTEGER NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "reference_type" VARCHAR(50),
    "reference_id" INTEGER,
    "idempotency_key" VARCHAR(191) NOT NULL,
    "scope_user_id" INTEGER,
    "metadata" JSONB,
    "created_by" INTEGER,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."discount_settings" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "allow_promotion_with_coupon" BOOLEAN NOT NULL DEFAULT false,
    "allow_points_with_discounts" BOOLEAN NOT NULL DEFAULT false,
    "max_discount_percent" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discount_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."discount_meta" (
    "id" SERIAL NOT NULL,
    "target_type" VARCHAR(20) NOT NULL,
    "target_id" INTEGER NOT NULL,
    "funded_by" "public"."DiscountFundedBy" NOT NULL DEFAULT 'professional',
    "ally_id" INTEGER,
    "ally_name" VARCHAR(255),
    "uuid" UUID NOT NULL,
    "source_system" VARCHAR(10) NOT NULL DEFAULT 'app',
    "external_id" VARCHAR(100),
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discount_meta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."wallet_scoped_balances" (
    "id" SERIAL NOT NULL,
    "wallet_id" INTEGER NOT NULL,
    "bucket" "public"."WalletBucket" NOT NULL,
    "scope_user_id" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_scoped_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."loyalty_configs" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "mode" VARCHAR(10) NOT NULL DEFAULT 'visits',
    "points_per_amount" INTEGER NOT NULL DEFAULT 1,
    "amount_per_points" INTEGER NOT NULL DEFAULT 10,
    "point_value_cents" INTEGER NOT NULL DEFAULT 100,
    "min_points_to_redeem" INTEGER NOT NULL DEFAULT 0,
    "max_redeem_percent" INTEGER,
    "visit_reward_points" INTEGER,
    "points_expire_days" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."loyalty_visits" (
    "id" SERIAL NOT NULL,
    "reservation_id" INTEGER NOT NULL,
    "professional_id" INTEGER NOT NULL,
    "client_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."sync_outbox" (
    "id" SERIAL NOT NULL,
    "event_id" UUID NOT NULL,
    "entity" VARCHAR(40) NOT NULL,
    "operation" VARCHAR(10) NOT NULL,
    "local_id" INTEGER NOT NULL,
    "owner_user_id" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),

    CONSTRAINT "sync_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "public"."users"("email");

-- CreateIndex
CREATE INDEX "users_type_user_id_idx" ON "public"."users"("type_user", "id");

-- CreateIndex
CREATE INDEX "users_location_place_id_idx" ON "public"."users"("location_place_id");

-- CreateIndex
CREATE INDEX "users_professions_idx" ON "public"."users" USING GIN ("professions" jsonb_path_ops);

-- CreateIndex
CREATE INDEX "users_location_city_idx" ON "public"."users" USING GIN ("location_city" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "users_location_state_idx" ON "public"."users" USING GIN ("location_state" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "users_location_address_idx" ON "public"."users" USING GIN ("location_address" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "companies_owner_user_id_idx" ON "public"."companies"("owner_user_id");

-- CreateIndex
CREATE INDEX "companies_type_is_active_idx" ON "public"."companies"("type", "is_active");

-- CreateIndex
CREATE INDEX "companies_location_place_id_idx" ON "public"."companies"("location_place_id");

-- CreateIndex
CREATE INDEX "companies_professions_idx" ON "public"."companies" USING GIN ("professions" jsonb_path_ops);

-- CreateIndex
CREATE UNIQUE INDEX "companies_tax_id_key" ON "public"."companies"("tax_id");

-- CreateIndex
CREATE INDEX "company_branches_company_id_is_active_idx" ON "public"."company_branches"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "company_branches_location_place_id_idx" ON "public"."company_branches"("location_place_id");

-- CreateIndex
CREATE INDEX "company_branches_professions_idx" ON "public"."company_branches" USING GIN ("professions" jsonb_path_ops);

-- CreateIndex
CREATE UNIQUE INDEX "company_branches_company_id_code_key" ON "public"."company_branches"("company_id", "code");

-- CreateIndex
CREATE INDEX "user_company_memberships_company_id_role_is_active_idx" ON "public"."user_company_memberships"("company_id", "role", "is_active");

-- CreateIndex
CREATE INDEX "user_company_memberships_user_id_is_active_idx" ON "public"."user_company_memberships"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "user_company_memberships_branch_id_is_active_idx" ON "public"."user_company_memberships"("branch_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "user_company_memberships_user_id_company_id_branch_id_key" ON "public"."user_company_memberships"("user_id", "company_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "industry_templates_code_key" ON "public"."industry_templates"("code");

-- CreateIndex
CREATE INDEX "industry_templates_industry_is_active_idx" ON "public"."industry_templates"("industry", "is_active");

-- CreateIndex
CREATE INDEX "industry_template_views_template_id_is_active_idx" ON "public"."industry_template_views"("template_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "industry_template_views_template_id_key_key" ON "public"."industry_template_views"("template_id", "key");

-- CreateIndex
CREATE INDEX "industry_template_fields_template_id_entity_idx" ON "public"."industry_template_fields"("template_id", "entity");

-- CreateIndex
CREATE UNIQUE INDEX "industry_template_fields_template_id_entity_field_key_key" ON "public"."industry_template_fields"("template_id", "entity", "field_key");

-- CreateIndex
CREATE INDEX "company_template_configs_company_id_is_active_idx" ON "public"."company_template_configs"("company_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "company_template_configs_company_id_template_id_key" ON "public"."company_template_configs"("company_id", "template_id");

-- CreateIndex
CREATE INDEX "branch_template_configs_branch_id_is_active_idx" ON "public"."branch_template_configs"("branch_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "branch_template_configs_branch_id_template_id_key" ON "public"."branch_template_configs"("branch_id", "template_id");

-- CreateIndex
CREATE INDEX "business_hours_company_id_day_of_week_is_active_idx" ON "public"."business_hours"("company_id", "day_of_week", "is_active");

-- CreateIndex
CREATE INDEX "business_hours_branch_id_day_of_week_is_active_idx" ON "public"."business_hours"("branch_id", "day_of_week", "is_active");

-- CreateIndex
CREATE INDEX "jobs_assigned_professional_id_status_idx" ON "public"."jobs"("assigned_professional_id", "status");

-- CreateIndex
CREATE INDEX "jobs_id_user_created_at_idx" ON "public"."jobs"("id_user", "created_at");

-- CreateIndex
CREATE INDEX "jobs_issuer_id_idx" ON "public"."jobs"("issuer_id");

-- CreateIndex
CREATE INDEX "jobs_receiver_id_idx" ON "public"."jobs"("receiver_id");

-- CreateIndex
CREATE INDEX "jobs_status_created_at_idx" ON "public"."jobs"("status", "created_at");

-- CreateIndex
CREATE INDEX "jobs_location_place_id_idx" ON "public"."jobs"("location_place_id");

-- CreateIndex
CREATE INDEX "jobs_professions_idx" ON "public"."jobs" USING GIN ("professions" jsonb_path_ops);

-- CreateIndex
CREATE INDEX "jobs_title_idx" ON "public"."jobs" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "jobs_category_idx" ON "public"."jobs" USING GIN ("category" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "jobs_location_city_idx" ON "public"."jobs" USING GIN ("location_city" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "jobs_price_min_idx" ON "public"."jobs"("price_min");

-- CreateIndex
CREATE INDEX "jobs_price_max_idx" ON "public"."jobs"("price_max");

-- CreateIndex
CREATE UNIQUE INDEX "professions_name_key" ON "public"."professions"("name");

-- CreateIndex
CREATE INDEX "chats_issuer_id_updated_at_idx" ON "public"."chats"("issuer_id", "updated_at");

-- CreateIndex
CREATE INDEX "chats_receiver_id_updated_at_idx" ON "public"."chats"("receiver_id", "updated_at");

-- CreateIndex
CREATE INDEX "messages_chat_id_created_at_idx" ON "public"."messages"("chat_id", "created_at");

-- CreateIndex
CREATE INDEX "messages_receiver_id_message_status_idx" ON "public"."messages"("receiver_id", "message_status");

-- CreateIndex
CREATE INDEX "messages_issuer_id_idx" ON "public"."messages"("issuer_id");

-- CreateIndex
CREATE UNIQUE INDEX "JobProposal_message_id_key" ON "public"."JobProposal"("message_id");

-- CreateIndex
CREATE INDEX "JobProposal_receiver_id_status_idx" ON "public"."JobProposal"("receiver_id", "status");

-- CreateIndex
CREATE INDEX "JobProposal_issuer_id_status_idx" ON "public"."JobProposal"("issuer_id", "status");

-- CreateIndex
CREATE INDEX "JobProposal_job_id_idx" ON "public"."JobProposal"("job_id");

-- CreateIndex
CREATE INDEX "JobProposal_receiver_id_status_updated_at_idx" ON "public"."JobProposal"("receiver_id", "status", "updated_at");

-- CreateIndex
CREATE INDEX "JobProposal_issuer_id_status_updated_at_idx" ON "public"."JobProposal"("issuer_id", "status", "updated_at");

-- CreateIndex
CREATE INDEX "reviews_user_review_id_idx" ON "public"."reviews"("user_review_id");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_user_id_job_id_key" ON "public"."reviews"("user_id", "job_id");

-- CreateIndex
CREATE UNIQUE INDEX "locations_id_location_type_key" ON "public"."locations"("id_location", "type");

-- CreateIndex
CREATE INDEX "reservations_personnel_id_idx" ON "public"."reservations"("personnel_id");

-- CreateIndex
CREATE INDEX "reservations_catalog_item_id_idx" ON "public"."reservations"("catalog_item_id");

-- CreateIndex
CREATE INDEX "reservations_payment_method_type_id_idx" ON "public"."reservations"("payment_method_type_id");

-- CreateIndex
CREATE INDEX "reservations_receiver_id_status_date_idx" ON "public"."reservations"("receiver_id", "status", "date");

-- CreateIndex
CREATE INDEX "reservations_issuer_id_status_date_idx" ON "public"."reservations"("issuer_id", "status", "date");

-- CreateIndex
CREATE INDEX "reservations_receiver_id_date_idx" ON "public"."reservations"("receiver_id", "date");

-- CreateIndex
CREATE INDEX "reservations_issuer_id_date_idx" ON "public"."reservations"("issuer_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "sales_public_code_key" ON "public"."sales"("public_code");

-- CreateIndex
CREATE INDEX "sales_customer_user_id_status_idx" ON "public"."sales"("customer_user_id", "status");

-- CreateIndex
CREATE INDEX "sales_seller_user_id_status_idx" ON "public"."sales"("seller_user_id", "status");

-- CreateIndex
CREATE INDEX "sales_company_id_status_idx" ON "public"."sales"("company_id", "status");

-- CreateIndex
CREATE INDEX "sales_branch_id_status_idx" ON "public"."sales"("branch_id", "status");

-- CreateIndex
CREATE INDEX "sales_reservation_id_idx" ON "public"."sales"("reservation_id");

-- CreateIndex
CREATE INDEX "sales_status_created_at_idx" ON "public"."sales"("status", "created_at");

-- CreateIndex
CREATE INDEX "sales_seller_user_id_created_at_idx" ON "public"."sales"("seller_user_id", "created_at");

-- CreateIndex
CREATE INDEX "sales_seller_user_id_status_created_at_idx" ON "public"."sales"("seller_user_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "sales_customer_user_id_created_at_idx" ON "public"."sales"("customer_user_id", "created_at");

-- CreateIndex
CREATE INDEX "sale_lines_sale_id_line_no_idx" ON "public"."sale_lines"("sale_id", "line_no");

-- CreateIndex
CREATE INDEX "sale_lines_catalog_item_id_idx" ON "public"."sale_lines"("catalog_item_id");

-- CreateIndex
CREATE INDEX "work_extra_items_job_id_sort_order_idx" ON "public"."work_extra_items"("job_id", "sort_order");

-- CreateIndex
CREATE INDEX "work_extra_items_reservation_id_sort_order_idx" ON "public"."work_extra_items"("reservation_id", "sort_order");

-- CreateIndex
CREATE INDEX "work_extra_items_proposal_id_sort_order_idx" ON "public"."work_extra_items"("proposal_id", "sort_order");

-- CreateIndex
CREATE INDEX "work_extra_items_source_type_idx" ON "public"."work_extra_items"("source_type");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_sale_id_key" ON "public"."invoices"("sale_id");

-- CreateIndex
CREATE INDEX "invoices_status_issued_at_idx" ON "public"."invoices"("status", "issued_at");

-- CreateIndex
CREATE INDEX "invoices_series_folio_idx" ON "public"."invoices"("series", "folio");

-- CreateIndex
CREATE UNIQUE INDEX "payment_method_types_code_key" ON "public"."payment_method_types"("code");

-- CreateIndex
CREATE INDEX "payment_method_types_user_id_is_active_idx" ON "public"."payment_method_types"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "payment_method_types_company_id_is_active_idx" ON "public"."payment_method_types"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "payment_method_types_branch_id_is_active_idx" ON "public"."payment_method_types"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "payment_method_type_scope_statuses_scope_type_scope_id_is_e_idx" ON "public"."payment_method_type_scope_statuses"("scope_type", "scope_id", "is_enabled");

-- CreateIndex
CREATE INDEX "payment_method_type_scope_statuses_payment_method_type_id_idx" ON "public"."payment_method_type_scope_statuses"("payment_method_type_id");

-- CreateIndex
CREATE INDEX "payment_method_type_scope_statuses_user_id_is_enabled_idx" ON "public"."payment_method_type_scope_statuses"("user_id", "is_enabled");

-- CreateIndex
CREATE INDEX "payment_method_type_scope_statuses_company_id_is_enabled_idx" ON "public"."payment_method_type_scope_statuses"("company_id", "is_enabled");

-- CreateIndex
CREATE INDEX "payment_method_type_scope_statuses_branch_id_is_enabled_idx" ON "public"."payment_method_type_scope_statuses"("branch_id", "is_enabled");

-- CreateIndex
CREATE UNIQUE INDEX "payment_method_type_scope_statuses_payment_method_type_id_s_key" ON "public"."payment_method_type_scope_statuses"("payment_method_type_id", "scope_type", "scope_id");

-- CreateIndex
CREATE INDEX "reservation_personnel_user_id_idx" ON "public"."reservation_personnel"("user_id");

-- CreateIndex
CREATE INDEX "reservation_personnel_company_id_idx" ON "public"."reservation_personnel"("company_id");

-- CreateIndex
CREATE INDEX "reservation_personnel_branch_id_idx" ON "public"."reservation_personnel"("branch_id");

-- CreateIndex
CREATE INDEX "reservation_personnel_public_visible_idx" ON "public"."reservation_personnel"("public_visible");

-- CreateIndex
CREATE INDEX "reservation_personnel_salary_enabled_idx" ON "public"."reservation_personnel"("salary_enabled");

-- CreateIndex
CREATE INDEX "reservation_personnel_is_active_idx" ON "public"."reservation_personnel"("is_active");

-- CreateIndex
CREATE INDEX "personnel_catalog_items_personnel_id_is_active_idx" ON "public"."personnel_catalog_items"("personnel_id", "is_active");

-- CreateIndex
CREATE INDEX "personnel_catalog_items_catalog_item_id_is_active_idx" ON "public"."personnel_catalog_items"("catalog_item_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "personnel_catalog_items_personnel_id_catalog_item_id_key" ON "public"."personnel_catalog_items"("personnel_id", "catalog_item_id");

-- CreateIndex
CREATE INDEX "personnel_transfers_personnel_id_idx" ON "public"."personnel_transfers"("personnel_id");

-- CreateIndex
CREATE INDEX "personnel_transfers_created_at_idx" ON "public"."personnel_transfers"("created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_idx" ON "public"."notifications"("user_id");

-- CreateIndex
CREATE INDEX "notifications_from_user_id_idx" ON "public"."notifications"("from_user_id");

-- CreateIndex
CREATE INDEX "notifications_is_read_idx" ON "public"."notifications"("is_read");

-- CreateIndex
CREATE INDEX "notifications_created_at_idx" ON "public"."notifications"("created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_idx" ON "public"."notifications"("user_id", "is_read");

-- CreateIndex
CREATE INDEX "notifications_user_id_id_idx" ON "public"."notifications"("user_id", "id");

-- CreateIndex
CREATE INDEX "catalog_categories_user_id_is_active_idx" ON "public"."catalog_categories"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_categories_company_id_is_active_idx" ON "public"."catalog_categories"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_categories_branch_id_is_active_idx" ON "public"."catalog_categories"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_categories_parent_id_idx" ON "public"."catalog_categories"("parent_id");

-- CreateIndex
CREATE INDEX "catalog_categories_is_global_level_idx" ON "public"."catalog_categories"("is_global", "level");

-- CreateIndex
CREATE INDEX "catalog_categories_slug_idx" ON "public"."catalog_categories"("slug");

-- CreateIndex
CREATE INDEX "catalog_categories_erp_category_id_idx" ON "public"."catalog_categories"("erp_category_id");

-- CreateIndex
CREATE INDEX "catalog_categories_is_erp_synced_idx" ON "public"."catalog_categories"("is_erp_synced");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_item_templates_code_key" ON "public"."catalog_item_templates"("code");

-- CreateIndex
CREATE INDEX "catalog_item_templates_user_id_is_active_idx" ON "public"."catalog_item_templates"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_item_templates_company_id_is_active_idx" ON "public"."catalog_item_templates"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_item_templates_branch_id_is_active_idx" ON "public"."catalog_item_templates"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_item_templates_industry_idx" ON "public"."catalog_item_templates"("industry");

-- CreateIndex
CREATE INDEX "catalog_items_user_id_is_active_idx" ON "public"."catalog_items"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_items_company_id_is_active_idx" ON "public"."catalog_items"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_items_branch_id_is_active_idx" ON "public"."catalog_items"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_items_category_id_idx" ON "public"."catalog_items"("category_id");

-- CreateIndex
CREATE INDEX "catalog_items_catalog_item_template_id_idx" ON "public"."catalog_items"("catalog_item_template_id");

-- CreateIndex
CREATE INDEX "catalog_items_erp_item_id_idx" ON "public"."catalog_items"("erp_item_id");

-- CreateIndex
CREATE INDEX "catalog_items_erp_company_id_idx" ON "public"."catalog_items"("erp_company_id");

-- CreateIndex
CREATE INDEX "catalog_items_is_erp_synced_idx" ON "public"."catalog_items"("is_erp_synced");

-- CreateIndex
CREATE INDEX "catalog_promotions_user_id_is_active_idx" ON "public"."catalog_promotions"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_promotions_company_id_is_active_idx" ON "public"."catalog_promotions"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_promotions_branch_id_is_active_idx" ON "public"."catalog_promotions"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_promotions_category_id_idx" ON "public"."catalog_promotions"("category_id");

-- CreateIndex
CREATE INDEX "catalog_promotions_catalog_item_id_idx" ON "public"."catalog_promotions"("catalog_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_coupons_code_key" ON "public"."catalog_coupons"("code");

-- CreateIndex
CREATE INDEX "catalog_coupons_company_id_is_active_idx" ON "public"."catalog_coupons"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_coupons_user_id_is_active_idx" ON "public"."catalog_coupons"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "catalog_coupons_branch_id_is_active_idx" ON "public"."catalog_coupons"("branch_id", "is_active");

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

-- CreateIndex
CREATE INDEX "loyalty_programs_is_active_idx" ON "public"."loyalty_programs"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_programs_professional_id_key" ON "public"."loyalty_programs"("professional_id");

-- CreateIndex
CREATE INDEX "loyalty_progress_client_id_idx" ON "public"."loyalty_progress"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_progress_program_id_client_id_key" ON "public"."loyalty_progress"("program_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "completed_works_reservation_id_key" ON "public"."completed_works"("reservation_id");

-- CreateIndex
CREATE INDEX "completed_works_worker_id_completed_at_idx" ON "public"."completed_works"("worker_id", "completed_at");

-- CreateIndex
CREATE INDEX "completed_works_client_id_idx" ON "public"."completed_works"("client_id");

-- CreateIndex
CREATE INDEX "completed_works_service_id_idx" ON "public"."completed_works"("service_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_reviews_reservation_id_key" ON "public"."service_reviews"("reservation_id");

-- CreateIndex
CREATE INDEX "service_reviews_worker_id_idx" ON "public"."service_reviews"("worker_id");

-- CreateIndex
CREATE INDEX "service_reviews_client_id_idx" ON "public"."service_reviews"("client_id");

-- CreateIndex
CREATE INDEX "service_reviews_rating_idx" ON "public"."service_reviews"("rating");

-- CreateIndex
CREATE UNIQUE INDEX "erp_connections_user_id_key" ON "public"."erp_connections"("user_id");

-- CreateIndex
CREATE INDEX "erp_connections_company_id_idx" ON "public"."erp_connections"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_user_id_key" ON "public"."wallets"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_transactions_idempotency_key_key" ON "public"."wallet_transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "wallet_transactions_wallet_id_created_at_idx" ON "public"."wallet_transactions"("wallet_id", "created_at");

-- CreateIndex
CREATE INDEX "wallet_transactions_wallet_id_bucket_scope_user_id_expires__idx" ON "public"."wallet_transactions"("wallet_id", "bucket", "scope_user_id", "expires_at");

-- CreateIndex
CREATE INDEX "wallet_transactions_kind_idx" ON "public"."wallet_transactions"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "discount_settings_user_id_key" ON "public"."discount_settings"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "discount_meta_uuid_key" ON "public"."discount_meta"("uuid");

-- CreateIndex
CREATE INDEX "discount_meta_external_id_idx" ON "public"."discount_meta"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "discount_meta_target_type_target_id_key" ON "public"."discount_meta"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "wallet_scoped_balances_scope_user_id_idx" ON "public"."wallet_scoped_balances"("scope_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_scoped_balances_wallet_id_bucket_scope_user_id_key" ON "public"."wallet_scoped_balances"("wallet_id", "bucket", "scope_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_configs_user_id_key" ON "public"."loyalty_configs"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_visits_reservation_id_key" ON "public"."loyalty_visits"("reservation_id");

-- CreateIndex
CREATE INDEX "loyalty_visits_professional_id_client_id_idx" ON "public"."loyalty_visits"("professional_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "sync_outbox_event_id_key" ON "public"."sync_outbox"("event_id");

-- CreateIndex
CREATE INDEX "sync_outbox_status_created_at_idx" ON "public"."sync_outbox"("status", "created_at");

-- CreateIndex
CREATE INDEX "sync_outbox_entity_local_id_idx" ON "public"."sync_outbox"("entity", "local_id");

-- AddForeignKey
ALTER TABLE "public"."companies" ADD CONSTRAINT "companies_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."company_branches" ADD CONSTRAINT "company_branches_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."user_company_memberships" ADD CONSTRAINT "user_company_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."user_company_memberships" ADD CONSTRAINT "user_company_memberships_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."user_company_memberships" ADD CONSTRAINT "user_company_memberships_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."industry_template_views" ADD CONSTRAINT "industry_template_views_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."industry_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."industry_template_fields" ADD CONSTRAINT "industry_template_fields_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."industry_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."company_template_configs" ADD CONSTRAINT "company_template_configs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."company_template_configs" ADD CONSTRAINT "company_template_configs_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."industry_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."branch_template_configs" ADD CONSTRAINT "branch_template_configs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."branch_template_configs" ADD CONSTRAINT "branch_template_configs_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."industry_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."business_hours" ADD CONSTRAINT "business_hours_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."business_hours" ADD CONSTRAINT "business_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."jobs" ADD CONSTRAINT "jobs_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."chats" ADD CONSTRAINT "chats_issuer_id_fkey" FOREIGN KEY ("issuer_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."chats" ADD CONSTRAINT "chats_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."messages" ADD CONSTRAINT "messages_issuer_id_fkey" FOREIGN KEY ("issuer_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."messages" ADD CONSTRAINT "messages_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."messages" ADD CONSTRAINT "messages_chat_id_fkey" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."JobProposal" ADD CONSTRAINT "JobProposal_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."JobProposal" ADD CONSTRAINT "JobProposal_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservations" ADD CONSTRAINT "reservations_issuer_id_fkey" FOREIGN KEY ("issuer_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservations" ADD CONSTRAINT "reservations_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservations" ADD CONSTRAINT "reservations_personnel_id_fkey" FOREIGN KEY ("personnel_id") REFERENCES "public"."reservation_personnel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservations" ADD CONSTRAINT "reservations_catalog_item_id_fkey" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservations" ADD CONSTRAINT "reservations_payment_method_type_id_fkey" FOREIGN KEY ("payment_method_type_id") REFERENCES "public"."payment_method_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sales" ADD CONSTRAINT "sales_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sales" ADD CONSTRAINT "sales_seller_user_id_fkey" FOREIGN KEY ("seller_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sales" ADD CONSTRAINT "sales_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sales" ADD CONSTRAINT "sales_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sales" ADD CONSTRAINT "sales_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sales" ADD CONSTRAINT "sales_payment_method_type_id_fkey" FOREIGN KEY ("payment_method_type_id") REFERENCES "public"."payment_method_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sale_lines" ADD CONSTRAINT "sale_lines_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sale_lines" ADD CONSTRAINT "sale_lines_catalog_item_id_fkey" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."work_extra_items" ADD CONSTRAINT "work_extra_items_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."work_extra_items" ADD CONSTRAINT "work_extra_items_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."work_extra_items" ADD CONSTRAINT "work_extra_items_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "public"."JobProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."work_extra_items" ADD CONSTRAINT "work_extra_items_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."invoices" ADD CONSTRAINT "invoices_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_method_types" ADD CONSTRAINT "payment_method_types_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_method_types" ADD CONSTRAINT "payment_method_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_method_types" ADD CONSTRAINT "payment_method_types_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_method_type_scope_statuses" ADD CONSTRAINT "payment_method_type_scope_statuses_payment_method_type_id_fkey" FOREIGN KEY ("payment_method_type_id") REFERENCES "public"."payment_method_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_method_type_scope_statuses" ADD CONSTRAINT "payment_method_type_scope_statuses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_method_type_scope_statuses" ADD CONSTRAINT "payment_method_type_scope_statuses_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_method_type_scope_statuses" ADD CONSTRAINT "payment_method_type_scope_statuses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservation_personnel" ADD CONSTRAINT "reservation_personnel_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservation_personnel" ADD CONSTRAINT "reservation_personnel_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."reservation_personnel" ADD CONSTRAINT "reservation_personnel_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_catalog_items" ADD CONSTRAINT "personnel_catalog_items_personnel_id_fkey" FOREIGN KEY ("personnel_id") REFERENCES "public"."reservation_personnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_catalog_items" ADD CONSTRAINT "personnel_catalog_items_catalog_item_id_fkey" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_transfers" ADD CONSTRAINT "personnel_transfers_personnel_id_fkey" FOREIGN KEY ("personnel_id") REFERENCES "public"."reservation_personnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_transfers" ADD CONSTRAINT "personnel_transfers_from_company_id_fkey" FOREIGN KEY ("from_company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_transfers" ADD CONSTRAINT "personnel_transfers_to_company_id_fkey" FOREIGN KEY ("to_company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_transfers" ADD CONSTRAINT "personnel_transfers_from_branch_id_fkey" FOREIGN KEY ("from_branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_transfers" ADD CONSTRAINT "personnel_transfers_to_branch_id_fkey" FOREIGN KEY ("to_branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."personnel_transfers" ADD CONSTRAINT "personnel_transfers_moved_by_user_id_fkey" FOREIGN KEY ("moved_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "public"."JobProposal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_categories" ADD CONSTRAINT "catalog_categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_categories" ADD CONSTRAINT "catalog_categories_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_categories" ADD CONSTRAINT "catalog_categories_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_categories" ADD CONSTRAINT "catalog_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."catalog_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_item_templates" ADD CONSTRAINT "catalog_item_templates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_item_templates" ADD CONSTRAINT "catalog_item_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_item_templates" ADD CONSTRAINT "catalog_item_templates_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_items" ADD CONSTRAINT "catalog_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_items" ADD CONSTRAINT "catalog_items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_items" ADD CONSTRAINT "catalog_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_items" ADD CONSTRAINT "catalog_items_catalog_item_template_id_fkey" FOREIGN KEY ("catalog_item_template_id") REFERENCES "public"."catalog_item_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_items" ADD CONSTRAINT "catalog_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."catalog_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."catalog_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_promotions" ADD CONSTRAINT "catalog_promotions_catalog_item_id_fkey" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupons" ADD CONSTRAINT "catalog_coupons_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupons" ADD CONSTRAINT "catalog_coupons_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."catalog_coupons" ADD CONSTRAINT "catalog_coupons_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "public"."company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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

-- AddForeignKey
ALTER TABLE "public"."loyalty_programs" ADD CONSTRAINT "loyalty_programs_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."loyalty_progress" ADD CONSTRAINT "loyalty_progress_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "public"."loyalty_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."loyalty_progress" ADD CONSTRAINT "loyalty_progress_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."completed_works" ADD CONSTRAINT "completed_works_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."completed_works" ADD CONSTRAINT "completed_works_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."completed_works" ADD CONSTRAINT "completed_works_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."completed_works" ADD CONSTRAINT "completed_works_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "public"."catalog_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."service_reviews" ADD CONSTRAINT "service_reviews_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."service_reviews" ADD CONSTRAINT "service_reviews_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."service_reviews" ADD CONSTRAINT "service_reviews_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."erp_connections" ADD CONSTRAINT "erp_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."wallets" ADD CONSTRAINT "wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."wallet_transactions" ADD CONSTRAINT "wallet_transactions_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."wallet_scoped_balances" ADD CONSTRAINT "wallet_scoped_balances_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
