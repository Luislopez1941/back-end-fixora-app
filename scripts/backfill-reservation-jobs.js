/**
 * Crea el trabajo (Trabajos > Activos) de las citas que ya estaban "en curso" antes de que existiera esa lógica.
 * Idempotente: si la cita ya tiene trabajo, no crea otro. Requiere haber compilado (npm run build / nest start).
 * Uso: node scripts/backfill-reservation-jobs.js
 */
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/src/app.module');
const { ReservationService } = require('../dist/src/apis/reservation/reservation.service');
const { PrismaService } = require('../dist/src/prisma/prisma.service');

(async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const prisma = app.get(PrismaService);
  const reservations = app.get(ReservationService);
  const started = await prisma.reservation.findMany({ where: { status: 'in_progress' }, select: { id: true } });
  for (const { id } of started) {
    const jobId = await reservations.ensureJobForReservation(id);
    console.log(`Cita ${id} → trabajo ${jobId}`);
  }
  await app.close();
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
