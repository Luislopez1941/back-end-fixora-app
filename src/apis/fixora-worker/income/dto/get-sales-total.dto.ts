import { IsEnum, IsInt } from 'class-validator';

export enum PeriodType {
  DAY = 'day',
  WEEK = 'week',
  MONTH = 'month',
  YEAR = 'year',
}

export class GetSalesTotalDto {
  @IsInt()
  userId: number;

  @IsEnum(PeriodType)
  period: PeriodType;
}
