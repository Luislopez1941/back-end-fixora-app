import { Injectable, OnModuleInit } from '@nestjs/common';
import { JobQueueService } from '../../common/jobs/job-queue.service';
import { NotificationService } from '../notification/notification.service';
import { CreateNotificationDto } from '../notification/dto/create-notification.dto';
import { SocketGateway } from './socket.gateway';

export const NOTIFICATION_DELIVERY_JOB = 'notification.deliver';

export interface NotificationDeliveryPayload {
  notification: CreateNotificationDto;
  /** Si es true, avisa en tiempo real al destinatario (`new-notification` + contador de no leídas). */
  realtime?: boolean;
}

/**
 * Trabajo en segundo plano: guarda la notificación y avisa al destinatario por socket.
 * Así crear una propuesta o completar una cita responde sin esperar a la notificación.
 */
@Injectable()
export class NotificationDeliveryJob implements OnModuleInit {
  constructor(
    private readonly jobs: JobQueueService,
    private readonly notifications: NotificationService,
    private readonly socketGateway: SocketGateway,
  ) {}

  onModuleInit() {
    this.jobs.register(
      NOTIFICATION_DELIVERY_JOB,
      (payload: NotificationDeliveryPayload) => this.deliver(payload),
    );
  }

  private async deliver({
    notification,
    realtime,
  }: NotificationDeliveryPayload) {
    const created = await this.notifications.create(notification);
    if (!realtime) return;
    const userId = Number(notification.user_id);
    try {
      await this.socketGateway.sendToUser(
        String(userId),
        'new-notification',
        created?.data,
      );
      await this.socketGateway.emitUnreadCount(userId);
    } catch (error) {
      // La notificación ya quedó guardada: no se reintenta solo por el aviso en tiempo real
      console.error(
        '⚠️ No se pudo emitir la notificación en tiempo real:',
        error,
      );
    }
  }
}
