import { Test, TestingModule } from '@nestjs/testing';
import { CatalogCategoryController } from './catalog-category.controller';
import { CatalogCategoryService } from './catalog-category.service';

describe('CatalogCategoryController', () => {
  let controller: CatalogCategoryController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CatalogCategoryController],
      providers: [CatalogCategoryService],
    }).compile();

    controller = module.get<CatalogCategoryController>(
      CatalogCategoryController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
