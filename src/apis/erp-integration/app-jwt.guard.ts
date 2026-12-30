import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

/**
 * Exige el JWT de la app (el mismo que firma /auth/login-worker) y deja el payload en request.user.
 * Las rutas de integración con el ERP actúan siempre sobre el usuario del token, nunca sobre un id de la URL.
 */
@Injectable()
export class AppJwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header = request.headers.authorization as string | undefined;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : header;
    if (!token) throw new UnauthorizedException('Falta token de autenticación');

    try {
      const payload = await this.jwtService.verifyAsync(token);
      if (!payload?.sub) throw new Error('sin sub');
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }
}
