import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Put,
  Param,
  Delete,
  Query,
  ValidationPipe,
  BadRequestException,
  ParseIntPipe,
  Req,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
} from '../../common/auth/session';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { CreateClientUserDto } from './dto/create-client-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { SearchCustomersDto } from './dto/search-customers.dto';
import { SearchCustomersPostDto } from './dto/search-customers-post.dto';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { AddressValidationService } from '../validation/address-validation.service';
import { UserResponseDto } from './dto/user-response.dto';

@ApiTags('Usuarios')
@Controller('user')
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly googleMapsService: GoogleMapsService,
    private readonly addressValidation: AddressValidationService,
  ) {}

  @Post('create')
  @ApiOperation({
    summary: 'Crear usuario',
    description:
      'Crea un usuario. Opcionalmente, si envías el objeto `company`, crea empresa (`companies`), membresía como `owner` y sucursal si mandas `company.branch`. Requiere `class-transformer` (`transform: true`) para validar anidados.',
  })
  @ApiBody({ type: CreateUserDto })
  @ApiResponse({
    status: 201,
    description: 'Usuario creado exitosamente',
    type: UserResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  async create(
    @Body(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: false,
      }),
    )
    createUserDto: CreateUserDto,
  ): Promise<UserResponseDto> {
    return this.userService.createUser(createUserDto);
  }

  @Post('create-client')
  @ApiOperation({
    summary: 'Crear usuario cliente',
    description:
      'Crea un usuario de tipo cliente sin requerir ubicación ni profesiones.',
  })
  @ApiBody({ type: CreateClientUserDto })
  @ApiResponse({
    status: 201,
    description: 'Usuario cliente creado exitosamente',
    type: UserResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  async createClient(
    @Body()
    rawBody: unknown,
  ): Promise<UserResponseDto> {
    console.log(
      '[DEBUG /user/create-client] Raw body:',
      JSON.stringify(rawBody, null, 2),
    );

    const dto = plainToInstance(CreateClientUserDto, rawBody);
    const errors = await validate(dto);

    if (errors.length > 0) {
      const mapped = errors.map((e) => ({
        property: e.property,
        constraints: e.constraints,
        value: e.value,
      }));
      console.error(
        '[DEBUG /user/create-client] Validation errors:',
        JSON.stringify(mapped, null, 2),
      );
      throw new BadRequestException({
        statusCode: 400,
        message: 'Datos inválidos',
        errors: mapped,
      });
    }

    return this.userService.createClientUser(dto);
  }

  @Get('public-profile/:id')
  @ApiOperation({
    summary: 'Perfil público de un profesional (lo que ve un cliente)',
    description:
      'Solo datos públicos: sin correo, teléfono, DNI, ingresos, trabajos ni propuestas.',
  })
  getPublicProfile(@Param('id', ParseIntPipe) id: number) {
    return this.userService.findPublicProfile(id);
  }

  @Get('get-user-by-id-my-profile/:type/:id')
  @ApiOperation({
    summary: 'Obtener usuario por ID con reviews y propuestas',
    description:
      'Incluye jobs, proposals, reviews y además `ownedCompanies` (empresas donde es dueño + `branches`).',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: 'Usuario con reviews y propuestas obtenido exitosamente',
  })
  @UseGuards(SessionGuard)
  getUserByIdMyProfile(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('id') id: string,
  ) {
    assertSelf(req, id);
    return this.userService.findUserWithReviewsAndProposals(+id);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar usuarios',
    description: 'Obtiene la lista de todos los usuarios',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: 'Lista de usuarios obtenida exitosamente',
  })
  findAll() {
    // Desactivada: listaba a todos los usuarios sin sesión y ninguna app la usa
    throw new NotFoundException('Ruta desactivada');
  }

  @Post('search')
  @ApiOperation({
    summary: 'Buscar clientes (POST)',
    description:
      'Busca clientes por diferentes criterios usando POST con FormData',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: 'Resultados de búsqueda',
    type: UserResponseDto,
  })
  async searchCustomersPost(
    @Body(ValidationPipe) searchParams: SearchCustomersPostDto,
  ): Promise<UserResponseDto> {
    return this.userService.searchCustomersPost(searchParams);
  }

  @Get('get-user/:type/:id')
  @ApiOperation({
    summary: 'Obtener usuario por tipo e ID',
    description: 'Obtiene un usuario específico por tipo e ID',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: 'Usuario encontrado',
    type: UserResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  @UseGuards(SessionGuard)
  async findOne(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('id') id: string,
  ): Promise<UserResponseDto> {
    // Datos completos de la cuenta: solo el propio usuario (el perfil público está en public-profile/:id)
    assertSelf(req, id);
    return this.userService.getUserById(+id);
  }

  @Patch('update/:type/:id')
  @ApiOperation({
    summary: 'Actualizar usuario (PATCH)',
    description: 'Actualiza los datos de un usuario existente usando PATCH',
  })
  @ApiBearerAuth()
  @ApiBody({ type: UpdateUserDto })
  @ApiResponse({
    status: 200,
    description: 'Usuario actualizado exitosamente',
    type: UserResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  @UseGuards(SessionGuard)
  async update(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    assertSelf(req, id, 'Solo puedes editar tu propia cuenta');
    return this.userService.updateUser(+id, updateUserDto);
  }

  @Put('update/:type/:id')
  @ApiOperation({
    summary: 'Actualizar usuario (PUT)',
    description: 'Actualiza los datos de un usuario existente usando PUT',
  })
  @ApiBearerAuth()
  @ApiBody({ type: UpdateUserDto })
  @ApiResponse({
    status: 200,
    description: 'Usuario actualizado exitosamente',
    type: UserResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  @UseGuards(SessionGuard)
  async updatePut(
    @Req() req: AuthedRequest,
    @Param('type') type: string,
    @Param('id') id: string,
    @Body(ValidationPipe) updateUserDto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    assertSelf(req, id, 'Solo puedes editar tu propia cuenta');
    return this.userService.updateUser(+id, updateUserDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar usuario',
    description: 'Elimina un usuario del sistema',
  })
  @ApiBearerAuth()
  @ApiResponse({ status: 200, description: 'Usuario eliminado exitosamente' })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  @UseGuards(SessionGuard)
  remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    assertSelf(req, id, 'Solo puedes eliminar tu propia cuenta');
    return this.userService.remove(+id);
  }

  @Get('location/suggestions')
  @ApiOperation({
    summary: 'Obtener sugerencias de ubicación',
    description:
      'Obtiene sugerencias de autocompletado para ubicaciones usando Google Maps',
  })
  @ApiQuery({
    name: 'input',
    description: 'Texto de búsqueda',
    example: 'Cancún, Quintana Roo',
  })
  @ApiQuery({
    name: 'lat',
    required: false,
    description: 'Latitud del usuario',
    example: 21.1619,
  })
  @ApiQuery({
    name: 'lng',
    required: false,
    description: 'Longitud del usuario',
    example: -86.8515,
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de sugerencias de ubicación',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          place_id: { type: 'string', example: 'ChIJ8VQyqQqG1o8RqJzQzQzQzQzQ' },
          description: {
            type: 'string',
            example: 'Cancún, Quintana Roo, México',
          },
          structured_formatting: {
            type: 'object',
            properties: {
              main_text: { type: 'string', example: 'Cancún' },
              secondary_text: {
                type: 'string',
                example: 'Quintana Roo, México',
              },
            },
          },
        },
      },
    },
  })
  async getLocationSuggestions(
    @Query('input') input: string,
    @Query('lat') lat?: number,
    @Query('lng') lng?: number,
  ) {
    try {
      const userLocation = lat && lng ? { lat, lng } : undefined;
      return await this.googleMapsService.autocompletePlaces(
        input,
        userLocation,
      );
    } catch (error) {
      return {
        status: 'error',
        message: 'Error al obtener sugerencias de ubicación',
      };
    }
  }

  @Get('location/validate')
  @ApiOperation({
    summary: 'Validar dirección',
    description:
      'Valida una dirección usando Google Maps y retorna las coordenadas',
  })
  @ApiQuery({
    name: 'address',
    description: 'Dirección a validar',
    example: 'Av. Tulum 456, Centro, Cancún, Q.R., México',
  })
  @ApiResponse({
    status: 200,
    description: 'Dirección validada con coordenadas',
    schema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        coordinates: {
          type: 'object',
          properties: {
            lat: { type: 'number' },
            lng: { type: 'number' },
          },
        },
        place_id: { type: 'string' },
        formatted_address: { type: 'string' },
      },
    },
  })
  async validateAddress(@Query('address') address: string) {
    try {
      return await this.googleMapsService.geocodeAddress(address);
    } catch (error) {
      return {
        status: 'error',
        message: 'No se pudo validar la dirección proporcionada',
      };
    }
  }

  @Get('address/check')
  @ApiOperation({
    summary: 'Verificar dirección antes del registro',
    description: 'Valida una dirección y proporciona sugerencias de mejora',
  })
  @ApiQuery({
    name: 'address',
    description: 'Dirección a verificar',
    example: 'Calle 123, Centro, Cancún',
  })
  @ApiResponse({
    status: 200,
    description: 'Resultado de la validación',
    schema: {
      type: 'object',
      properties: {
        isValid: { type: 'boolean' },
        cleanAddress: { type: 'string' },
        suggestions: { type: 'array', items: { type: 'string' } },
        errors: { type: 'array', items: { type: 'string' } },
        isSuspicious: { type: 'boolean' },
        suspiciousReasons: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  async checkAddress(@Query('address') address: string) {
    try {
      // Validación básica
      const validationResult =
        this.addressValidation.validateAddressInput(address);

      // Detección de direcciones sospechosas
      const suspiciousCheck =
        this.addressValidation.detectSuspiciousAddress(address);

      // Sugerencias de mejora
      const improvements =
        this.addressValidation.suggestAddressImprovements(address);

      return {
        isValid: validationResult.isValid && !suspiciousCheck.isSuspicious,
        cleanAddress: validationResult.cleanAddress,
        suggestions: [...validationResult.suggestions, ...improvements],
        errors: validationResult.errors,
        isSuspicious: suspiciousCheck.isSuspicious,
        suspiciousReasons: suspiciousCheck.reasons,
      };
    } catch (error) {
      return {
        status: 'error',
        message: 'Error al verificar la dirección',
      };
    }
  }

  @Get('config/check')
  @ApiOperation({
    summary: 'Verificar configuración de Google Maps',
    description:
      'Verifica si la API Key de Google Maps está configurada correctamente',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado de la configuración',
    schema: {
      type: 'object',
      properties: {
        hasApiKey: { type: 'boolean' },
        apiKeyLength: { type: 'number' },
        message: { type: 'string' },
      },
    },
  })
  async checkConfig() {
    try {
      const apiKey = process.env.API_KEY_GOOGLE;
      const hasApiKey = !!apiKey;
      const apiKeyLength = apiKey ? apiKey.length : 0;

      return {
        hasApiKey,
        apiKeyLength,
        message: hasApiKey
          ? `API Key configurada correctamente (${apiKeyLength} caracteres)`
          : 'API Key no encontrada. Verifica la variable API_KEY_GOOGLE en tu archivo .env',
      };
    } catch (error) {
      return {
        status: 'error',
        message: 'Error al verificar la configuración',
      };
    }
  }

  @Get('raw/:id')
  @ApiOperation({
    summary: 'Usuario raw',
    description: 'Obtiene el usuario sin procesar para debug',
  })
  rawUser(@Param('id') id: string) {
    // Desactivada: era de depuración y devolvía la fila completa (incluida la contraseña cifrada)
    void id;
    throw new NotFoundException('Ruta desactivada');
  }

  @Patch('update-rating/:userId')
  @ApiOperation({
    summary: 'Actualizar calificación',
    description: 'Actualiza la calificación de un usuario',
  })
  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: 'Calificación actualizada exitosamente',
  })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  updateRating(
    @Param('userId') userId: string,
    @Body() body: { rating: number },
  ) {
    // Desactivada: permitía a cualquiera ponerle la calificación que quisiera a otro usuario. La calificación
    // se recalcula sola con las reseñas.
    void userId;
    void body;
    throw new NotFoundException('Ruta desactivada');
  }

  @Post('fix-location/:id')
  @ApiOperation({
    summary: 'Corregir ubicación estructurada',
    description: 'Actualiza la ubicación estructurada de un usuario existente',
  })
  @ApiBearerAuth()
  @ApiResponse({ status: 200, description: 'Ubicación corregida exitosamente' })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  @UseGuards(SessionGuard)
  async fixStructuredLocation(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
  ) {
    assertSelf(req, id);
    return this.userService.fixStructuredLocation(+id);
  }

  @Get('professional-stats/:userId')
  @ApiOperation({
    summary: 'Estadísticas del profesional',
    description: 'Obtiene estadísticas de ingresos y trabajos del profesional',
  })
  @ApiQuery({
    name: 'period',
    required: false,
    enum: ['day', 'week', 'month', 'year'],
  })
  @ApiResponse({
    status: 200,
    description: 'Estadísticas obtenidas exitosamente',
  })
  @UseGuards(SessionGuard)
  async getProfessionalStats(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Query('period') period: 'day' | 'week' | 'month' | 'year' = 'month',
  ) {
    assertSelf(req, userId, 'Solo puedes ver tus propios ingresos');
    return this.userService.getProfessionalStats(+userId, period);
  }

  @Get('professional-transactions/:userId')
  @ApiOperation({
    summary: 'Transacciones del profesional',
    description: 'Obtiene las transacciones recientes del profesional',
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Transacciones obtenidas exitosamente',
  })
  @UseGuards(SessionGuard)
  async getProfessionalTransactions(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Query('limit') limit: string = '10',
  ) {
    assertSelf(req, userId, 'Solo puedes ver tus propios ingresos');
    return this.userService.getProfessionalTransactions(+userId, +limit);
  }
}
