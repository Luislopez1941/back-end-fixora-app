import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

/**
 * Adaptador de Socket.IO que comparte salas y eventos entre todas las copias del servidor (PM2 en clúster) usando Redis.
 * Sin él, cada copia solo conoce a los usuarios conectados a ella: un mensaje enviado desde la copia A no llega a un
 * usuario conectado a la copia B.
 *
 * Se activa solo si existe REDIS_URL y están instalados `@socket.io/redis-adapter` y `redis`. Si falta algo, el
 * servidor arranca igual con el adaptador en memoria (correcto mientras corra UNA sola copia; ver ecosystem.config.js).
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private adapterConstructor: ((nsp: any) => any) | null = null;

  constructor(app: INestApplicationContext) {
    super(app);
  }

  /** Devuelve true si quedó conectado a Redis. */
  async connectToRedis(url: string | undefined): Promise<boolean> {
    if (!url) {
      this.logger.warn('REDIS_URL no está configurado: Socket.IO usa memoria local (corre una sola copia del servidor).');
      return false;
    }
    try {
      // require dinámico: si los paquetes no están instalados, el servidor sigue funcionando sin Redis
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { createClient } = require('redis');
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { createAdapter } = require('@socket.io/redis-adapter');
      const pubClient = createClient({ url });
      const subClient = pubClient.duplicate();
      pubClient.on('error', (err: Error) => this.logger.error(`Redis (pub): ${err.message}`));
      subClient.on('error', (err: Error) => this.logger.error(`Redis (sub): ${err.message}`));
      await Promise.all([pubClient.connect(), subClient.connect()]);
      this.adapterConstructor = createAdapter(pubClient, subClient, { requestsTimeout: 3000 });
      this.logger.log('Socket.IO conectado a Redis: salas compartidas entre todas las copias del servidor.');
      return true;
    } catch (error: any) {
      this.logger.error(
        `No se pudo activar Redis para Socket.IO (${error?.message ?? error}). Se usa memoria local: corre una sola copia.`,
      );
      this.adapterConstructor = null;
      return false;
    }
  }

  createIOServer(port: number, options?: ServerOptions): any {
    const server = super.createIOServer(port, options);
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }
    return server;
  }
}
