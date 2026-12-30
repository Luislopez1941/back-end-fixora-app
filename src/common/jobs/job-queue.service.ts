import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { getRedisClient } from '../redis/redis-connection';

/**
 * Cola de trabajos para tareas lentas que no deben hacer esperar a la persona
 * (notificaciones, avisos en tiempo real, limpiezas...). La petición responde de inmediato
 * y el trabajo se hace después, con reintentos.
 *
 * - Con REDIS_URL: la cola vive en Redis; sobrevive a reinicios y la reparten todas las copias del servidor.
 * - Sin Redis: cola en memoria del proceso (se pierde si el servidor se reinicia con trabajos pendientes).
 *
 * Uso:
 *   onModuleInit() { this.jobs.register('mi-trabajo', (payload) => this.hacerAlgo(payload)); }
 *   await this.jobs.enqueue('mi-trabajo', { ... });   // nunca lanza error
 */
type JobHandler = (payload: any) => Promise<unknown> | unknown;

interface QueuedJob {
  id: string;
  name: string;
  payload: any;
  attempts: number;
  maxAttempts: number;
  enqueuedAt: number;
}

const QUEUE_KEY = 'fixora:jobs';
const FAILED_KEY = 'fixora:jobs:failed';

@Injectable()
export class JobQueueService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(JobQueueService.name);
  private readonly handlers = new Map<string, JobHandler>();
  private readonly memory: QueuedJob[] = [];
  private readonly concurrency = Math.max(
    1,
    Number(process.env.JOB_CONCURRENCY) || 4,
  );
  private running = 0;
  private redis: any | null = null;
  private readonly workers: any[] = [];
  private stopped = false;

  register(name: string, handler: JobHandler) {
    this.handlers.set(name, handler);
  }

  async enqueue(
    name: string,
    payload: unknown,
    opts: { maxAttempts?: number } = {},
  ): Promise<void> {
    const job: QueuedJob = {
      id: randomUUID(),
      name,
      payload: payload ?? null,
      attempts: 0,
      maxAttempts: Math.max(1, opts.maxAttempts ?? 3),
      enqueuedAt: Date.now(),
    };
    await this.push(job);
  }

  async onApplicationBootstrap() {
    this.redis = await getRedisClient();
    if (!this.redis) {
      this.logger.log(
        `Cola de trabajos en memoria (${this.concurrency} a la vez)`,
      );
      this.drainMemory();
      return;
    }
    // Cada trabajador espera trabajos con BLPOP en su propia conexión
    for (let i = 0; i < this.concurrency; i++) {
      try {
        const conn = this.redis.duplicate();
        conn.on('error', (err: Error) =>
          this.logger.warn(`worker ${i}: ${err.message}`),
        );
        await conn.connect();
        this.workers.push(conn);
        void this.redisWorkerLoop(conn);
      } catch (error) {
        this.logger.warn(
          `No se pudo iniciar el trabajador ${i}: ${(error as Error).message}`,
        );
      }
    }
    // Lo que quedó en memoria mientras Redis conectaba, se pasa a Redis
    for (const job of this.memory.splice(0)) await this.push(job);
    this.logger.log(
      `Cola de trabajos en Redis (${this.workers.length} trabajadores)`,
    );
  }

  async onModuleDestroy() {
    this.stopped = true;
    await Promise.all(this.workers.map((c) => c.quit().catch(() => undefined)));
  }

  private async push(job: QueuedJob) {
    if (this.redis && this.workers.length) {
      try {
        await this.redis.rPush(QUEUE_KEY, JSON.stringify(job));
        return;
      } catch (error) {
        this.logger.warn(
          `Redis rPush falló, se usa memoria: ${(error as Error).message}`,
        );
      }
    }
    this.memory.push(job);
    this.drainMemory();
  }

  private drainMemory() {
    while (this.running < this.concurrency && this.memory.length) {
      const job = this.memory.shift()!;
      this.running++;
      setImmediate(() => {
        this.execute(job).finally(() => {
          this.running--;
          this.drainMemory();
        });
      });
    }
  }

  private async redisWorkerLoop(conn: any) {
    while (!this.stopped) {
      try {
        const res = await conn.blPop(QUEUE_KEY, 5);
        if (!res) continue;
        const job: QueuedJob = JSON.parse(res.element);
        await this.execute(job);
      } catch (error) {
        if (this.stopped) return;
        this.logger.warn(`worker: ${(error as Error).message}`);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }

  private async execute(job: QueuedJob) {
    const handler = this.handlers.get(job.name);
    if (!handler) {
      this.logger.error(`Trabajo sin manejador registrado: ${job.name}`);
      return;
    }
    const started = Date.now();
    try {
      await handler(job.payload);
      const ms = Date.now() - started;
      if (ms > 2000) this.logger.log(`${job.name} tardó ${ms}ms`);
    } catch (error) {
      job.attempts++;
      const message = (error as Error)?.message ?? String(error);
      if (job.attempts < job.maxAttempts) {
        const delay = Math.min(30_000, 1000 * 2 ** job.attempts);
        this.logger.warn(
          `${job.name} falló (intento ${job.attempts}/${job.maxAttempts}), reintento en ${delay}ms: ${message}`,
        );
        setTimeout(() => void this.push(job), delay);
      } else {
        this.logger.error(`${job.name} falló definitivamente: ${message}`);
        if (this.redis) {
          try {
            await this.redis.lPush(
              FAILED_KEY,
              JSON.stringify({ ...job, error: message, failedAt: Date.now() }),
            );
            await this.redis.lTrim(FAILED_KEY, 0, 999);
          } catch {
            // solo registro
          }
        }
      }
    }
  }
}
