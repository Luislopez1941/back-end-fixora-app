import * as zlib from 'zlib';
import type { NextFunction, Request, Response } from 'express';

/**
 * Compresión Brotli/Gzip de las respuestas (JSON, texto, HTML...).
 * - Brotli si el cliente lo acepta (≈15-25% más ligero que gzip), si no Gzip.
 * - Solo respuestas de más de `threshold` bytes y tipos de texto (las imágenes ya vienen comprimidas).
 * - Si está instalado el paquete `compression` se usa ese (también comprime respuestas en streaming);
 *   si no, este middleware con zlib de Node (no requiere instalar nada).
 */
const COMPRESSIBLE = /json|text|javascript|xml|svg|html/i;

export function createCompressionMiddleware(threshold = 1024) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const compression = require('compression');
    return compression({
      threshold,
      // Brotli calidad 4: muy buena compresión sin gastar CPU como la calidad 11
      brotli: { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
    });
  } catch {
    return builtinCompression(threshold);
  }
}

function pickEncoding(header: string | undefined): 'br' | 'gzip' | null {
  const accept = (header || '').toLowerCase();
  if (/\bbr\b/.test(accept)) return 'br';
  if (/\bgzip\b/.test(accept)) return 'gzip';
  return null;
}

export function builtinCompression(threshold = 1024) {
  return (req: Request, res: Response, next: NextFunction) => {
    const encoding = pickEncoding(req.headers['accept-encoding'] as string | undefined);
    if (!encoding || req.method === 'HEAD') return next();

    const originalSend = res.send.bind(res);
    res.send = ((body?: any) => {
      try {
        if (
          res.headersSent ||
          res.getHeader('Content-Encoding') ||
          body == null ||
          !(typeof body === 'string' || Buffer.isBuffer(body))
        ) {
          return originalSend(body);
        }
        if (typeof body === 'string' && !res.getHeader('Content-Type')) res.type('html');
        const type = String(res.getHeader('Content-Type') || '');
        const input = typeof body === 'string' ? Buffer.from(body) : body;
        if (input.length < threshold || !COMPRESSIBLE.test(type)) return originalSend(body);

        const output =
          encoding === 'br'
            ? zlib.brotliCompressSync(input, {
                params: {
                  [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
                  [zlib.constants.BROTLI_PARAM_SIZE_HINT]: input.length,
                },
              })
            : zlib.gzipSync(input, { level: 6 });

        res.setHeader('Content-Encoding', encoding);
        res.append('Vary', 'Accept-Encoding');
        res.removeHeader('Content-Length');
        return originalSend(output);
      } catch {
        return originalSend(body);
      }
    }) as any;
    next();
  };
}
