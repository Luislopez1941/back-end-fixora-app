/**
 * Estados de cita — debe coincidir con enum ReservationStatus en schema.prisma
 */
export enum ReservationStatusApi {
  pending = 'pending',
  confirmed = 'confirmed',
  in_progress = 'in_progress',
  finished_work = 'finished_work',
  completed_work = 'completed_work',
  cancelled = 'cancelled',
  completed = 'completed',
  rejected = 'rejected',
}

export const RESERVATION_STATUS_VALUES = Object.values(
  ReservationStatusApi,
) as ReservationStatusApi[];

export const RESERVATION_STATUS_LABELS: Record<
  ReservationStatusApi,
  string
> = {
  [ReservationStatusApi.pending]: 'Pendiente',
  [ReservationStatusApi.confirmed]: 'Confirmada',
  [ReservationStatusApi.in_progress]: 'En curso',
  [ReservationStatusApi.finished_work]: 'Trabajo terminado',
  [ReservationStatusApi.completed_work]: 'Trabajo terminado (legacy)',
  [ReservationStatusApi.cancelled]: 'Cancelada',
  [ReservationStatusApi.completed]: 'Concluida / pagada',
  [ReservationStatusApi.rejected]: 'Rechazada',
};
