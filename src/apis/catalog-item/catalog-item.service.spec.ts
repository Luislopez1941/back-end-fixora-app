import { Test, TestingModule } from '@nestjs/testing';
import { CatalogItemService } from './catalog-item.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';

describe('CatalogItemService', () => {
  let service: CatalogItemService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CatalogItemService,
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique: jest.fn() },
            catalogCategory: { findUnique: jest.fn() },
            companyBranch: { findUnique: jest.fn() },
            catalogItem: {
              create: jest.fn(),
              findMany: jest.fn(),
              findUnique: jest.fn(),
            },
          },
        },
        {
          provide: SupabaseStorageService,
          useValue: {
            uploadCatalogItemMainImage: jest.fn(),
            uploadCatalogItemGalleryImages: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<CatalogItemService>(CatalogItemService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
