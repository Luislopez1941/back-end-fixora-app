import { Test, TestingModule } from '@nestjs/testing';
import { IndustryTemplateController } from './industry-template.controller';
import { IndustryTemplateService } from './industry-template.service';

describe('IndustryTemplateController', () => {
  let controller: IndustryTemplateController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [IndustryTemplateController],
      providers: [IndustryTemplateService],
    }).compile();

    controller = module.get<IndustryTemplateController>(
      IndustryTemplateController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
