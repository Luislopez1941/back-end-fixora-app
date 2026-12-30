# Rendimiento — back-end-fixora-app (30-oct-2026)

Meta: respuestas < 1 s con 100 → 10,000 usuarios activos, muchos chats, mensajes y notificaciones.

## Hallazgo principal: la latencia, no el volumen
- Las tablas hoy son chicas (decenas de filas). Desde la Mac de desarrollo, **cada consulta a Supabase tarda
  ~400–520 ms ida y vuelta** (medido con `SELECT 1` por el pooler `:6543`). Un endpoint que hace 4 consultas en
  serie tarda ~2 s aunque cada consulta sea instantánea.
- Por eso lo que más ayuda hoy: **menos consultas por petición y en paralelo**, y **no mandar datos de más**.
- En producción el backend debe correr **en la misma región que la base** (Supabase `us-east-1`): ahí cada
  consulta tarda ~1–5 ms en lugar de ~450 ms. Es el cambio con mayor impacto y no requiere código.

## Cambios hechos (seguros, mismos contratos de API)
| Cambio | Dónde |
|---|---|
| `relationJoins` de Prisma: los `include` se resuelven con JOIN en **una** consulta (antes una por relación) | `prisma/schema.prisma` (generator) |
| Búsqueda de trabajos: quitadas 2 consultas de depuración (leía 10 trabajos y contaba toda la tabla para imprimirlos), página + total en paralelo, **sin imágenes base64** (opcional `includeImages: true`) | `job/job.service.ts`, `dto/search-jobs.dto.ts` |
| Propuestas del profesional: quitada la consulta "todas sin filtro" de depuración, propuestas y trabajos en paralelo, sin imágenes en el listado | `job-proposal/job-proposal.service.ts` |
| Trabajos del profesional: sin imágenes en el listado, sin volcar el JSON a la consola | `job/job.service.ts` |
| Perfil: las propuestas de las reseñas en **1** consulta (antes 1 por reseña, N+1) | `user/user.service.ts` |
| Notificaciones: **paginación por cursor** (50 más recientes; `?cursor=<next_cursor>&limit=`), contador de no leídas con `count` en paralelo (antes contaba la lista en memoria) | `notification/*` |
| Citas (todas / próximas / historial): validar usuario y leer citas en paralelo | `reservation/reservation.service.ts` |
| Chat: no leídos de todos los chats con **1** `groupBy` (antes 1 consulta por chat); total de no leídos con 1 `count` (antes buscaba primero todos los chats) | `socket/socket.service.ts` |

### Mediciones (backend local → Supabase, mismo usuario)
| Endpoint | Antes | Después | Tamaño antes → después |
|---|---|---|---|
| `POST job/search-jobs` (20) | 2.16 s | 0.44 s | 250 KB → 1.5 KB |
| `GET job-proposal/professional/:id` | 1.93 s | 0.56–0.78 s | 7.1 KB |
| `GET reservation/upcoming/user/:id` | 1.49 s | 0.67 s | 4.3 KB |
| `GET user/get-user-by-id-my-profile/...` | 1.20 s | 0.38 s | 1.7 KB |
| `GET job/professional/:id` | 0.73 s | 0.34 s | 5.1 KB |
| `GET notification/get-notifications-by-user/:id` | 0.70 s | 0.46 s | 8.1 KB |
Con el backend en la misma región que la base, todos deberían quedar en < 100–200 ms.

## Índices (para cuando crezca) — **sin aplicar**
`prisma/performance_indexes.sql` (17 índices, `CREATE INDEX CONCURRENTLY IF NOT EXISTS`, no bloquea ni cambia
datos) y los mismos `@@index` en `schema.prisma`: chats por participante, mensajes por chat+fecha y no leídos por
receptor+estado, trabajos por profesional/estado/fecha, propuestas por receptor/emisor+estado, citas por
profesional/cliente+estado+fecha, notificaciones por usuario+leída y usuario+id (cursor), reseñas por autor.
Postgres **no** crea índices solos en las llaves foráneas: sin estos, con 1 M de mensajes o 500 k notificaciones
cada consulta recorre la tabla completa.
Aplicar: en el editor SQL de Supabase ejecutar el archivo (una sentencia a la vez si lo pide).

## Pendiente para 10,000 usuarios
1. **Imágenes en base64 dentro de la base** (`jobs.images`, `JobProposal.images`, fotos): moverlas a Supabase
   Storage/CDN y guardar solo URLs. Hoy un trabajo con 1 foto pesa ~250 KB por fila.
2. Pool de conexiones: en `DATABASE_URL` agregar `connection_limit` (p. ej. 10 por instancia) además de
   `pgbouncer=true`; `DIRECT_URL` solo para migraciones (ya está).
3. Búsqueda de trabajos con `contains`/ILIKE: índice `pg_trgm` (GIN) en título/descripción/categoría o búsqueda
   de texto completo.
4. Paginación por cursor también en: mensajes de un chat, lista de chats, movimientos del monedero, historial de
   citas y trabajos (hoy devuelven todo).
5. Contadores (no leídos de chat y notificaciones) en caché (Redis) o columnas precalculadas si el conteo se vuelve
   pesado; invalidar al leer/recibir.
6. Logs: muchos endpoints imprimen objetos completos con `JSON.stringify` (job.service: 39 logs, job-proposal: 54).
   Usar un logger con niveles y apagarlos en producción.
7. Escalado: varias instancias del backend detrás de un balanceador + adaptador Redis para Socket.IO; réplica de
   lectura si la base se satura.
8. Medir con datos sintéticos (10 k usuarios, 1 M mensajes) en un Postgres local desechable antes de lanzar.
