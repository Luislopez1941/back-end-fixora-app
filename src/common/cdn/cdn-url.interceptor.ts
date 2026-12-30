import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Sirve las imágenes (y cualquier archivo público de Supabase Storage) desde una CDN.
 *
 * En la base de datos se guarda la URL original de Supabase; al responder, este interceptor cambia
 *   https://<proyecto>.supabase.co/storage/v1/object/public/...
 * por
 *   <CDN_PUBLIC_URL>/...
 * Así se puede cambiar o quitar la CDN sin tocar datos, y aplica también a las imágenes viejas.
 *
 * Se activa solo si existe la variable CDN_PUBLIC_URL (p. ej. https://cdn.fixora.mx), que debe ser una
 * "pull zone" de Cloudflare/BunnyCDN/CloudFront con origen en
 * https://<proyecto>.supabase.co/storage/v1/object/public
 */
export function buildCdnRewriter(
  supabaseUrl?: string,
  cdnUrl?: string,
): ((url: string) => string) | null {
  if (!supabaseUrl || !cdnUrl) return null;
  const from = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/`;
  const to = `${cdnUrl.replace(/\/+$/, '')}/`;
  if (from === to) return null;
  return (url: string) =>
    url.startsWith(from) ? to + url.slice(from.length) : url;
}

function rewriteDeep(
  value: any,
  rewrite: (url: string) => string,
  depth = 0,
): any {
  if (depth > 12 || value == null) return value;
  if (typeof value === 'string') {
    return value.length > 20 && value.startsWith('http')
      ? rewrite(value)
      : value;
  }
  if (Array.isArray(value)) {
    let changed = false;
    const out = value.map((v) => {
      const r = rewriteDeep(v, rewrite, depth + 1);
      if (r !== v) changed = true;
      return r;
    });
    return changed ? out : value;
  }
  // Solo objetos planos (no Date, Decimal de Prisma, Buffer, streams...)
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    let out: any = null;
    for (const key of Object.keys(value)) {
      const v = value[key];
      const r = rewriteDeep(v, rewrite, depth + 1);
      if (r !== v) {
        if (!out) out = { ...value };
        out[key] = r;
      }
    }
    return out ?? value;
  }
  return value;
}

@Injectable()
export class CdnUrlInterceptor implements NestInterceptor {
  constructor(private readonly rewrite: (url: string) => string) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(map((body) => rewriteDeep(body, this.rewrite)));
  }
}
