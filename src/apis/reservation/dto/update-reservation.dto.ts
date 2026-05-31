import { PartialType } from '@nestjs/swagger';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { CreateReservationDto } from './create-reservation.dto';
import {
  RESERVATION_STATUS_VALUES,
  ReservationStatusApi,
} from '../constants/reservation-status';

export class UpdateReservationDto extends PartialType(CreateReservationDto) {
  @ApiPropertyOptional({
    description: 'Estado de la cita (alias para status en BD)',
    enum: ReservationStatusApi,
    enumName: 'ReservationStatus',
    example: ReservationStatusApi.completed,
  })
  @IsOptional()
  @IsIn([...RESERVATION_STATUS_VALUES], {
    message: `appointment_status debe ser uno de: ${RESERVATION_STATUS_VALUES.join(', ')}`,
  })
  appointment_status?: ReservationStatusApi;
}
