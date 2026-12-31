import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

/**
 * Sesión de la app (el mismo JWT que firma /auth). Se usa en las rutas que antes no pedían sesión.
 * Tiene su propio JwtService con el mismo secreto que los demás módulos, para no tener que registrar
 * JwtModule en cada uno.
 */
const jwt = new JwtService({
  secret: process.env.JWT_SECRET || 'tu-secreto-super-secreto',
});

export type AuthedRequest = {
  headers: Record<string, string | string[] | undefined>;
  user: { sub: number | string; [k: string]: unknown };
};

function readToken(req: { headers: Record<string, unknown> }): string | null {
  const header = req.headers?.authorization;
  if (typeof header !== 'string' || !header) return null;
  return header.startsWith('Bearer ') ? header.slice(7) : header;
}

/** Verifica un token y regresa el id del usuario, o null si no es válido. */
export async function userIdFromToken(
  token: string | null | undefined,
): Promise<number | null> {
  if (!token) return null;
  try {
    const payload = await jwt.verifyAsync<{ sub?: number | string }>(token);
    const id = Number(payload?.sub);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/** Exige sesión válida y deja el payload en request.user. */
@Injectable()
export class SessionGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = readToken(req);
    if (!token) throw new UnauthorizedException('Falta token de autenticación');
    try {
      const payload = await jwt.verifyAsync<{ sub?: number | string }>(token);
      if (!payload?.sub) throw new Error('sin sub');
      req.user = payload as AuthedRequest['user'];
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }
}

/** Id del usuario de la sesión. */
export function me(req: AuthedRequest): number {
  return Number(req.user.sub);
}

/** El id de la URL o del cuerpo debe ser el de la sesión. */
export function assertSelf(
  req: AuthedRequest,
  id: number | string | null | undefined,
  message = 'No puedes acceder a datos de otro usuario',
): number {
  const mine = me(req);
  if (id === null || id === undefined || Number(id) !== mine)
    throw new ForbiddenException(message);
  return mine;
}

/** La sesión debe ser uno de estos usuarios (por ejemplo, cliente o profesional de una cita). */
export function assertOneOf(
  req: AuthedRequest,
  ids: Array<number | string | null | undefined>,
  message = 'No tienes acceso a este recurso',
): number {
  const mine = me(req);
  if (!ids.some((id) => id !== null && id !== undefined && Number(id) === mine))
    throw new ForbiddenException(message);
  return mine;
}
