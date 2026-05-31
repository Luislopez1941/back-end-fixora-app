import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class CreateCategoryChildDto {
  @ApiProperty({ example: 'Uñas acrílicas' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'unas-acrilicas' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  slug: string;

  @ApiProperty({ required: false, example: 'Servicio de uñas acrílicas' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    required: false,
    example: 'https://cdn.example.com/cats/unas.png',
  })
  @IsOptional()
  @IsString()
  image_url?: string;

  @ApiProperty({ required: false, example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sort_order?: number;

  @ApiProperty({ required: false, example: true, default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiProperty({ required: false, example: 2 })
  @IsOptional()
  @IsInt()
  user_id?: number;

  @ApiProperty({ required: false, example: 1 })
  @IsOptional()
  @IsInt()
  company_id?: number;

  @ApiProperty({ required: false, example: 3 })
  @IsOptional()
  @IsInt()
  branch_id?: number;
}

export class CreateCategoryChildrenDto {
  @ApiProperty({ example: 10, description: 'ID de categoría padre' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parent_id: number;

  @ApiProperty({ type: [CreateCategoryChildDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCategoryChildDto)
  children: CreateCategoryChildDto[];
}
