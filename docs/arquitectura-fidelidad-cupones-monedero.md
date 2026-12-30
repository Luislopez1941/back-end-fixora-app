# Fidelidad, descuentos, cupones y monedero — arquitectura (app ↔ ERP)

**Decisión (Jorge, 29-oct-2026):** los cuatro módulos viven por ahora en `back-end-fixora-app` con tablas y lógica
propias. Si más adelante se migra al ERP (`back-end-fixora-erp`), todo debe poder sincronizarse con él. Este
documento es análisis y plan: no hay migraciones aplicadas ni sincronización implementada.

## 1. Inventario

### back-end-fixora-app (`prisma/schema.prisma`)
| Módulo | Tablas | API | Pantallas |
|---|---|---|---|
| Fidelidad (clientes de cada profesional: "N visitas = premio") | `loyalty_programs`, `loyalty_progress` (enum `LoyaltyRewardType`: `free_visit`, `discount_percent`, `discount_fixed`) | `src/apis/loyalty-program/` — `POST upsert`, `GET professional/:id`, `PATCH :id`, `GET progress/client/:id[/professional/:id]` | fixora_worker `src/components/private/profile/LoyaltySettings.tsx` |
| Promociones / descuentos | `catalog_promotions` (scope `all_catalog`/`category`/`item`, `discount_type` %/fijo, vigencia, `max_uses`, `used_count`) | **ninguna** | ninguna |
| Cupones | `catalog_coupons` (código único, %/fijo, mínimo, tope, vigencia, `max_uses`, `max_uses_per_user`, ligado opcional a promoción/categoría/servicio), `catalog_coupon_redemptions` (cupón, usuario, `reservation_id`, monto) | **ninguna** | ninguna |
| Monedero | `wallets`, `wallet_transactions` (fase 1, **tablas sin crear en la base**) | `src/apis/wallet/` — `GET wallet/me`, `GET wallet/me/transactions` | fixora_worker `profile/wallet/Wallet.tsx` |
| Catálogo ya ligado al ERP | `catalog_categories.erp_category_id/erp_company_id/erp_branch_id/is_erp_synced/erp_synced_at`, `catalog_items.erp_item_id/...` | `src/apis/erp-integration/` (`erp_connections`: usuario ↔ `erp_client_user_id`, `erp_company_id`, `erp_branch_id`) | ProfileEdit (conexión ERP) |

### back-end-fixora-erp (`prisma/schema.prisma`)
- **No hay modelos** de fidelidad, promociones, cupones ni monedero. Solo existen los **permisos/menú**
  "Descuentos y promociones › Promociones / Cupones" en `src/common/modules-taxonomy.generated.ts` (y su copia en
  `fixora-erp/src/core/modules/taxonomy.generated.ts`), sin pantallas ni tablas.
- Descuentos existentes: `Item.discountPercent` (descuento fijo por artículo) y `discount` por línea/documento en
  ventas, cotizaciones, pedidos y compras.
- `Customer` (clientes del ERP), `CreditAccount` / `CreditMovement`: **crédito a clientes = cuentas por cobrar**
  (lo que el cliente debe), no saldo a favor. No sirve como monedero.
- Sincronización: `SyncOutbox` (`entity`, `operation`, `localId`, `payload`, `attempts`, `syncedAt`) + `src/sync-outbox/`
  (patrón outbox, hoy solo ventas hacia el admin) y multi-tenant por base de datos (`src/tenant-connection/`).

**Conclusión:** la app es hoy la más avanzada en estos módulos. Cuando se sincronice, el ERP tendrá que **crear**
sus modelos de promoción/cupón/fidelidad/saldo a favor (idealmente con el mismo contrato de este documento).

## 2. Diseño de lo que falta en la app

Principio: **un solo motor de precio** que calcula el total de una reserva/venta aplicando, en orden fijo,
promoción automática → cupón → recompensa de fidelidad → pago con saldo del monedero, y deja guardado el desglose.

### (a) Fidelidad
- Mantener lo actual (programa del profesional para sus clientes). Completar: **canje** de la recompensa en la
  reserva (hoy solo se cuenta el progreso), con registro del canje.
- Nueva opción de recompensa: `wallet_credit` (acredita saldo promocional al cliente en el monedero).
- Puntos/niveles **del profesional** (gamificación): tabla aparte `pro_points_ledger` (append-only como el monedero),
  no mezclar con el saldo en pesos.

### (b) Descuentos y promociones (`catalog_promotions`, ya existe)
- API CRUD del dueño (profesional/empresa) + listado público por profesional.
- Aplicación automática en la reserva si está vigente y aplica al servicio/categoría.
- Campos a agregar: `funded_by` (`professional`|`fixora`|`partner`: quién absorbe el descuento),
  `stackable` (si se combina con cupón), `days_of_week`/horario opcional ("martes 2x1").

### (c) Cupones (`catalog_coupons` + `catalog_coupon_redemptions`, ya existen)
- API: crear/desactivar (dueño), **validar** (`POST coupons/validate` con código + servicio + cliente → descuento
  calculado) y **canjear** dentro de la misma transacción que crea la reserva/venta.
- Canje atómico: incrementar `used_count` con condición `used_count < max_uses` y contar usos por usuario en la
  misma transacción; `redemption` con clave única (`coupon_id`, `reservation_id`).
- Efecto en precio, ventas e ingresos: guardar en la reserva/venta el **precio original, descuentos y total**;
  Ingresos cuenta el total cobrado. Cortesía = $0 (no aplica cupón). Precio variable: el cupón se aplica cuando se
  fija el precio (al completar), no al reservar.
- Campos a agregar en redemption: `sale_id`, `status` (`reserved`|`applied`|`reverted`) para revertir si se cancela.

### (d) Monedero (fase 1 hecha)
- Fuentes de saldo promocional: reglas actuales (perfil, primer trabajo, hitos), recompensas de fidelidad
  `wallet_credit`, reembolsos de cupones, ajustes de admin.
- Usos (cuando existan): destacar perfil/propuesta, y en fase 2 pagar comisión/membresía.
- Saldo del **cliente**: el mismo modelo sirve (cuenta por usuario); el uso en reservas va al final del motor de precio.

## 3. Preparado para sincronizar con el ERP (registro hecho; envío NO implementado)

**Estado actual (hecho en la app):**
- Tabla `sync_outbox` + `src/apis/sync-outbox/` (`SyncOutboxService.enqueue`). Se registra un evento al crear, editar o
  desactivar promociones (`promotion`) y cupones (`coupon`), y al guardar las reglas de descuento
  (`discount_settings`) y la configuración de fidelidad (`loyalty_config`). `payload` = registro completo.
- El registro es "mejor esfuerzo" y va **después** del cambio, no en su transacción: mientras la tabla no exista en la
  base, no rompe nada. Cuando el SQL esté aplicado se puede mover dentro de la transacción.
- `discount_meta` ya trae `uuid`, `source_system`, `external_id`, `version`, `deleted_at`, `synced_at`.
- Canjes de cupón (`catalog_coupon_redemptions`), movimientos del monedero (`wallet_transactions`, con
  `idempotency_key`) y visitas (`loyalty_visits`) son de solo-agregar: el ERP los lee por `id`/`created_at`, no van al
  outbox.
- SQL: `prisma/fidelidad_descuentos_monedero.sql` (tablas) y `prisma/performance_indexes.sql` (índices).
- Falta (cuando se conecte el ERP): el worker que toma `status = 'pending'`, lo envía con `event_id` como clave de
  idempotencia y marca `sent`/`failed` (+`attempts`, `last_error`); y los modelos espejo en el ERP.


### Columnas comunes (agregar a promociones, cupones, canjes, programas/progreso de fidelidad, wallets, movimientos)
| Campo | Uso |
|---|---|
| `uuid` (único, generado en la app) | id global estable entre sistemas |
| `external_id` + `external_system` (`'erp'`) | id del registro en el ERP |
| `source_system` (`'app'`/`'erp'`) | quién lo creó (fuente de verdad) |
| `updated_at` (real, con `@updatedAt`) y `deleted_at` (soft delete) | sincronización incremental |
| `version` (int, +1 en cada cambio) | detectar conflictos |
| `synced_at` | última sincronización correcta |

### Outbox de eventos (tabla `sync_outbox` en la app, compatible con el patrón del ERP)
`event_id` (uuid, idempotencia), `entity`, `entity_uuid`, `operation` (`create`/`update`/`delete`), `payload` (JSON
completo de la versión), `version`, `tenant` (`erp_client_user_id`/`erp_company_id`), `status` (`pending`/`sent`/
`failed`), `attempts`, `last_error`, `created_at`, `sent_at`. Se escribe **en la misma transacción** que el cambio;
un worker lo envía al ERP y el ERP responde idempotente por `event_id`.

### Mapeo de entidades
| App | ERP |
|---|---|
| Profesional/empresa con `erp_connections` | Tenant (base por cliente, `erp_client_user_id`) + `Company`/`Branch` |
| Cliente de la app (`users`) | `Customer` del tenant (crear por email/teléfono; guardar el id en un mapa `erp_customer_links`) |
| `catalog_items` / `catalog_categories` | `Item` / `Category` (ya mapeado con `erp_item_id`/`erp_category_id`) |
| `catalog_promotions` | Promoción del ERP (**por crear**) |
| `catalog_coupons` / `redemptions` | Cupón / uso de cupón del ERP (**por crear**) |
| `loyalty_programs` / `loyalty_progress` | Programa/saldo de fidelidad del cliente en el ERP (**por crear**) |
| `wallets` / `wallet_transactions` | "Saldo a favor" del cliente en el ERP (**por crear**; no usar `CreditAccount`, que es deuda) |
| Ventas de citas (`sales`) | `Sale` del ERP (con descuentos por línea) |

### Fuente de verdad (resolución de conflictos)
- Promociones, cupones y programas: **el sistema donde se crean** (`source_system`); el otro solo refleja. Si se
  editan en ambos, gana la `version` mayor y se registra el conflicto.
- Canjes de cupón, movimientos del monedero y progreso de fidelidad: **append-only** con clave de idempotencia →
  se sincronizan como eventos, nunca se sobrescriben; los saldos se recalculan sumando.
- Precios y catálogo: el ERP (como hoy).

## 4. Orden de implementación (esfuerzo relativo)
1. **Columnas de sincronización + outbox (sin envío)** en las tablas existentes — S.
2. **Cupones**: API validar/canjear + pantalla en fixora_worker (crear) + campo en la reserva de fixora — M.
3. **Promociones**: API + pantalla + aplicación automática en la reserva — M.
4. **Motor de precio** único con desglose guardado en reserva/venta e Ingresos — M/L.
5. **Canje de fidelidad** en la reserva + recompensa `wallet_credit` — S/M.
6. Monedero: activar tablas, pruebas y primer uso (destacar) — S/M.
7. (Cuando se migre) modelos espejo en el ERP + worker que envía el outbox + importación desde el ERP — L.

## 5. Riesgos
- **Fiscal/legal**: los descuentos deben reflejarse en el ticket/CFDI como descuento (no como pago); el saldo
  promocional no retirable no es dinero, pero un saldo retirable sí cae en Ley Fintech; promociones con sorteo
  requieren permiso de SEGOB; términos y condiciones visibles en cada cupón/promoción (PROFECO).
- **Doble descuento**: sin motor de precio único se pueden sumar promoción + cupón + fidelidad; definir orden y
  `stackable`.
- **Abuso de cupones**: límites por usuario, por dispositivo/teléfono, vigencia corta, códigos no adivinables para
  cupones de alto valor, bloqueo por cuenta nueva.
- **Concurrencia en canjes**: incremento condicional de `used_count` + clave única de canje (mismo patrón que el
  monedero).
- **Precio variable y cortesía**: el descuento se calcula sobre el precio final, nunca sobre $0 o "a convenir".
- **Sincronización**: duplicados (se evitan con `uuid`/`event_id`), reloj distinto entre servidores (usar `version`),
  multi-tenant (cada evento lleva su tenant; nunca mezclar bases).

## 6. Preguntas abiertas (decide Jorge)
1. ¿Quién paga los descuentos y cupones: el profesional, Fixora o un aliado? ¿Fixora puede crear cupones globales?
2. ¿Se pueden combinar promoción + cupón + fidelidad en una misma reserva? ¿Con tope?
3. ¿Los cupones son del profesional (para sus clientes), de Fixora (para todos) o ambos?
4. ¿El monedero también es para clientes (saldo a favor para pagar reservas) o solo profesionales?
5. ¿La fidelidad sigue siendo "N visitas = premio" o se pasa a puntos por monto gastado?
6. Al migrar al ERP: ¿quién será la fuente de verdad de promociones/cupones, la app o el ERP?
7. ¿Vigencia del saldo promocional (por ejemplo 6 meses)?

## 7. Implementado (30-oct-2026): promociones y cupones
- Backend `src/apis/promotions/` (sin migración: usa `catalog_promotions`, `catalog_coupons`,
  `catalog_coupon_redemptions`, que ya existen en la base).
  - Dueño (token): `GET/POST promotions/mine`, `PATCH/DELETE promotions/mine/:id`, `GET/POST promotions/coupons/mine`,
    `PATCH/DELETE promotions/coupons/mine/:id`, `GET promotions/coupons/mine/:id/redemptions`. "Borrar" = desactivar.
  - Público: `GET promotions/professional/:id/active`, `POST promotions/coupons/validate`.
  - Reserva (`POST reservation/create` acepta `coupon_code`): en una sola transacción resuelve el descuento, suma el
    uso con condición de límite (dos reservas no pasan el límite), crea la reserva y registra el canje (una vez por
    reserva). El descuento queda en `reservations.payment_snapshot.discount`
    (`source`, `promotion_id`, `coupon_id`, `name`, `code`, `discount_type`, `discount_value`, `original_cents`,
    `amount_cents`, `final_cents`).
  - Venta: `completeWork` y las ventas creadas al pagar/cerrar la cita usan ese descuento (línea del servicio con
    precio de lista, `discount_total`, total con descuento). El trabajo ligado a la cita usa el precio con descuento.
- Reglas: sin acumular (con cupón → cupón; sin cupón → promoción vigente más favorable); solo al servicio (no a
  materiales); sin descuento en cortesía, precio variable o sin servicio; centavos enteros, redondeo al centavo
  (mitad hacia arriba); precio final nunca negativo. Pruebas: `npx jest src/apis/promotions`.
- Pendiente: columnas de sincronización (uuid/external_id/source_system/version/deleted_at) y outbox; código de
  cupón único global (el esquema actual lo exige así, no por profesional); revertir el canje si se cancela la cita.
