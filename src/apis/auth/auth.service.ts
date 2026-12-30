import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateAuthDto } from './dto/create-auth.dto';
import { UpdateAuthDto } from './dto/update-auth.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async login(loginDto: LoginDto): Promise<AuthResponseDto> {
    try {
      const { email, password } = loginDto;

      // Buscar usuario por email
      const user = await this.prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          password: true,
          first_name: true,
          first_surname: true,
          type_user: true,
          verified: true,
          has_multiple_companies: true,
          account_type: true,
          location_place_id: true,
          location_address: true,
          location_city: true,
          location_state: true,
          location_country: true,
          location_postal_code: true,
        },
      });

      if (!user) {
        throw new UnauthorizedException('El correo electrónico no está registrado');
      }

      // Verificar contraseña
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        throw new UnauthorizedException('La contraseña es incorrecta');
      }

      // Generar token JWT
      const typeUser = user.type_user ?? undefined;

      const payload = {
        sub: user.id,
        email: user.email,
        type_user: typeUser,
      };
      const token = this.jwtService.sign(payload);

      // Retornar respuesta exitosa
      return {
        type: typeUser,
        user: {
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          first_surname: user.first_surname,
          type_user: typeUser,
          has_multiple_companies: user.has_multiple_companies,
          account_type: user.account_type ?? null,
          location_place_id: user.location_place_id,
          location_address: user.location_address,
          location_city: user.location_city,
          location_state: user.location_state,
          location_country: user.location_country,
          location_postal_code: user.location_postal_code,
        },
        status: 'success',
        message: 'Login exitoso',
        token,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new BadRequestException('Error al procesar el login');
    }
  }

  async loginWorker(loginDto: LoginDto): Promise<AuthResponseDto> {
    try {
      const { email, password } = loginDto;

      // Buscar usuario por email
      const user = await this.prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          password: true,
          first_name: true,
          first_surname: true,
          type_user: true,
          verified: true,
          has_multiple_companies: true,
          account_type: true,
          location_place_id: true,
          location_address: true,
          location_city: true,
          location_state: true,
          location_country: true,
          location_postal_code: true,
        },
      });

      if (!user) {
        throw new UnauthorizedException('El correo electrónico no está registrado');
      }

      // Validar que sea un trabajador
      if (user.type_user !== 'worker') {
        throw new UnauthorizedException('El correo electrónico no está registrado');
      }

      // Verificar contraseña
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        throw new UnauthorizedException('La contraseña es incorrecta');
      }

      // Generar token JWT
      const payload = {
        sub: user.id,
        email: user.email,
        type_user: user.type_user,
      };
      const token = this.jwtService.sign(payload);

      return {
        type: user.type_user,
        user: {
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          first_surname: user.first_surname,
          type_user: user.type_user,
          has_multiple_companies: user.has_multiple_companies,
          account_type: user.account_type ?? null,
          location_place_id: user.location_place_id,
          location_address: user.location_address,
          location_city: user.location_city,
          location_state: user.location_state,
          location_country: user.location_country,
          location_postal_code: user.location_postal_code,
        },
        status: 'success',
        message: 'Login exitoso',
        token,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new BadRequestException('Error al procesar el login');
    }
  }

  async loginClient(loginDto: LoginDto): Promise<AuthResponseDto> {
    try {
      const { email, password } = loginDto;

      // Buscar usuario por email
      const user = await this.prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          password: true,
          first_name: true,
          first_surname: true,
          type_user: true,
          verified: true,
          has_multiple_companies: true,
          account_type: true,
          location_place_id: true,
          location_address: true,
          location_city: true,
          location_state: true,
          location_country: true,
          location_postal_code: true,
        },
      });

      if (!user) {
        throw new UnauthorizedException('El correo electrónico no está registrado');
      }

      // Validar que sea un cliente
      if (user.type_user !== 'client') {
        throw new UnauthorizedException('El correo electrónico no está registrado');
      }

      // Verificar contraseña
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        throw new UnauthorizedException('La contraseña es incorrecta');
      }

      // Generar token JWT
      const payload = {
        sub: user.id,
        email: user.email,
        type_user: user.type_user,
      };
      const token = this.jwtService.sign(payload);

      return {
        type: user.type_user,
        user: {
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          first_surname: user.first_surname,
          type_user: user.type_user,
          has_multiple_companies: user.has_multiple_companies,
          account_type: user.account_type ?? null,
          location_place_id: user.location_place_id,
          location_address: user.location_address,
          location_city: user.location_city,
          location_state: user.location_state,
          location_country: user.location_country,
          location_postal_code: user.location_postal_code,
        },
        status: 'success',
        message: 'Login exitoso',
        token,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new BadRequestException('Error al procesar el login');
    }
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ status: string; message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password: true },
    });

    if (!user) {
      throw new UnauthorizedException('Usuario no encontrado');
    }

    const isPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('La contraseña actual es incorrecta');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });

    return {
      status: 'success',
      message: 'Contraseña actualizada correctamente',
    };
  }
}
