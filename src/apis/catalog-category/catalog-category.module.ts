import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { CatalogCategoryService } from './catalog-category.service';
import { CatalogCategoryController } from './catalog-category.controller';

@Module({
  imports: [PrismaModule],
  controllers: [CatalogCategoryController],
  providers: [CatalogCategoryService],
})
export class CatalogCategoryModule {}
