import { Test, TestingModule } from '@nestjs/testing';
import { CatalogCategoryService } from './catalog-category.service';

describe('CatalogCategoryService', () => {
  let service: CatalogCategoryService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CatalogCategoryService],
    }).compile();

    service = module.get<CatalogCategoryService>(CatalogCategoryService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
