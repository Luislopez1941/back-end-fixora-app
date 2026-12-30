import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ValidationPipe,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBody,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CreateAuthDto } from './dto/create-auth.dto';
import { UpdateAuthDto } from './dto/update-auth.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AuthResponseDto } from './dto/auth-response.dto';

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login-worker')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Iniciar sesión - Trabajador',
    description:
      'Autentica un trabajador/profesional y retorna un token JWT. `type` en raíz (mismo que `user.type_user`); `has_multiple_companies` y `account_type` solo en `user`.',
  })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 200,
    description: 'Login exitoso',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Credenciales inválidas' })
  async loginWorker(
    @Body(ValidationPipe) loginDto: LoginDto,
  ): Promise<AuthResponseDto> {
    return this.authService.loginWorker(loginDto);
  }

  @Post('login-client')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Iniciar sesión - Cliente',
    description:
      'Autentica un cliente y retorna un token JWT. `type` en raíz (mismo que `user.type_user`); `has_multiple_companies` y `account_type` solo en `user`.',
  })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 200,
    description: 'Login exitoso',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Credenciales inválidas' })
  async loginClient(
    @Body(ValidationPipe) loginDto: LoginDto,
  ): Promise<AuthResponseDto> {
    return this.authService.loginClient(loginDto);
  }

  @Patch('change-password')
  @ApiOperation({
    summary: 'Cambiar contraseña',
    description: 'Verifica la contraseña actual y actualiza la contraseña del usuario.',
  })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({
    status: 200,
    description: 'Contraseña actualizada correctamente',
  })
  @ApiResponse({ status: 401, description: 'Contraseña actual incorrecta' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  async changePassword(
    @Body(ValidationPipe) changePasswordDto: ChangePasswordDto,
  ): Promise<{ status: string; message: string }> {
    return this.authService.changePassword(
      changePasswordDto.userId,
      changePasswordDto.currentPassword,
      changePasswordDto.newPassword,
    );
  }
}
