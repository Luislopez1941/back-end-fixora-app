-- ============================================================================================================
-- Pedidos del Marketplace (carrito → apartado → compra)
-- APLICADA el 2026-12-29 en la base del back (Supabase) a pedido de Jorge Luis, con `prisma db execute`.
--
-- Solo AGREGA tablas nuevas. No borra ni modifica tablas o columnas existentes. Idempotente (IF NOT EXISTS).
-- Los modelos ya están en schema.prisma (CustomerOrder, CustomerOrderLine, CustomerOrderPayment, CustomerOrderSettings).
--
-- Flujo: el cliente pide (pending) → la tienda acepta y se apartan las piezas (accepted, hasta expires_at)
--        → entrega y cobra (completed, crea la venta con folio INT- en sales) | rejected | cancelled | expired.
-- Las piezas apartadas salen de inventory_stock al aceptar (movimiento "apartado") y regresan si se cancela o
-- vence (movimiento "apartado_liberado"): así nadie más las puede comprar ni vender en el punto de venta.
-- ============================================================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS customer_orders (
  id               SERIAL PRIMARY KEY,
  public_code      VARCHAR(32)   NULL UNIQUE,                 -- folio del pedido: PED-00000001
  company_id       INTEGER       NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  seller_user_id   INTEGER       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  customer_user_id INTEGER       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- pending | accepted | completed | rejected | cancelled | expired
  status           VARCHAR(20)   NOT NULL DEFAULT 'pending',
  note             TEXT          NULL,                         -- nota del cliente
  reject_reason    TEXT          NULL,
  cancel_reason    TEXT          NULL,
  hold_hours       INTEGER       NOT NULL DEFAULT 48,           -- plazo del apartado al aceptar
  warehouse_id     INTEGER       NULL REFERENCES inventory_warehouses(id) ON DELETE SET NULL,
  subtotal         NUMERIC(12,2) NOT NULL DEFAULT 0,
  total            NUMERIC(12,2) NOT NULL DEFAULT 0,
  pieces           NUMERIC(12,3) NOT NULL DEFAULT 0,
  sale_id          INTEGER       NULL REFERENCES sales(id) ON DELETE SET NULL,
  expires_at       TIMESTAMP(3)  NULL,
  accepted_at      TIMESTAMP(3)  NULL,
  completed_at     TIMESTAMP(3)  NULL,
  cancelled_at     TIMESTAMP(3)  NULL,
  created_at       TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS customer_orders_seller_idx   ON customer_orders (seller_user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_orders_customer_idx ON customer_orders (customer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_orders_company_idx  ON customer_orders (company_id, status);
CREATE INDEX IF NOT EXISTS customer_orders_expiry_idx   ON customer_orders (status, expires_at);

CREATE TABLE IF NOT EXISTS customer_order_lines (
  id              SERIAL PRIMARY KEY,
  order_id        INTEGER       NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
  catalog_item_id INTEGER       NULL REFERENCES catalog_items(id) ON DELETE SET NULL,
  variant_id      INTEGER       NOT NULL DEFAULT 0,             -- 0 = sin tallas/colores
  item_title      VARCHAR(255)  NOT NULL,
  variant_label   VARCHAR(140)  NULL,
  image_url       TEXT          NULL,
  quantity        NUMERIC(12,3) NOT NULL,
  unit_price      NUMERIC(10,2) NOT NULL,                      -- precio cobrado (con promoción si había)
  original_price  NUMERIC(10,2) NULL,                          -- precio sin promoción
  promo_name      VARCHAR(160)  NULL,
  line_total      NUMERIC(12,2) NOT NULL DEFAULT 0,
  tracked         BOOLEAN       NOT NULL DEFAULT TRUE           -- lleva inventario (se aparta)
);
CREATE INDEX IF NOT EXISTS customer_order_lines_order_idx ON customer_order_lines (order_id);

-- Anticipos (abonos) de un apartado. Cada abono es también una venta (sales, folio INT-) para que entre a Ingresos;
-- al entregar, la venta final cobra solo el resto (los anticipos van como "anticipos aplicados").
-- kind: anticipo | devolucion (si se cancela y se devuelve, la venta del anticipo pasa a cancelada).
CREATE TABLE IF NOT EXISTS customer_order_payments (
  id             SERIAL PRIMARY KEY,
  order_id       INTEGER       NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
  kind           VARCHAR(20)   NOT NULL DEFAULT 'anticipo',
  amount         NUMERIC(12,2) NOT NULL,
  payment_method VARCHAR(20)   NULL,                            -- efectivo | tarjeta | transferencia
  sale_id        INTEGER       NULL REFERENCES sales(id) ON DELETE SET NULL,
  status         VARCHAR(20)   NOT NULL DEFAULT 'paid',         -- paid | refunded | kept
  note           TEXT          NULL,
  user_id        INTEGER       NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS customer_order_payments_order_idx ON customer_order_payments (order_id);

-- Ajustes de pedidos por tienda. Sin fila = 48 h, sin anticipo mínimo, el anticipo se devuelve si se cancela.
CREATE TABLE IF NOT EXISTS customer_order_settings (
  company_id          INTEGER       PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  hold_hours          INTEGER       NOT NULL DEFAULT 48,
  accepts_orders      BOOLEAN       NOT NULL DEFAULT TRUE,
  min_deposit_percent NUMERIC(5,2)  NULL,                       -- anticipo mínimo en % del total
  min_deposit_amount  NUMERIC(12,2) NULL,                       -- o en pesos
  deposit_policy      VARCHAR(20)   NOT NULL DEFAULT 'refund',  -- refund | keep (si el cliente cancela o vence)
  updated_at          TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMIT;
