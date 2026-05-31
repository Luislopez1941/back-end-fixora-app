import { Test, TestingModule } from '@nestjs/testing';
import { IndustryTemplateService } from './industry-template.service';

describe('IndustryTemplateService', () => {
  let service: IndustryTemplateService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [IndustryTemplateService],
    }).compile();

    service = module.get<IndustryTemplateService>(IndustryTemplateService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
