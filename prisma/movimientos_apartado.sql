-- Permite los movimientos de inventario de pedidos apartados.
-- APLICADA 2026-12-29 en Supabase. Solo amplía la lista de tipos permitidos (aditivo).
-- Correr con: npx prisma db execute --file prisma/movimientos_apartado.sql --schema prisma/schema.prisma
BEGIN;
ALTER TABLE inventory_movements DROP CONSTRAINT IF EXISTS inventory_movements_type_check;
ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_type_check
  CHECK (type IN ('entrada', 'venta', 'ajuste', 'devolucion', 'traspaso_salida', 'traspaso_entrada', 'apartado', 'apartado_liberado'));
COMMIT;
