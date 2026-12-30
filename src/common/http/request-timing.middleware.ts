import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/**
 * Mide cada petición, siempre activo (con o sin OpenTelemetry):
 * - Agrega la cabecera `Server-Timing: app;dur=123.4` (se ve en las herramientas de red).
 * - Registra en el log las peticiones que tardan más de SLOW_REQUEST_MS (por defecto 800 ms)
 *   con su ruta (sin parámetros de consulta, para no exponer datos), método y estado.
 */
const logger = new Logger('Lentas');
const SLOW_MS = Number(process.env.SLOW_REQUEST_MS) || 800;

export function requestTimingMiddleware(req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint();
  const elapsed = () => Number(process.hrtime.bigint() - start) / 1e6;

  const originalWriteHead = res.writeHead;
  res.writeHead = function (this: Response, ...args: any[]) {
    if (!res.headersSent) res.setHeader('Server-Timing', `app;dur=${elapsed().toFixed(1)}`);
    return (originalWriteHead as any).apply(this, args);
  } as any;

  res.on('finish', () => {
    const ms = elapsed();
    if (ms < SLOW_MS) return;
    const path = (req.originalUrl || req.url || '').split('?')[0];
    logger.warn(`🐢 ${req.method} ${path} → ${res.statusCode} en ${ms.toFixed(0)} ms`);
  });
  next();
}
