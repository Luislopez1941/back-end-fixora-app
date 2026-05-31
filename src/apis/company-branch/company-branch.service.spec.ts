import { Test, TestingModule } from '@nestjs/testing';
import { CompanyBranchService } from './company-branch.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('CompanyBranchService', () => {
  let service: CompanyBranchService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CompanyBranchService,
        {
          provide: PrismaService,
          useValue: {
            company: { findUnique: jest.fn() },
            companyBranch: { findMany: jest.fn() },
          },
        },
      ],
    }).compile();

    service = module.get<CompanyBranchService>(CompanyBranchService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
