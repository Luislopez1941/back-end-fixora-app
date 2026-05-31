import { Test, TestingModule } from '@nestjs/testing';
import { CatalogItemController } from './catalog-item.controller';
import { CatalogItemService } from './catalog-item.service';

describe('CatalogItemController', () => {
  let controller: CatalogItemController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CatalogItemController],
      providers: [
        {
          provide: CatalogItemService,
          useValue: {
            create: jest.fn(),
            findAll: jest.fn(),
            findOne: jest.fn(),
            update: jest.fn(),
            remove: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<CatalogItemController>(CatalogItemController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
