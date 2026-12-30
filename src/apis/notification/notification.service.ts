import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdateNotificationDto } from './dto/update-notification.dto';

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createNotificationDto: CreateNotificationDto) {
    try {
      const notification = await this.prisma.notification.create({
        data: createNotificationDto,
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          fromUser: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          job: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
          proposal: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
        },
      });

      return {
        status: 'success',
        message: 'Notificación creada exitosamente',
        data: notification,
      };
    } catch (error) {
      throw new Error(`Error al crear notificación: ${error.message}`);
    }
  }

  async countUnread(userId: string | number): Promise<number> {
    try {
      return await this.prisma.notification.count({
        where: {
          user_id: Number(userId),
          is_read: false,
        },
      });
    } catch {
      return 0;
    }
  }

  async findAllByUserId(
    userId: string,
    opts: { limit?: number; cursor?: number; unreadOnly?: boolean; types?: string[] } = {},
  ) {
    try {
      const take = Math.min(Math.max(opts.limit || 50, 1), 100);
      const notificationsQuery = this.prisma.notification.findMany({
        where: {
          user_id: parseInt(userId),
          ...(opts.cursor ? { id: { lt: opts.cursor } } : {}),
          // Filtros opcionales: los contadores de pestañas piden solo lo que necesitan
          ...(opts.unreadOnly ? { is_read: false } : {}),
          ...(opts.types?.length ? { type: { in: opts.types as any[] } } : {}),
        },
        take,
        include: {
          fromUser: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          job: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
          proposal: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
        },
        orderBy: { id: 'desc' },
      });
      // El contador de no leídas va en una consulta aparte (en paralelo), no contando la lista en memoria
      const [notifications, unreadCount] = await Promise.all([notificationsQuery, this.countUnread(userId)]);


      return {
        status: 'success',
        message: 'Notificaciones obtenidas exitosamente',
        data: {
          notifications,
          unreadCount,
          total: notifications.length,
          // Siguiente página: pasar ?cursor=<next_cursor>
          next_cursor: notifications.length === take ? notifications[notifications.length - 1].id : null,
        },
      };
    } catch (error) {
      throw new Error(`Error al obtener notificaciones: ${error.message}`);
    }
  }

  async findOne(id: number) {
    try {
      const notification = await this.prisma.notification.findUnique({
        where: { id },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          fromUser: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          job: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
          proposal: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
        },
      });

      if (!notification) {
        throw new NotFoundException(`Notificación con ID ${id} no encontrada`);
      }

      return {
        status: 'success',
        message: 'Notificación obtenida exitosamente',
        data: notification,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new Error(`Error al obtener notificación: ${error.message}`);
    }
  }

  async update(id: number, updateNotificationDto: UpdateNotificationDto) {
    try {
      const notification = await this.prisma.notification.update({
        where: { id },
        data: updateNotificationDto,
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          fromUser: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          job: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
          proposal: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
        },
      });

      return {
        status: 'success',
        message: 'Notificación actualizada exitosamente',
        data: notification,
      };
    } catch (error) {
      throw new Error(`Error al actualizar notificación: ${error.message}`);
    }
  }

  async markAsRead(id: number) {
    try {
      const notification = await this.prisma.notification.findUnique({
        where: { id },
      });

      if (!notification) {
        throw new NotFoundException(`Notificación con ID ${id} no encontrada`);
      }

      const updatedNotification = await this.prisma.notification.update({
        where: { id },
        data: {
          is_read: true,
          read_at: new Date(),
        },
        include: {
          user: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          fromUser: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
            },
          },
          job: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
          proposal: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
        },
      });

      return {
        status: 'success',
        message: 'Notificación marcada como leída exitosamente',
        data: updatedNotification,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new Error(
        `Error al marcar notificación como leída: ${error.message}`,
      );
    }
  }

  /** Marca como leídas todas (o solo las de ciertos tipos) en una sola consulta. */
  async markAllAsRead(userId: string, types?: string[]) {
    try {
      const result = await this.prisma.notification.updateMany({
        where: {
          user_id: parseInt(userId),
          is_read: false,
          ...(types?.length ? { type: { in: types as any[] } } : {}),
        },
        data: {
          is_read: true,
          read_at: new Date(),
        },
      });

      return {
        status: 'success',
        message: 'Todas las notificaciones marcadas como leídas exitosamente',
        data: {
          count: result.count,
          userId: parseInt(userId),
        },
      };
    } catch (error) {
      throw new Error(
        `Error al marcar todas las notificaciones como leídas: ${error.message}`,
      );
    }
  }

  async remove(id: number) {
    try {
      await this.prisma.notification.delete({
        where: { id },
      });

      return {
        status: 'success',
        message: 'Notificación eliminada exitosamente',
      };
    } catch (error) {
      throw new Error(`Error al eliminar notificación: ${error.message}`);
    }
  }
}
