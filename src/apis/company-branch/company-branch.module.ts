import { Module } from '@nestjs/common';
import { CompanyBranchService } from './company-branch.service';
import { CompanyBranchController } from './company-branch.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [CompanyBranchController],
  providers: [CompanyBranchService],
})
export class CompanyBranchModule {}
