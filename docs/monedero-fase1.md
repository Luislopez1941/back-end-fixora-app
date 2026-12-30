# Monedero — Fase 1 (crédito promocional)

Saldo en pesos dentro de la app, **separado de los puntos/fidelidad**. En la fase 1 solo existe crédito
**promocional**: se usa dentro de Fixora y **no se puede retirar**. No se mueve dinero real.

## Modelo
- `wallets`: una cuenta por usuario (`user_id` único), saldos por cubo en **centavos enteros**:
  `promotional_balance_cents` y `withdrawable_balance_cents` (este último siempre 0 en fase 1). CHECK de no negativos.
- `wallet_transactions`: libro **append-only** (no se edita ni borra; las correcciones son movimientos nuevos).
  Campos: cubo, tipo (`bonus`, `reward`, `refund`, `admin_adjustment`, `spend`, `expiration`), `amount_cents`
  (+ entra / − sale), `balance_after_cents`, motivo, referencia (tipo + id), `idempotency_key` **única**,
  metadatos, `created_by`, `expires_at`, fecha.
- Cada movimiento actualiza el saldo en la **misma transacción** con una actualización condicional (si el saldo no
  alcanza, no cambia nada) → sin saldo negativo ni doble gasto con concurrencia. La misma clave de idempotencia
  nunca crea dos movimientos (también con dos peticiones simultáneas).

## Reglas automáticas (montos en `src/apis/wallet/wallet.rules.ts`)
| Regla | Monto | Clave |
|---|---|---|
| Perfil completo (foto, descripción y ≥1 especialidad) | $50 | `profile_complete:<user>` |
| Primer trabajo/cita completado y pagado | $30 | `first_paid_job:<user>` |
| Cada 10 trabajos/citas completados | $100 | `milestone:<user>:<n>` |

Trabajos completados = citas completadas + trabajos pagados **que no vienen de una cita** (una cita con trabajo
ligado cuenta una sola vez). Las reglas se evalúan al completar una cita, al confirmar el pago de un trabajo y al
abrir el monedero.

## Endpoints (requieren token: cada usuario solo ve su monedero)
- `GET /wallet/me` → saldo, reglas, progreso al siguiente hito.
- `GET /wallet/me/transactions?page=&limit=&kind=&from=&to=` → movimientos paginados.
- **No hay** endpoints de recarga, pago ni retiro.
- Administración: `node scripts/wallet-credit.js <userId> <pesos> "<motivo>" <clave-unica> [adminUserId]`.

## Consumos
`WalletService.debit()` y el tipo `spend` están listos, pero **todavía no hay en qué gastar**: la app no tiene la
función de "destacar perfil/propuesta". Cuando exista, se descuenta con una clave de idempotencia por compra.

## Pendiente
- Vigencia del crédito promocional: `expires_at` existe pero no se usa todavía (falta el proceso que genere
  movimientos `expiration`).
- **Fase 2 (dinero real)**: proveedor de pagos (Mercado Pago, Stripe, Conekta…), KYC del profesional, retiros a
  cuenta bancaria, retenciones fiscales (ISR/IVA de plataformas digitales), revisión legal (Ley Fintech: fondos de
  pago electrónico). Nada de esto está implementado.

## Instalación
La base de datos no se modificó. Para crear las tablas (aditivo, no toca datos existentes):
`npx prisma db push` (o correr `prisma/wallet_phase1.sql`), y reiniciar el backend.
