import { Logger } from '@nestjs/common';

/**
 * Conexión opcional a Redis compartida por la caché y la cola de trabajos.
 * Solo se usa si existe REDIS_URL y el paquete `redis` está instalado; si no, devuelve null
 * y cada servicio trabaja en memoria (funciona igual con una sola copia del servidor).
 */
let connecting: Promise<any | null> | null = null;
const logger = new Logger('Redis');

export function getRedisClient(): Promise<any | null> {
  if (connecting) return connecting;
  connecting = (async () => {
    const url = process.env.REDIS_URL;
    if (!url) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createClient } = require('redis');
      const client = createClient({
        url,
        socket: {
          connectTimeout: 5000,
          reconnectStrategy: (n: number) => Math.min(n * 200, 5000),
        },
      });
      client.on('error', (err: Error) => logger.warn(`Redis: ${err.message}`));
      await client.connect();
      logger.log('Conectado a Redis (caché y cola de trabajos)');
      return client;
    } catch (error) {
      logger.warn(
        `Redis no disponible, se usa memoria: ${(error as Error).message}`,
      );
      return null;
    }
  })();
  return connecting;
}
