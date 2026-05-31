-- Enums (IndustryCode ya existe por migración previa de crm_industry)
CREATE TYPE "CompanyType" AS ENUM ('individual', 'business');
CREATE TYPE "CompanyMembershipRole" AS ENUM ('owner', 'admin', 'manager', 'staff');
CREATE TYPE "CrmWidgetType" AS ENUM ('kanban', 'calendar', 'pipeline', 'inbox', 'metrics', 'custom');

-- Empresa
CREATE TABLE "companies" (
    "id" SERIAL NOT NULL,
    "owner_user_id" INTEGER NOT NULL,
    "type" "CompanyType" NOT NULL DEFAULT 'business',
    "industry" "IndustryCode" NOT NULL DEFAULT 'other',
    "legal_name" VARCHAR(255) NOT NULL,
    "trade_name" VARCHAR(255),
    "tax_id" VARCHAR(120),
    "email" VARCHAR(255),
    "phone" VARCHAR(255),
    "description" TEXT,
    "logo_url" TEXT,
    "website_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- Sucursal
CREATE TABLE "company_branches" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "industry_override" "IndustryCode",
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(80),
    "phone" VARCHAR(255),
    "email" VARCHAR(255),
    "address" TEXT,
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

-- Usuario ↔ empresa ↔ sucursal (rol)
CREATE TABLE "user_company_memberships" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "company_id" INTEGER NOT NULL,
    "branch_id" INTEGER,
    "role" "CompanyMembershipRole" NOT NULL DEFAULT 'staff',
    "is_default_company" BOOLEAN NOT NULL DEFAULT false,
    "is_default_branch" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "invited_at" TIMESTAMP(3),
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_company_memberships_pkey" PRIMARY KEY ("id")
);

-- Plantillas CRM (base)
CREATE TABLE "industry_templates" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(120) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "industry" "IndustryCode" NOT NULL,
    "description" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "industry_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "industry_template_views" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "widget_type" "CrmWidgetType" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "industry_template_views_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "industry_template_fields" (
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

CREATE TABLE "company_template_configs" (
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

CREATE TABLE "branch_template_configs" (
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

CREATE TABLE "business_hours" (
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

-- FKs empresa / sucursal / membresía
ALTER TABLE "companies" ADD CONSTRAINT "companies_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "company_branches" ADD CONSTRAINT "company_branches_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_company_memberships" ADD CONSTRAINT "user_company_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_company_memberships" ADD CONSTRAINT "user_company_memberships_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_company_memberships" ADD CONSTRAINT "user_company_memberships_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Plantillas: FKs
ALTER TABLE "industry_template_views" ADD CONSTRAINT "industry_template_views_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "industry_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "industry_template_fields" ADD CONSTRAINT "industry_template_fields_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "industry_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "company_template_configs" ADD CONSTRAINT "company_template_configs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "company_template_configs" ADD CONSTRAINT "company_template_configs_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "industry_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "branch_template_configs" ADD CONSTRAINT "branch_template_configs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "branch_template_configs" ADD CONSTRAINT "branch_template_configs_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "industry_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business_hours" ADD CONSTRAINT "business_hours_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "business_hours" ADD CONSTRAINT "business_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Catálogo: FKs a empresa/sucursal (columnas ya creadas en migración anterior)
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "company_branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Índices y uniques (alineados con schema Prisma)
CREATE UNIQUE INDEX "companies_tax_id_key" ON "companies"("tax_id");
CREATE INDEX "companies_owner_user_id_idx" ON "companies"("owner_user_id");
CREATE INDEX "companies_type_is_active_idx" ON "companies"("type", "is_active");

CREATE INDEX "company_branches_company_id_is_active_idx" ON "company_branches"("company_id", "is_active");
CREATE UNIQUE INDEX "company_branches_company_id_code_key" ON "company_branches"("company_id", "code");

CREATE UNIQUE INDEX "unique_user_company_branch_membership" ON "user_company_memberships" ("user_id", "company_id", "branch_id") NULLS NOT DISTINCT;
CREATE INDEX "user_company_memberships_company_id_role_is_active_idx" ON "user_company_memberships"("company_id", "role", "is_active");
CREATE INDEX "user_company_memberships_user_id_is_active_idx" ON "user_company_memberships"("user_id", "is_active");
CREATE INDEX "user_company_memberships_branch_id_is_active_idx" ON "user_company_memberships"("branch_id", "is_active");

CREATE UNIQUE INDEX "industry_templates_code_key" ON "industry_templates"("code");
CREATE INDEX "industry_templates_industry_is_active_idx" ON "industry_templates"("industry", "is_active");

CREATE UNIQUE INDEX "industry_template_views_template_id_key_key" ON "industry_template_views"("template_id", "key");
CREATE INDEX "industry_template_views_template_id_is_active_idx" ON "industry_template_views"("template_id", "is_active");

CREATE UNIQUE INDEX "industry_template_fields_template_id_entity_field_key_key" ON "industry_template_fields"("template_id", "entity", "field_key");
CREATE INDEX "industry_template_fields_template_id_entity_idx" ON "industry_template_fields"("template_id", "entity");

CREATE UNIQUE INDEX "company_template_configs_company_id_template_id_key" ON "company_template_configs"("company_id", "template_id");
CREATE INDEX "company_template_configs_company_id_is_active_idx" ON "company_template_configs"("company_id", "is_active");

CREATE UNIQUE INDEX "branch_template_configs_branch_id_template_id_key" ON "branch_template_configs"("branch_id", "template_id");
CREATE INDEX "branch_template_configs_branch_id_is_active_idx" ON "branch_template_configs"("branch_id", "is_active");

CREATE INDEX "business_hours_company_id_day_of_week_is_active_idx" ON "business_hours"("company_id", "day_of_week", "is_active");
CREATE INDEX "business_hours_branch_id_day_of_week_is_active_idx" ON "business_hours"("branch_id", "day_of_week", "is_active");
