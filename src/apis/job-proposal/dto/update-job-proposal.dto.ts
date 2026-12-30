import { PartialType } from '@nestjs/swagger';
import { IsOptional, IsInt } from 'class-validator';
import { CreateJobProposalDto } from './create-job-proposal.dto';

export class UpdateJobProposalDto extends PartialType(CreateJobProposalDto) {
  @IsOptional()
  @IsInt({ message: 'El last_editor_id debe ser un número entero' })
  last_editor_id?: number;
}
