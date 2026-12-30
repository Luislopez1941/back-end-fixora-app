-- ============================================================================================================
-- Inventario por almacén, tallas/colores (variantes) y movimientos
-- APLICADO el 2026-12-29 en la base del back (Supabase) a pedido de Jorge Luis, con `prisma db execute`.
--
-- Solo AGREGA tablas nuevas. No borra ni modifica tablas o columnas existentes.
-- Inspirado en el modelo de Navik ERP (ItemVariation, InventoryBalance por almacén, StockEntry/StockExit/Transfer),
-- con nombres sin "store" (en el ERP "Store" = almacén) para no confundir con las tiendas (companies) de la app.
--
-- Se aplica igual que los otros .sql de esta carpeta (p. ej. erp_connections.sql), en una transacción.
-- Es idempotente (IF NOT EXISTS): correrlo dos veces no rompe nada.
-- Los modelos ya están en schema.prisma (InventoryWarehouse, CatalogItemVariant, InventoryItemSettings,
-- InventoryStock, InventoryMovement).
-- ============================================================================================================
BEGIN;

-- Almacenes. Tienda de persona: se crea uno "Principal" al activar inventario (puede agregar más).
-- Cuenta empresa: uno por sucursal (branch_id) y los que agregue.
CREATE TABLE IF NOT EXISTS inventory_warehouses (
  id          SERIAL PRIMARY KEY,
  company_id  INTEGER      NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id   INTEGER      NULL     REFERENCES company_branches(id) ON DELETE SET NULL,
  name        VARCHAR(120) NOT NULL,
  is_default  BOOLEAN      NOT NULL DEFAULT FALSE,
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS inventory_warehouses_company_idx ON inventory_warehouses (company_id, is_active);
CREATE INDEX IF NOT EXISTS inventory_warehouses_branch_idx  ON inventory_warehouses (branch_id);

-- Variantes de un producto: cada combinación Talla × Color. Producto sin variantes = variante implícita (id 0).
CREATE TABLE IF NOT EXISTS catalog_item_variants (
  id               SERIAL PRIMARY KEY,
  catalog_item_id  INTEGER       NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
  option1          VARCHAR(60)   NULL,          -- p. ej. Talla: "M", "27"
  option2          VARCHAR(60)   NULL,          -- p. ej. Color: "Rojo"
  color_hex        VARCHAR(9)    NULL,          -- muestra del color (#D32F2F)
  label            VARCHAR(140)  NOT NULL,      -- "M / Rojo"
  sku              VARCHAR(80)   NULL,
  barcode          VARCHAR(80)   NULL,
  price            NUMERIC(10,2) NULL,          -- NULL = usa el precio del producto
  image_url        TEXT          NULL,
  is_active        BOOLEAN       NOT NULL DEFAULT TRUE,
  erp_variation_id INTEGER       NULL,          -- vínculo con ItemVariation del ERP (tiendas sincronizadas)
  created_at       TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS catalog_item_variants_combo_uq
  ON catalog_item_variants (catalog_item_id, COALESCE(option1, ''), COALESCE(option2, ''));
CREATE INDEX IF NOT EXISTS catalog_item_variants_item_idx ON catalog_item_variants (catalog_item_id, is_active);

-- Ajustes de inventario por producto (tabla aparte para no modificar catalog_items).
CREATE TABLE IF NOT EXISTS inventory_item_settings (
  catalog_item_id      INTEGER       PRIMARY KEY REFERENCES catalog_items(id) ON DELETE CASCADE,
  track_inventory      BOOLEAN       NOT NULL DEFAULT TRUE,
  allow_negative_stock BOOLEAN       NOT NULL DEFAULT FALSE,  -- vender sin existencia
  low_stock_threshold  NUMERIC(12,3) NULL,                    -- alerta "quedan pocas"
  option1_name         VARCHAR(40)   NULL DEFAULT 'Talla',
  option2_name         VARCHAR(40)   NULL DEFAULT 'Color',
  updated_at           TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Existencia actual por almacén + producto + variante (variant_id 0 = sin variantes, como en el ERP).
CREATE TABLE IF NOT EXISTS inventory_stock (
  id               SERIAL PRIMARY KEY,
  warehouse_id     INTEGER       NOT NULL REFERENCES inventory_warehouses(id) ON DELETE CASCADE,
  catalog_item_id  INTEGER       NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
  variant_id       INTEGER       NOT NULL DEFAULT 0,
  quantity         NUMERIC(12,3) NOT NULL DEFAULT 0,
  updated_at       TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT inventory_stock_uq UNIQUE (warehouse_id, catalog_item_id, variant_id)
);
CREATE INDEX IF NOT EXISTS inventory_stock_item_idx ON inventory_stock (catalog_item_id, variant_id);

-- Historial (kárdex): cada entrada, venta, ajuste, devolución o traspaso, con quién lo hizo.
CREATE TABLE IF NOT EXISTS inventory_movements (
  id                    SERIAL PRIMARY KEY,
  warehouse_id          INTEGER       NOT NULL REFERENCES inventory_warehouses(id) ON DELETE CASCADE,
  catalog_item_id       INTEGER       NULL     REFERENCES catalog_items(id) ON DELETE SET NULL,
  variant_id            INTEGER       NOT NULL DEFAULT 0,
  item_title            VARCHAR(255)  NOT NULL,           -- copia del nombre (por si luego se borra el producto)
  variant_label         VARCHAR(140)  NULL,
  type                  VARCHAR(20)   NOT NULL CHECK (type IN ('entrada', 'venta', 'ajuste', 'devolucion', 'traspaso_salida', 'traspaso_entrada')),
  quantity              NUMERIC(12,3) NOT NULL,           -- con signo: + entra, - sale
  balance_after         NUMERIC(12,3) NOT NULL,
  unit_price            NUMERIC(10,2) NULL,               -- en ventas: precio al que se vendió
  reason                TEXT          NULL,
  related_warehouse_id  INTEGER       NULL REFERENCES inventory_warehouses(id) ON DELETE SET NULL,  -- traspasos
  sale_id               INTEGER       NULL REFERENCES sales(id) ON DELETE SET NULL,                  -- pedidos futuros
  user_id               INTEGER       NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at            TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS inventory_movements_item_idx      ON inventory_movements (catalog_item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS inventory_movements_warehouse_idx ON inventory_movements (warehouse_id, created_at DESC);

COMMIT;
