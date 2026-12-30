import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { getRedisClient } from '../redis/redis-connection';

/**
 * Caché de los datos más consultados.
 * - Con REDIS_URL: se guarda en Redis (compartido entre todas las copias del servidor).
 * - Sin Redis: en memoria del proceso (máx. MAX_MEMORY_ENTRIES, se borra lo más viejo).
 * `wrap` además junta peticiones iguales simultáneas: si 20 personas piden lo mismo a la vez,
 * se calcula una sola vez.
 */
const PREFIX = 'fixora:cache:';

/** No se guardan errores ni respuestas vacías. */
export const isCacheableResult = (value: any) =>
  value != null && !(typeof value === 'object' && value.status === 'error');
const MAX_MEMORY_ENTRIES = 2000;

@Injectable()
export class AppCacheService implements OnModuleInit {
  private readonly logger = new Logger(AppCacheService.name);
  private redis: any | null = null;
  private readonly memory = new Map<
    string,
    { value: any; expiresAt: number }
  >();
  private readonly inFlight = new Map<string, Promise<any>>();

  async onModuleInit() {
    this.redis = await getRedisClient();
  }

  async get<T>(key: string): Promise<T | undefined> {
    if (this.redis) {
      try {
        const raw = await this.redis.get(PREFIX + key);
        return raw == null ? undefined : (JSON.parse(raw) as T);
      } catch (error) {
        this.logger.warn(`get ${key}: ${(error as Error).message}`);
      }
    }
    const hit = this.memory.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt < Date.now()) {
      this.memory.delete(key);
      return undefined;
    }
    return hit.value as T;
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (value === undefined) return;
    if (this.redis) {
      try {
        await this.redis.set(PREFIX + key, JSON.stringify(value), {
          EX: Math.max(1, Math.round(ttlSeconds)),
        });
        return;
      } catch (error) {
        this.logger.warn(`set ${key}: ${(error as Error).message}`);
      }
    }
    if (this.memory.size >= MAX_MEMORY_ENTRIES) {
      const oldest = this.memory.keys().next().value;
      if (oldest !== undefined) this.memory.delete(oldest);
    }
    this.memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  /** Devuelve lo guardado o lo calcula con `fn` y lo guarda `ttlSeconds`. `shouldCache` evita guardar errores. */
  async wrap<T>(
    key: string,
    ttlSeconds: number,
    fn: () => Promise<T>,
    shouldCache: (value: T) => boolean = () => true,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== undefined) return cached;
    const pending = this.inFlight.get(key);
    if (pending) return pending as Promise<T>;
    const promise = (async () => {
      const value = await fn();
      if (shouldCache(value)) await this.set(key, value, ttlSeconds);
      return value;
    })().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  /**
   * Cachea un método de un servicio sin tocar su código:
   *   cache.cacheMethod(this, 'findPublicProfile', (id) => `public-profile:${id}`, 60);
   * Solo se guardan respuestas válidas (no `status: 'error'`, ni null/undefined).
   */
  cacheMethod(
    target: any,
    method: string,
    key: (...args: any[]) => string,
    ttlSeconds: number,
    shouldCache: (value: any) => boolean = isCacheableResult,
  ) {
    const original = target[method].bind(target);
    target[method] = (...args: any[]) =>
      this.wrap(key(...args), ttlSeconds, () => original(...args), shouldCache);
  }

  /** Después de que `method` termina, borra las llaves indicadas (p. ej. al editar un perfil). */
  invalidateAfter(target: any, method: string, keys: (...args: any[]) => string[]) {
    const original = target[method].bind(target);
    target[method] = async (...args: any[]) => {
      try {
        return await original(...args);
      } finally {
        await Promise.all(keys(...args).map((k) => (k.endsWith('*') ? this.delByPrefix(k.slice(0, -1)) : this.del(k))));
      }
    };
  }

  async del(key: string): Promise<void> {
    this.memory.delete(key);
    if (this.redis) {
      try {
        await this.redis.del(PREFIX + key);
      } catch (error) {
        this.logger.warn(`del ${key}: ${(error as Error).message}`);
      }
    }
  }

  /** Borra todas las llaves que empiezan con `prefix` (p. ej. al editar algo que aparece en varias respuestas). */
  async delByPrefix(prefix: string): Promise<void> {
    for (const key of [...this.memory.keys()])
      if (key.startsWith(prefix)) this.memory.delete(key);
    if (!this.redis) return;
    try {
      const keys: string[] = [];
      for await (const key of this.redis.scanIterator({
        MATCH: `${PREFIX}${prefix}*`,
        COUNT: 200,
      })) {
        keys.push(...(Array.isArray(key) ? key : [key]));
      }
      if (keys.length) await this.redis.del(keys);
    } catch (error) {
      this.logger.warn(`delByPrefix ${prefix}: ${(error as Error).message}`);
    }
  }
}
