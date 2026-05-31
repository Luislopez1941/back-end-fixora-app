import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserType } from '@prisma/client';

export class AuthResponseDto {
  @ApiPropertyOptional({
    description:
      'Tipo de usuario (`client` | `worker`). Mismo valor que `user.type_user`; expuesto en raíz para el frontend.',
    enum: UserType,
    example: UserType.worker,
  })
  type?: UserType | null;

  @ApiProperty({
    description: 'Información del usuario autenticado',
    type: 'object',
    properties: {
      id: { type: 'number', example: 1 },
      email: { type: 'string', example: 'usuario@ejemplo.com' },
      first_name: { type: 'string', example: 'Juan' },
      first_surname: { type: 'string', example: 'Pérez' },
      type_user: {
        type: 'string',
        enum: ['client', 'worker'],
        example: 'worker',
      },
      has_multiple_companies: {
        type: 'boolean',
        example: false,
        description: 'True si el usuario es dueño de más de una empresa.',
      },
      account_type: {
        type: 'string',
        example: 'personal',
        nullable: true,
        description: 'Tipo de cuenta (texto libre).',
      },
    },
    nullable: true,
  })
  user?: {
    id: number;
    email: string;
    first_name: string;
    first_surname: string;
    type_user?: UserType | null;
    has_multiple_companies: boolean;
    account_type?: string | null;
  };

  @ApiProperty({
    description: 'Estado de la respuesta',
    example: 'success',
    type: 'string',
  })
  status: string;

  @ApiProperty({
    description: 'Mensaje de respuesta',
    example: 'Login exitoso',
    type: 'string',
  })
  message: string;

  @ApiProperty({
    description: 'Token JWT para autenticación',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    type: 'string',
    nullable: true,
  })
  token?: string;
}
