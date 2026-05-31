import { PartialType, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CreateCatalogItemDto } from './create-catalog-item.dto';

export class UpdateCatalogItemDto extends PartialType(CreateCatalogItemDto) {
  @ApiPropertyOptional({
    description: 'URL de la imagen principal (alternativa a main_image_base64)',
  })
  @IsOptional()
  @IsString()
  main_image_url?: string;
}
