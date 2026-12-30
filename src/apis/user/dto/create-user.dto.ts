import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MinLength,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsArray,
  IsNumber,
  ValidateNested,
  IsInt,
  Min,
  Max,
  IsIn,
  MaxLength,
  Validate,
} from 'class-validator';
import { CreateUserHasRegisterLocationConstraint } from './create-user-location.constraint';
import { INDIVIDUAL_SERVICE_DELIVERY_MODES } from '../constants/individual-service-delivery-mode';
import { CompanyType, IndustryCode, UserType } from '@prisma/client';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Sucursal opcional al registrar empresa junto con el usuario. */
export class CreateCompanyBranchOnRegisterDto {
  @ApiProperty({ example: 'Sucursal Centro' })
  @IsString()
  @IsNotEmpty({
    message: 'El nombre de la sucursal es requerido cuando envías branch',
  })
  name: string;

  @ApiPropertyOptional({ example: 'CENTRO-01' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({ example: 'Av. Principal 100, Centro' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: '+52 55 0000 0000' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'sucursal@empresa.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Marcar como sucursal principal',
  })
  @IsOptional()
  @IsBoolean()
  is_main?: boolean;

  @ApiPropertyOptional({ example: 'Av. Principal 100' })
  @IsOptional()
  @IsString()
  location_street?: string;

  @ApiPropertyOptional({ example: 'Centro' })
  @IsOptional()
  @IsString()
  location_colony?: string;

  @ApiPropertyOptional({ example: 'Cancún' })
  @IsOptional()
  @IsString()
  location_city?: string;

  @ApiPropertyOptional({ example: 'Quintana Roo' })
  @IsOptional()
  @IsString()
  location_state?: string;

  @ApiPropertyOptional({ example: '77500' })
  @IsOptional()
  @IsString()
  location_postal_code?: string;

  @ApiPropertyOptional({ example: 'México' })
  @IsOptional()
  @IsString()
  location_country?: string;

  @ApiPropertyOptional({
    example: 'Cancún, zona hotelera, urgencias 24h',
    description:
      'Etiquetas o palabras clave para el buscador (sinónimos, colonia, servicios). Texto libre o separado por comas.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(8000, {
    message: 'search_tags de sucursal no puede superar 8000 caracteres',
  })
  search_tags?: string;

  @ApiPropertyOptional({
    description:
      'Profesiones de la sucursal (mismo formato que en el usuario: plano `[{id,name}]` o anidado; el backend lo aplana).',
    example: [{ id: 2, name: 'Plomería' }],
  })
  @IsArray({ message: 'Las profesiones de sucursal deben ser un array' })
  @Type(() => Object)
  @IsOptional()
  professions?: any[];
}

/** Empresa opcional al crear usuario: crea `Company`, opcionalmente `CompanyBranch` y `UserCompanyMembership` (rol owner). */
export class CreateCompanyOnRegisterDto {
  @ApiProperty({
    example: 'Servicios del Norte S.A. de C.V.',
    description: 'Razón social / nombre legal',
  })
  @IsString()
  @IsNotEmpty({
    message: 'El nombre legal de la empresa es requerido cuando envías company',
  })
  legal_name: string;

  @ApiPropertyOptional({ example: 'Servicios del Norte' })
  @IsOptional()
  @IsString()
  trade_name?: string;

  @ApiPropertyOptional({ enum: IndustryCode, example: IndustryCode.mechanic })
  @IsOptional()
  @IsEnum(IndustryCode, { message: 'industry debe ser un IndustryCode válido' })
  industry?: IndustryCode;

  @ApiPropertyOptional({
    enum: CompanyType,
    example: CompanyType.business,
    description: 'Tipo de organización en catálogo empresa',
  })
  @IsOptional()
  @IsEnum(CompanyType, {
    message: 'company_type debe ser individual o business',
  })
  company_type?: CompanyType;

  @ApiPropertyOptional({ example: 'RFC123456789' })
  @IsOptional()
  @IsString()
  tax_id?: string;

  @ApiPropertyOptional({ example: 'contacto@empresa.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({ example: '+52 55 1111 2222' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description:
      'URL pública del logo o imagen en base64 (con o sin prefijo `data:image/...;base64,`).',
  })
  @IsOptional()
  @IsString()
  logo_url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  website_url?: string;

  @ApiPropertyOptional({
    example: 'fontanería, fugas, instalación',
    description:
      'Palabras clave para el buscador (marcas, servicios, cómo te buscan los clientes). Texto libre o separado por comas.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(8000, {
    message: 'search_tags de empresa no puede superar 8000 caracteres',
  })
  search_tags?: string;

  @ApiPropertyOptional({
    description:
      'Profesiones de la empresa (igual que `professions` del usuario: `[{id,name}]` u anidado). Aparecen en el buscador por nombre de profesión del catálogo.',
    example: [
      { id: 2, name: 'Plomería' },
      { id: 5, name: 'Electricista' },
    ],
  })
  @IsArray({ message: 'Las profesiones de empresa deben ser un array' })
  @Type(() => Object)
  @IsOptional()
  professions?: any[];

  @ApiPropertyOptional({ example: 'Boulevard Kukulcán km 12' })
  @IsOptional()
  @IsString()
  location_street?: string;

  @ApiPropertyOptional({ example: 'Zona Hotelera' })
  @IsOptional()
  @IsString()
  location_colony?: string;

  @ApiPropertyOptional({ example: 'Cancún' })
  @IsOptional()
  @IsString()
  location_city?: string;

  @ApiPropertyOptional({ example: 'Quintana Roo' })
  @IsOptional()
  @IsString()
  location_state?: string;

  @ApiPropertyOptional({ example: '77500' })
  @IsOptional()
  @IsString()
  location_postal_code?: string;

  @ApiPropertyOptional({ example: 'México' })
  @IsOptional()
  @IsString()
  location_country?: string;

  @ApiPropertyOptional({ type: CreateCompanyBranchOnRegisterDto })
  @ValidateNested()
  @Type(() => CreateCompanyBranchOnRegisterDto)
  @IsOptional()
  branch?: CreateCompanyBranchOnRegisterDto;
}

export class LocationDto {
  @ApiProperty({
    description: 'Dirección completa del usuario',
    example: 'Av. Tulum 456, Centro, 77500 Cancún, Q.R., México',
  })
  @IsString({ message: 'La dirección debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La dirección es requerida' })
  address: string;

  @ApiProperty({
    description:
      'Place ID de Google Maps (generado automáticamente por el backend)',
    example: 'ChIJ8VQyqQqG1o8RqJzQzQzQzQzQ',
    required: false,
  })
  @IsString({ message: 'El Place ID debe ser una cadena de texto' })
  @IsOptional()
  place_id?: string;

  @ApiProperty({
    description: 'Estado seleccionado por el usuario',
    example: 'Quintana Roo',
    required: false,
  })
  @IsString({ message: 'El estado debe ser una cadena de texto' })
  @IsOptional()
  estado?: string;

  @ApiProperty({
    description: 'Municipio/Ciudad seleccionado por el usuario',
    example: 'Cancún',
    required: false,
  })
  @IsString({ message: 'El municipio debe ser una cadena de texto' })
  @IsOptional()
  municipio?: string;

  @ApiProperty({
    description: 'Código postal ingresado por el usuario',
    example: '77500',
    required: false,
  })
  @IsString({ message: 'El código postal debe ser una cadena de texto' })
  @IsOptional()
  codigo_postal?: string;

  @ApiProperty({
    description: 'País de la ubicación del usuario',
    example: 'México',
    required: false,
  })
  @IsString({ message: 'El país debe ser una cadena de texto' })
  @IsOptional()
  pais?: string;
}

export class CreateUserDto {
  @ApiProperty({
    description: 'Nombre del usuario',
    example: 'Juan',
  })
  @IsString({ message: 'El nombre debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El nombre es requerido' })
  first_name: string;

  @ApiProperty({
    description: 'Segundo nombre del usuario',
    example: 'Carlos',
    required: false,
  })
  @IsString({ message: 'El segundo nombre debe ser una cadena de texto' })
  @IsOptional()
  second_name?: string;

  @ApiProperty({
    description: 'Primer apellido del usuario',
    example: 'Pérez',
  })
  @IsString({ message: 'El primer apellido debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El primer apellido es requerido' })
  first_surname: string;

  @ApiProperty({
    description: 'Segundo apellido del usuario',
    example: 'García',
    required: false,
  })
  @IsString({ message: 'El segundo apellido debe ser una cadena de texto' })
  @IsOptional()
  second_last_name?: string;

  @ApiProperty({
    description: 'País del usuario',
    example: 'México',
    required: false,
  })
  @IsString({ message: 'El país debe ser una cadena de texto' })
  @IsOptional()
  country?: string;

  @ApiProperty({
    description: 'Email del usuario',
    example: 'juan.perez@email.com',
  })
  @Validate(CreateUserHasRegisterLocationConstraint)
  @IsEmail({}, { message: 'El email debe tener un formato válido' })
  @IsNotEmpty({ message: 'El email es requerido' })
  email: string;

  @ApiProperty({
    description: 'Contraseña del usuario',
    example: 'miPassword123',
  })
  @IsString({ message: 'La contraseña debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La contraseña es requerida' })
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;

  @ApiProperty({
    description: 'URL de la foto de perfil',
    example: 'https://example.com/photo.jpg',
    required: false,
  })
  @IsString({ message: 'La foto de perfil debe ser una cadena de texto' })
  @IsOptional()
  profilePhoto?: string;

  @ApiProperty({
    description: 'URL de la imagen de fondo',
    example: 'https://example.com/background.jpg',
    required: false,
  })
  @IsString({ message: 'El fondo debe ser una cadena de texto' })
  @IsOptional()
  background?: string;

  @ApiProperty({
    description: 'Número de teléfono del usuario',
    example: '+52 55 1234 5678',
  })
  @IsString({ message: 'El teléfono debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El teléfono es requerido' })
  phone: string;

  @ApiProperty({
    description: 'Descripción del usuario',
    example: 'Soy un profesional con 5 años de experiencia',
    required: false,
  })
  @IsString({ message: 'La descripción debe ser una cadena de texto' })
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Género del usuario',
    example: 'Masculino',
    required: false,
  })
  @IsString({ message: 'El género debe ser una cadena de texto' })
  @IsOptional()
  gender?: string;

  @ApiProperty({
    description: 'Edad del usuario',
    example: 28,
    required: false,
  })
  @IsInt({ message: 'La edad debe ser un número entero' })
  @Min(1, { message: 'La edad debe ser mayor a 0' })
  @Max(150, { message: 'La edad debe ser menor a 150' })
  @IsOptional()
  age?: number;

  @ApiProperty({
    description: 'Fecha de nacimiento del usuario',
    example: '1995-08-20T00:00:00.000Z',
    required: false,
  })
  @IsOptional()
  birthdate?: string | Date;

  @ApiProperty({
    description: 'Tipo de usuario',
    enum: UserType,
    example: UserType.client,
  })
  @IsEnum(UserType, { message: 'El tipo de usuario debe ser client o worker' })
  @IsOptional()
  type_user?: UserType;

  @ApiPropertyOptional({
    description: 'Tipo de cuenta (texto libre), ej. phone-repair, retail.',
    example: 'phone-repair',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'account_type no puede superar 120 caracteres' })
  account_type?: string;

  @ApiPropertyOptional({
    description:
      'Alternativa a `location`: calle y número (junto con `location_city` y `location_country` geocodifican el registro).',
    example: 'Av. Kabah SM 223 MZ 1 LT 5',
  })
  @IsOptional()
  @IsString()
  location_street?: string;

  @ApiPropertyOptional({ example: 'Casas del mar' })
  @IsOptional()
  @IsString()
  location_colony?: string;

  @ApiPropertyOptional({ example: 'Benito Juárez' })
  @IsOptional()
  @IsString()
  location_city?: string;

  @ApiPropertyOptional({ example: 'Quintana Roo' })
  @IsOptional()
  @IsString()
  location_state?: string;

  @ApiPropertyOptional({ example: '77516' })
  @IsOptional()
  @IsString()
  location_postal_code?: string;

  @ApiPropertyOptional({ example: 'México' })
  @IsOptional()
  @IsString()
  location_country?: string;

  @ApiProperty({
    description: 'Información de ubicación del usuario',
    type: LocationDto,
  })
  @ValidateNested()
  @Type(() => LocationDto)
  @IsOptional()
  location?: LocationDto;

  @ApiProperty({
    description:
      'Array de profesiones del usuario (plano [{id,name}] o anidado [[{...}]]; el backend lo aplana al guardar)',
    example: [{ id: 3, name: 'Electricista', category: 'Técnico' }],
    required: false,
  })
  @IsArray({ message: 'Las profesiones deben ser un array' })
  @Type(() => Object)
  @IsOptional()
  professions?: any[];

  @ApiProperty({
    description: 'Si el usuario acepta términos y condiciones',
    example: true,
    required: false,
  })
  @IsBoolean({ message: 'Los términos y condiciones deben ser un booleano' })
  @IsOptional()
  acceptTerms?: boolean;

  @ApiProperty({
    description: 'Calendario del usuario (v1 por día o v2 con schedules)',
    example: {
      version: 2,
      schedules: [
        {
          id: 'calendar-1712345678900',
          name: 'Mañanas consultorio',
          days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
          startTime: '09:00',
          endTime: '18:00',
          duration: 60,
        },
      ],
    },
    required: false,
  })
  @IsOptional()
  calendar?: any;

  @ApiProperty({
    description: 'Si el trabajador acepta reservas según su calendario',
    example: true,
    required: false,
  })
  @IsBoolean({ message: 'calendar_enabled debe ser un booleano' })
  @IsOptional()
  calendar_enabled?: boolean;

  @ApiProperty({
    description:
      'Work schedule (JSON object or stringified JSON). v2: `{ version, schedules: [{ name?, days[], startTime, endTime, duration }] }` (weekdays in English: Monday, …).',
    example: {
      version: 2,
      schedules: [
        {
          name: 'Mañanas',
          days: ['Monday', 'Tuesday'],
          startTime: '09:00',
          endTime: '13:00',
          duration: 60,
        },
      ],
    },
    required: false,
  })
  @IsOptional()
  work_schedule?: any;

  @ApiProperty({
    description:
      'Punto de trabajo / mapa del negocio (aparte de `location`). Objeto o string JSON: note, latitude, longitude.',
    example: {
      note: 'Consultorio 302, entrada por Hidalgo.',
      latitude: 19.43261,
      longitude: -99.13317,
    },
    required: false,
  })
  @IsOptional()
  work_location?: Record<string, unknown> | string;

  @ApiProperty({
    description:
      'Si el mapa / punto de trabajo (work_location) está activo para visitantes',
    example: false,
    required: false,
  })
  @IsBoolean({ message: 'work_location_status debe ser un booleano' })
  @IsOptional()
  work_location_status?: boolean;

  @ApiProperty({
    description: 'Controla si el usuario puede enviar propuestas',
    example: true,
    required: false,
  })
  @IsBoolean({ message: 'send_proposal_enabled debe ser un booleano' })
  @IsOptional()
  send_proposal_enabled?: boolean;

  @ApiProperty({
    description:
      'Modo de prestación del servicio (inglés): home = vas al cliente; on_site = el cliente va a tu espacio; both = ambas.',
    enum: INDIVIDUAL_SERVICE_DELIVERY_MODES,
    example: 'on_site',
    required: false,
  })
  @IsOptional()
  @IsIn([...INDIVIDUAL_SERVICE_DELIVERY_MODES], {
    message: `individual_service_delivery_mode debe ser uno de: ${INDIVIDUAL_SERVICE_DELIVERY_MODES.join(', ')}`,
  })
  individual_service_delivery_mode?: string;

  @ApiPropertyOptional({
    type: CreateCompanyOnRegisterDto,
    description:
      'Si lo envías, además del usuario se crea la empresa (`companies`), membresía como `owner`, y opcionalmente una sucursal (`branch`).',
  })
  @ValidateNested()
  @Type(() => CreateCompanyOnRegisterDto)
  @IsOptional()
  company?: CreateCompanyOnRegisterDto;
}
