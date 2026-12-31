import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { SocketService } from './socket.service';
import { SupabaseService } from './supabase.service';
import { NotificationService } from '../notification/notification.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Logger } from '@nestjs/common';
import { MessageStatus } from '@prisma/client';

@WebSocketGateway({
  cors: {
    origin: '*', // Configura esto según tu frontend
    methods: ['GET', 'POST'],
    credentials: true,
  },
  namespace: '/socket', // Restaurar el namespace para que funcione con tu frontend
  path: '/socket.io',
})
export class SocketGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(SocketGateway.name);
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private readonly HEARTBEAT_INTERVAL = 30000; // 30 segundos

  constructor(
    private socketService: SocketService,
    private supabaseService: SupabaseService,
    private notificationService: NotificationService,
    private prisma: PrismaService,
  ) {}

  @SubscribeMessage('get-chats-user')
  async handleGetChatsUser(client: Socket, data: { userId: string }) {
    try {
      console.log('========================================');
      console.log('=== SOLICITUD DE CHATS RECIBIDA ===');
      console.log('========================================');
      console.log('Socket ID:', client.id);
      console.log('Data recibida:', JSON.stringify(data, null, 2));
      console.log('Timestamp:', new Date().toISOString());

      const user = this.socketService.getUser(client.id);
      console.log(
        'Usuario autenticado:',
        user ? { userId: user.userId, email: user.email } : 'No autenticado',
      );

      if (!user) {
        console.log('❌ Usuario no autenticado');
        this.logger.warn(
          `Unauthenticated user attempted to get chats: ${client.id}`,
        );
        client.emit('get-chats-user-error', {
          success: false,
          message: 'Usuario no autenticado',
          code: 'UNAUTHENTICATED',
        });
        console.log('========================================\n');
        return;
      }

      if (!data || !data.userId) {
        console.log('❌ userId no proporcionado');
        client.emit('get-chats-user-error', {
          success: false,
          message: 'ID de usuario requerido',
          code: 'MISSING_USER_ID',
        });
        console.log('========================================\n');
        return;
      }

      // Solo los chats propios: el userId del mensaje debe ser el del token de la conexión
      if (Number(data.userId) !== Number(user.userId)) {
        client.emit('get-chats-user-error', {
          success: false,
          message: 'Solo puedes ver tus propios chats',
          code: 'FORBIDDEN',
        });
        return;
      }
      console.log('Buscando chats para usuario:', data.userId);
      const chats = await this.socketService.getUserChatSummaries(data.userId);
      console.log('Chats encontrados:', chats.length);

      // Verificar previous_message antes de enviar
      chats.forEach((chat, index) => {
        if (chat.previous_message) {
          const hasUnreadCount = 'unread_count' in chat.previous_message;
          console.log(`Chat ${index + 1} (ID: ${chat.id}) - previous_message:`);
          console.log(`  - Tiene unread_count:`, hasUnreadCount);
          if (hasUnreadCount) {
            console.log(
              `  - unread_count value:`,
              chat.previous_message.unread_count,
            );
          } else {
            console.error(`  ❌ ERROR: NO tiene unread_count!`);
            console.error(
              `  previous_message completo:`,
              JSON.stringify(chat.previous_message, null, 2),
            );
          }
        }
      });

      // FORZAR unread_count en previous_message antes de enviar
      chats.forEach((chat) => {
        if (chat.previous_message) {
          const unreadCount = chat.unread_count || 0;

          // Usar Object.defineProperty para asegurar que se incluya en la serialización
          if (
            !('unread_count' in chat.previous_message) ||
            chat.previous_message.unread_count === undefined
          ) {
            console.log(
              `⚠️ GATEWAY: Forzando unread_count en chat ${chat.id} = ${unreadCount}`,
            );

            // Definir la propiedad de forma explícita
            Object.defineProperty(chat.previous_message, 'unread_count', {
              value: unreadCount,
              writable: true,
              enumerable: true,
              configurable: true,
            });

            // También asignar directamente
            chat.previous_message.unread_count = unreadCount;
          } else {
            // Asegurar que el valor no sea undefined
            if (
              chat.previous_message.unread_count === undefined ||
              chat.previous_message.unread_count === null
            ) {
              chat.previous_message.unread_count = unreadCount;
            }
          }
        }
      });

      console.log(
        'Primeros 3 chats (completo):',
        JSON.stringify(chats.slice(0, 3), null, 2),
      );

      const result = {
        success: true,
        chats: chats,
      };

      // Verificar el resultado antes de enviar y FORZAR unread_count en TODOS los chats
      console.log('📤 Verificando resultado antes de enviar...');
      result.chats.forEach((chat: any, index: number) => {
        if (chat.previous_message) {
          const unreadCount = chat.unread_count || 0;

          // SIEMPRE asegurar que tiene unread_count
          if (
            !('unread_count' in chat.previous_message) ||
            chat.previous_message.unread_count === undefined ||
            chat.previous_message.unread_count === null
          ) {
            console.log(
              `⚠️ GATEWAY: Forzando unread_count en chat ${chat.id} (índice ${index}) = ${unreadCount}`,
            );

            // Usar Object.defineProperty para asegurar que se incluya
            Object.defineProperty(chat.previous_message, 'unread_count', {
              value: unreadCount,
              writable: true,
              enumerable: true,
              configurable: true,
            });

            // También asignar directamente
            chat.previous_message.unread_count = unreadCount;
          }

          if (index === 0) {
            // Log detallado solo para el primer chat
            console.log('Primer chat - previous_message:', {
              id: chat.previous_message.id,
              has_unread_count: 'unread_count' in chat.previous_message,
              unread_count: chat.previous_message.unread_count,
              all_keys: Object.keys(chat.previous_message),
            });
          }
        }
      });

      // Verificar serialización JSON final
      const testJson = JSON.stringify(result.chats[0] || {});
      const testParsed = JSON.parse(testJson);
      if (testParsed.previous_message) {
        console.log(
          '🔍 GATEWAY: Verificación JSON final - previous_message tiene unread_count:',
          'unread_count' in testParsed.previous_message,
        );
        if ('unread_count' in testParsed.previous_message) {
          console.log(
            '  ✅ unread_count en JSON:',
            testParsed.previous_message.unread_count,
          );
        } else {
          console.error('  ❌ unread_count NO está en JSON serializado!');
        }
      }

      console.log('Enviando respuesta con', chats.length, 'chats');
      client.emit('get-chats-user', result);
      this.logger.log(`Chats retrieved successfully for user ${data.userId}`);

      // Emitir solo los conteos (mensajes y notificaciones no leídas)
      // La lista completa de notificaciones se obtiene por API cuando se necesita
      await this.emitUnreadCount(parseInt(data.userId), client.id);

      console.log('✅ Respuesta enviada exitosamente');
      console.log('========================================\n');
    } catch (error) {
      console.error('❌ Error en get-chats-user:', error);
      console.error('Stack trace:', error.stack);
      this.logger.error('Error getting chats user:', error);
      client.emit('get-chats-user-error', {
        success: false,
        message: 'Error al obtener chats',
        code: 'FETCH_ERROR',
        error: error.message,
      });
      console.log('========================================\n');
    }
  }

  // Función helper para emitir el total de mensajes y notificaciones no leídas a un usuario
  async emitUnreadCount(userId: number, socketId?: string) {
    try {
      // Calcular mensajes no leídos
      const totalUnreadMessages =
        await this.socketService.calculateTotalUnreadCount(userId);

      // Calcular notificaciones no leídas (query ligera)
      const totalUnreadNotifications =
        await this.notificationService.countUnread(userId);

      const payload = {
        unreadMessagesCount: totalUnreadMessages, // Mensajes de chat no leídos
        unreadNotificationsCount: totalUnreadNotifications, // Notificaciones no leídas
        userId: userId,
        timestamp: new Date().toISOString(),
      };

      // Si se proporciona socketId, emitir solo a ese socket
      if (socketId) {
        this.server.to(socketId).emit('unread-count', payload);
      } else {
        // Emitir a la sala del usuario (todos sus sockets)
        this.server.to(`user_${userId}`).emit('unread-count', payload);
      }

      console.log(`📊 Conteos para usuario ${userId}:`, {
        mensajes: totalUnreadMessages,
        notificaciones: totalUnreadNotifications,
      });
    } catch (error) {
      console.error('Error emitting unread count:', error);
    }
  }

  // Handler para solicitar el total de mensajes no leídos
  @SubscribeMessage('get-unread-count')
  async handleGetUnreadCount(client: Socket, data: { userId?: string }) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        client.emit('unread-count-error', {
          success: false,
          message: 'Usuario no autenticado',
        });
        return;
      }

      // Siempre los conteos del usuario de la conexión (antes se podía pedir los de cualquiera)
      void data;
      await this.emitUnreadCount(Number(user.userId), client.id);
    } catch (error) {
      console.error('Error in handleGetUnreadCount:', error);
      client.emit('unread-count-error', {
        success: false,
        message: 'Error al obtener mensajes no leídos',
      });
    }
  }

  async handleConnection(client: Socket) {
    this.logger.log(`New connection attempt: ${client.id}`);

    try {
      // Verificar autenticación
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.replace('Bearer ', '');

      if (!token) {
        this.logger.warn(`No token provided for client: ${client.id}`);
        client.emit('error', { message: 'Authentication token required' });
        client.disconnect();
        return;
      }

      // Intentar verificar con JWT propio primero (más rápido)
      let user: any = null;
      try {
        const jwt = require('jsonwebtoken');
        const decoded = jwt.verify(
          token,
          process.env.JWT_SECRET || 'tu-secreto-super-secreto',
        );

        user = {
          id: decoded.sub,
          email: decoded.email,
          user_metadata: {
            type_user: decoded.type_user,
          },
        };
      } catch (jwtError: any) {
        const isExpired =
          jwtError?.name === 'TokenExpiredError' ||
          jwtError?.message === 'jwt expired';

        if (isExpired) {
          this.logger.warn(`Expired token for client: ${client.id}`);
          client.emit('connection-error', {
            message: 'Sesión expirada. Inicia sesión de nuevo.',
            code: 'TOKEN_EXPIRED',
          });
          setTimeout(() => client.disconnect(), 500);
          return;
        }

        this.logger.error(`JWT verification failed:`, jwtError.message);

        // Intentar con Supabase solo si no es expiración
        user = await this.supabaseService.verifyToken(token);
      }

      if (!user) {
        this.logger.warn(`Invalid token for client: ${client.id}`);
        client.emit('connection-error', {
          message: 'Token de autenticación inválido',
          code: 'INVALID_TOKEN',
        });
        // Dar tiempo para que el cliente reciba el error antes de desconectar
        setTimeout(() => {
          client.disconnect();
        }, 2000);
        return;
      }

      // Agregar usuario a la lista de conectados
      this.socketService.addUser(user.id, client.id, {
        email: user.email,
        user_metadata: user.user_metadata,
      });

      // Suscribirse a canales de Supabase para este usuario
      await this.socketService.subscribeToUserChannel(client.id, user.id);

      // Id del usuario en el propio socket: con Redis, cualquier copia del servidor lo ve con fetchSockets()
      client.data.userId = Number(user.id);

      // Unir al usuario a su sala personal
      client.join(`user_${user.id}`);

      this.logger.log(
        `User ${user.email} (ID: ${user.id}) connected with socket ${client.id}`,
      );

      // Confirmar conexión de inmediato (no bloquear handshake)
      client.emit('connected', {
        message: 'Conectado exitosamente',
        user: {
          id: user.id,
          email: user.email,
        },
        socketId: client.id,
        timestamp: new Date().toISOString(),
      });

      const userId = user.id;

      // Trabajo pesado en background para no retrasar la conexión
      void (async () => {
        try {
          const updatedCount =
            await this.socketService.updatePendingMessagesToDelivered(userId);

          const userIdsWithChats =
            await this.socketService.getUserIdsWithChats(userId.toString());

          if (updatedCount > 0) {
            for (const relatedUserId of userIdsWithChats) {
              const relatedUserChats =
                await this.socketService.getUserChatSummaries(
                  relatedUserId.toString(),
                );
              await this.sendToUser(relatedUserId.toString(), 'get-chats-user', {
                success: true,
                chats: relatedUserChats,
              });
            }
          }

          await this.emitUnreadCount(userId, client.id);

          for (const relatedUserId of userIdsWithChats) {
            await this.sendToUser(relatedUserId.toString(), 'user-online', {
              user_id: userId,
              is_online: true,
              timestamp: new Date().toISOString(),
            });
          }
        } catch (bgError) {
          this.logger.error('Background connection setup error:', bgError);
        }
      })();
    } catch (error) {
      this.logger.error(`Connection error for client ${client.id}:`, error);
      client.emit('error', { message: 'Connection failed' });
      client.disconnect();
    }
  }

  async handleDisconnect(client: Socket) {
    try {
      console.log('========================================');
      console.log('=== USUARIO DESCONECTADO ===');
      console.log('========================================');
      console.log('Socket ID:', client.id);
      console.log('Timestamp:', new Date().toISOString());

      const user = this.socketService.getUser(client.id);

      if (user) {
        console.log('Usuario desconectado:', {
          userId: user.userId,
          email: user.email,
        });
        this.logger.log(`User ${user.email} disconnected`);

        // Obtener usuarios que tienen chats con este usuario antes de removerlo
        const userIdsWithChats = await this.socketService.getUserIdsWithChats(
          user.userId.toString(),
        );
        console.log('Usuarios con chats relacionados:', userIdsWithChats);

        // Remover usuario de la lista de conectados
        this.socketService.removeUser(client.id);
        console.log('Usuario removido de la lista de conectados');

        // Si sigue conectado en otro dispositivo (o en otra copia del servidor), no se anuncia como desconectado
        if (await this.isUserOnline(user.userId)) {
          console.log('El usuario sigue conectado en otro dispositivo; no se envía user-offline');
          return;
        }

        // Notificar a usuarios que tienen chats con este usuario que está offline
        console.log('Enviando notificaciones user-offline...');
        for (const relatedUserId of userIdsWithChats) {
          const sent = await this.sendToUser(
            relatedUserId.toString(),
            'user-offline',
            {
              user_id: user.userId,
              is_online: false,
              timestamp: new Date().toISOString(),
            },
          );
          console.log(
            `Notificación enviada a usuario ${relatedUserId}:`,
            sent ? '✅' : '❌',
          );
        }

        // Emitir user-status-changed a todos los usuarios conectados
        if (this.server) {
          this.server.emit('user-status-changed', {
            user_id: user.userId,
            is_online: false,
            timestamp: new Date().toISOString(),
          });
        }

        // Notificar a otros usuarios sobre la desconexión (opcional)
        client.broadcast.emit('user_disconnected', {
          userId: user.userId,
          socketId: client.id,
        });

        console.log('✅ Proceso de desconexión completado');
        console.log('========================================\n');
      } else {
        console.log('⚠️ Usuario no encontrado en la lista de conectados');
        console.log('========================================\n');
      }
    } catch (error) {
      console.error('❌ Error en handleDisconnect:', error);
      this.logger.error(`Disconnect error for client ${client.id}:`, error);
    }
  }

  @SubscribeMessage('join_room')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { room: string },
  ) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        client.emit('error', { message: 'User not authenticated' });
        return;
      }

      // Solo su propia sala (user_<id>): entrar a la de otro dejaba recibir sus mensajes
      if (data?.room !== `user_${user.userId}`) {
        client.emit('error', { message: 'No puedes entrar a esa sala' });
        return;
      }
      client.join(data.room);
      client.emit('joined_room', { room: data.room });

      this.logger.log(`User ${user.email} joined room: ${data.room}`);
    } catch (error) {
      this.logger.error('Error joining room:', error);
      client.emit('error', { message: 'Failed to join room' });
    }
  }

  @SubscribeMessage('leave_room')
  async handleLeaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { room: string },
  ) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        client.emit('error', { message: 'User not authenticated' });
        return;
      }

      client.leave(data.room);
      client.emit('left_room', { room: data.room });

      this.logger.log(`User ${user.email} left room: ${data.room}`);
    } catch (error) {
      this.logger.error('Error leaving room:', error);
      client.emit('error', { message: 'Failed to leave room' });
    }
  }

  @SubscribeMessage('send-message')
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      room: string;
      message: string;
      type?: string;
      issuer_id: number;
      receiver_id: number;
      chat_id: number;
      issuer_has_chat_open?: boolean;
    },
  ) {
    try {
      console.log('========================================');
      console.log('=== EVENTO send-message RECIBIDO ===');
      console.log('========================================');
      console.log('Socket ID:', client.id);
      console.log('Timestamp:', new Date().toISOString());
      console.log('Data recibida:', JSON.stringify(data, null, 2));

      const user = this.socketService.getUser(client.id);
      console.log(
        'Usuario autenticado:',
        user ? { userId: user.userId, email: user.email } : 'No autenticado',
      );

      if (!user) {
        console.log('❌ Usuario no autenticado');
        this.logger.warn(
          `Unauthenticated user attempted to send message: ${client.id}`,
        );
        client.emit('send-message-error', {
          success: false,
          message: 'Usuario no autenticado. Inicia sesión de nuevo.',
          code: 'UNAUTHENTICATED',
          _tempId: (data as any)._tempId,
        });
        console.log('========================================\n');
        return;
      }

      // Validar datos requeridos
      if (
        !data.message ||
        !data.issuer_id ||
        !data.receiver_id ||
        !data.chat_id
      ) {
        console.log('❌ Datos incompletos');
        this.logger.warn(`Invalid message data from user ${user.email}:`, data);
        client.emit('send-message-error', {
          success: false,
          message: 'Datos de mensaje incompletos',
          code: 'INVALID_DATA',
        });
        console.log('========================================\n');
        return;
      }

      // El mensaje sale a nombre del usuario de la conexión y solo en un chat donde están los dos
      const chat = await this.prisma.chat.findUnique({
        where: { id: Number(data.chat_id) },
        select: { issuer_id: true, receiver_id: true },
      });
      const members = chat ? [chat.issuer_id, chat.receiver_id] : [];
      if (
        Number(data.issuer_id) !== Number(user.userId) ||
        !members.includes(Number(data.issuer_id)) ||
        !members.includes(Number(data.receiver_id))
      ) {
        client.emit('send-message-error', {
          success: false,
          message: 'No puedes enviar mensajes en este chat',
          code: 'FORBIDDEN',
          _tempId: (data as any)._tempId,
        });
        return;
      }

      console.log(
        `📤 Procesando mensaje de ${user.email} al chat ${data.chat_id}`,
      );
      console.log('Campos del mensaje:');
      console.log('  - message:', data.message);
      console.log('  - issuer_id:', data.issuer_id);
      console.log('  - receiver_id:', data.receiver_id);
      console.log('  - chat_id:', data.chat_id);
      console.log('  - room:', data.room);
      console.log('  - type:', data.type);

      const result = await this.socketService.sendNewMessage(data);

      if (result.status === 'success') {
        if (!result.data) {
          client.emit('send-message-error', {
            success: false,
            message: 'No se pudo obtener el mensaje creado',
            code: 'SEND_FAILED',
          });
          return;
        }

        const savedMessage = result.data;
        const [isReceiverOnline, receiverHasChatOpen] = await Promise.all([
          this.isUserOnline(data.receiver_id),
          this.isChatOpenForUser(Number(data.receiver_id), Number(data.chat_id)),
        ]);
        const issuerHasChatOpen = data.issuer_has_chat_open === true;
        const bothUsersInChat = issuerHasChatOpen && receiverHasChatOpen;

        // Determinar estado inicial del mensaje
        let initialStatus: MessageStatus = MessageStatus.sent;
        if (bothUsersInChat) {
          initialStatus = MessageStatus.read;
        } else if (isReceiverOnline) {
          initialStatus = MessageStatus.delivered;
        }

        // ─── PASO 1: EMITIR INMEDIATAMENTE A EMISOR Y RECEPTOR ────────────────
        // Esto es lo que hace WhatsApp: el mensaje aparece al instante
        savedMessage.message_status = initialStatus;

        // Emitir al emisor inmediatamente (aparece en su pantalla)
        client.emit('send-message', { newMessage: savedMessage });

        // Emitir al receptor inmediatamente
        const messagePayload = {
          ...savedMessage,
          issuer_id: data.issuer_id,
          receiver_id: data.receiver_id,
          chat_id: data.chat_id,
          message_status: initialStatus,
        };
        this.sendRealtimeMessage(messagePayload);

        // ─── PASO 2: TRABAJO PESADO EN BACKGROUND (no bloquea el emit) ────────
        (async () => {
          try {
            // Actualizar estado en BD si no es 'sent'
            if (initialStatus !== MessageStatus.sent) {
              const isRead = initialStatus === MessageStatus.read;
              const updatedMessage = await this.prisma.message.update({
                where: { id: savedMessage.id },
                data: {
                  message_status: initialStatus,
                  ...(isRead && { is_read: true, read_at: new Date() }),
                },
              });

              // Notificar cambio de estado al emisor
              await this.sendToUser(
                data.issuer_id.toString(),
                'message-status-updated',
                {
                  messageId: savedMessage.id,
                  chatId: data.chat_id,
                  message_status: initialStatus,
                  message: { ...savedMessage, ...updatedMessage },
                },
              );

              if (isRead) {
                await this.sendToUser(
                  data.receiver_id.toString(),
                  'message-status-updated',
                  {
                    messageId: savedMessage.id,
                    chatId: data.chat_id,
                    message_status: MessageStatus.read,
                    message: { ...savedMessage, ...updatedMessage },
                  },
                );
              }
            }

            // Actualizar listas de chats de ambos usuarios
            const [issuerChats, receiverChats] = await Promise.all([
              this.socketService.getUserChatSummaries(data.issuer_id.toString()),
              this.socketService.getUserChatSummaries(data.receiver_id.toString()),
            ]);

            client.emit('get-chats-user', { success: true, chats: issuerChats });
            this.sendToUser(data.receiver_id.toString(), 'get-chats-user', {
              success: true,
              chats: receiverChats,
            });

            // Notificaciones: job-proposal.service ya crea las de propuesta

            // Actualizar contadores no leídos
            await Promise.all([
              this.emitUnreadCount(data.receiver_id),
              this.emitUnreadCount(data.issuer_id, client.id),
            ]);
          } catch (bgError) {
            this.logger.error('Background processing error after send:', bgError);
          }
        })();

        this.logger.log(`Message sent successfully by ${user.email}`);
      } else {
        console.log('❌ Error al enviar mensaje:', result.message);
        this.logger.error(
          `Failed to send message from ${user.email}:`,
          result.message,
        );
        client.emit('send-message-error', {
          success: false,
          message: result.message || 'Error al enviar el mensaje',
          code: 'SEND_FAILED',
        });
        console.log('========================================\n');
      }
    } catch (error) {
      console.error('❌ Error inesperado en send-message:', error);
      console.error('Stack trace:', error.stack);
      this.logger.error('Unexpected error sending message:', error);

      // Enviar error sin desconectar al cliente
      client.emit('send-message-error', {
        success: false,
        message: 'Error interno del servidor',
        code: 'INTERNAL_ERROR',
        details:
          process.env.NODE_ENV === 'development' ? error.message : undefined,
      });

      // NO desconectar al cliente, solo loggear el error
      this.logger.warn(
        `Error handled for client ${client.id}, connection maintained`,
      );
    }
  }

  // Método para manejar el evento de typing
  @SubscribeMessage('typing')
  async handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      issuer_id: number;
      receiver_id: number;
      chat_id: number;
      is_typing: boolean;
      room?: string;
    },
  ) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        this.logger.warn(
          `Unauthenticated user attempted to send typing event: ${client.id}`,
        );
        return;
      }

      // Validar datos requeridos
      if (
        data.issuer_id === undefined ||
        data.receiver_id === undefined ||
        data.is_typing === undefined
      ) {
        this.logger.warn(`Invalid typing data from user ${user.email}:`, data);
        return;
      }
      // "Escribiendo..." solo a nombre propio
      if (Number(data.issuer_id) !== Number(user.userId)) return;

      // Reenviar el evento de typing al receptor
      const typingData = {
        issuer_id: data.issuer_id,
        receiver_id: data.receiver_id,
        chat_id: data.chat_id,
        is_typing: data.is_typing,
        room: data.room,
        timestamp: new Date().toISOString(),
      };

      // Enviar el evento de typing SOLO al receptor
      await this.sendToUser(data.receiver_id.toString(), 'typing', typingData);

      this.logger.log(
        `Typing event sent from ${data.issuer_id} to ${data.receiver_id}: ${data.is_typing}`,
      );
    } catch (error) {
      this.logger.error('Error handling typing event:', error);
    }
  }

  // Método para confirmar que el mensaje fue recibido
  @SubscribeMessage('message-received-confirmation')
  async handleMessageReceivedConfirmation(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: number; userId: number },
  ) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        client.emit('error', { message: 'User not authenticated' });
        return;
      }

      this.logger.log(
        `Message ${data.messageId} received confirmation from user ${data.userId}`,
      );

      // Notificar al emisor que el mensaje fue recibido
      await this.sendToUser(data.userId.toString(), 'message-delivered', {
        messageId: data.messageId,
        receivedBy: user.userId,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.error('Error handling message received confirmation:', error);
      client.emit('error', { message: 'Failed to confirm message received' });
    }
  }

  @SubscribeMessage('get_online_users')
  async handleGetOnlineUsers(@ConnectedSocket() client: Socket) {
    try {
      const user = this.socketService.getUser(client.id);
      if (!user) {
        client.emit('error', { message: 'User not authenticated' });
        return;
      }

      // Retornar lista de usuarios conectados directamente desde el Map (O(1))
      // El Map se mantiene actualizado por handleConnection/handleDisconnect
      // Todos los sockets de todas las copias del servidor (con Redis); sin Redis, los de esta copia
      const sockets = await this.server.fetchSockets();
      const uniqueUserIds = [
        ...new Set(
          sockets
            .map((s) => Number(s.data?.userId))
            .filter((id) => Number.isFinite(id)),
        ),
      ];

      client.emit('online_users', uniqueUserIds);
      this.logger.log(`Online users sent to ${user.email}: ${uniqueUserIds.length} users`);
    } catch (error) {
      this.logger.error('Error getting online users:', error);
      client.emit('error', { message: 'Failed to get online users' });
    }
  }

  /**
   * ¿El usuario tiene algún socket conectado? Consulta la sala `user_<id>`, así funciona igual con una copia del
   * servidor (memoria) o con varias (Redis). Antes se buscaba en un Map local y en clúster daba "desconectado".
   */
  async isUserOnline(userId: number | string): Promise<boolean> {
    if (!this.server) return false;
    try {
      const sockets = await this.server.in(`user_${userId}`).fetchSockets();
      return sockets.length > 0;
    } catch (error: any) {
      this.logger.warn(`isUserOnline(${userId}) falló: ${error?.message ?? error}`);
      return false;
    }
  }

  /** ¿El usuario tiene abierto este chat en algún dispositivo? (sockets en `chat_<id>` cuyo data.userId coincide). */
  async isChatOpenForUser(userId: number, chatId: number): Promise<boolean> {
    if (!this.server) return false;
    try {
      const sockets = await this.server.in(`chat_${chatId}`).fetchSockets();
      return sockets.some((s) => Number(s.data?.userId) === Number(userId));
    } catch (error: any) {
      this.logger.warn(`isChatOpenForUser(${userId}, ${chatId}) falló: ${error?.message ?? error}`);
      return this.socketService.isChatOpenForUser(userId, chatId);
    }
  }

  /**
   * Envía un evento a todos los dispositivos del usuario (sala `user_<id>`). Funciona entre copias del servidor con
   * Redis. Devuelve si el usuario estaba conectado.
   */
  async sendToUser(userId: string, event: string, data: any) {
    if (!this.server) {
      this.logger.warn(`❌ Server not available`);
      return false;
    }
    try {
      const online = await this.isUserOnline(userId);
      if (online) {
        this.server.to(`user_${userId}`).emit(event, data);
      }
      return online;
    } catch (error) {
      this.logger.error(`❌ Error sending '${event}' to user ${userId}:`, error);
      return false;
    }
  }

  // Método para verificar usuarios conectados
  getConnectedUsers() {
    const users = this.socketService.getAllUsers();
    // Filtrar duplicados por userId
    const uniqueUsers = users.filter(
      (user, index, self) =>
        index === self.findIndex((u) => u.userId === user.userId),
    );
    this.logger.log(
      `Connected users: ${uniqueUsers.length}`,
      uniqueUsers.map((u) => ({ userId: u.userId, email: u.email })),
    );
    return uniqueUsers;
  }

  // Método para verificar estado real de conexiones
  verifyConnectionStatus() {
    const users = this.socketService.getAllUsers();
    const connectedUsers: any[] = [];
    const disconnectedUsers: any[] = [];

    if (!this.server || !this.server.sockets || !this.server.sockets.sockets) {
      this.logger.warn(
        `❌ Server sockets not available for connection status check`,
      );
      return { connectedUsers, disconnectedUsers };
    }

    for (const user of users) {
      try {
        const socket = this.server.sockets.sockets.get(user.socketId);
        if (socket && socket.connected) {
          connectedUsers.push({
            userId: user.userId,
            email: user.email,
            socketId: user.socketId,
          });
        } else {
          disconnectedUsers.push({
            userId: user.userId,
            email: user.email,
            socketId: user.socketId,
          });
          // Limpiar usuarios desconectados
          this.socketService.removeUser(user.socketId);
        }
      } catch (error) {
        this.logger.warn(`Error checking socket ${user.socketId}:`, error);
        disconnectedUsers.push({
          userId: user.userId,
          email: user.email,
          socketId: user.socketId,
        });
        this.socketService.removeUser(user.socketId);
      }
    }

    this.logger.log(`🔍 Connection Status Check:`);
    this.logger.log(
      `✅ Actually connected: ${connectedUsers.length}`,
      connectedUsers,
    );
    this.logger.log(
      `❌ Actually disconnected: ${disconnectedUsers.length}`,
      disconnectedUsers,
    );

    return { connectedUsers, disconnectedUsers };
  }

  // Método para debuggear salas
  debugRooms() {
    try {
      if (this.server && this.server.sockets && this.server.sockets.adapter) {
        const rooms = this.server.sockets.adapter.rooms;
        this.logger.log('Available rooms:', Array.from(rooms.keys()));
        return Array.from(rooms.keys());
      } else {
        this.logger.warn('Server or adapter not available for room debugging');
        return [];
      }
    } catch (error) {
      this.logger.error('Error debugging rooms:', error);
      return [];
    }
  }

  // Método para enviar mensaje a una sala
  async sendToRoom(room: string, event: string, data: any) {
    this.server.to(room).emit(event, data);
  }

  // Método para broadcast global
  async broadcast(event: string, data: any) {
    this.server.emit(event, data);
  }

  // Método para notificar nuevos mensajes automáticamente
  async notifyNewMessage(messageData: any) {
    try {
      const { issuer_id, receiver_id, chat_id } = messageData;

      // A ambos usuarios y a la sala del chat, en paralelo
      await Promise.all([
        this.sendToUser(issuer_id.toString(), 'new_message_received', messageData),
        this.sendToUser(receiver_id.toString(), 'new_message_received', messageData),
        this.sendToRoom(`chat_${chat_id}`, 'new_message_received', messageData),
      ]);

      this.logger.log(
        `New message notification sent to users ${issuer_id} and ${receiver_id}`,
      );
    } catch (error) {
      this.logger.error('Error notifying new message:', error);
    }
  }

  // Método mejorado para enviar mensajes con múltiples estrategias
  async sendMessageWithMultipleStrategies(
    messageData: any,
    eventName: string = 'new_message',
  ) {
    try {
      const { issuer_id, receiver_id, chat_id, room } = messageData;

      this.logger.log(
        `Sending message with multiple strategies to users ${issuer_id} and ${receiver_id}`,
      );

      let issuerSent = false;
      let receiverSent = false;

      // Estrategia 1: Enviar por socket ID específico
      try {
        issuerSent = await this.sendToUser(
          issuer_id.toString(),
          eventName,
          messageData,
        );
        receiverSent = await this.sendToUser(
          receiver_id.toString(),
          eventName,
          messageData,
        );
      } catch (error) {
        this.logger.warn('Error in strategy 1 (socket ID):', error.message);
      }

      // Estrategia 2: Enviar por salas de usuario
      try {
        this.server.to(`user_${issuer_id}`).emit(eventName, messageData);
        this.server.to(`user_${receiver_id}`).emit(eventName, messageData);
        this.logger.log(
          `Sent to user rooms: user_${issuer_id}, user_${receiver_id}`,
        );
      } catch (error) {
        this.logger.warn('Error in strategy 2 (user rooms):', error.message);
      }

      // Estrategia 3: Enviar por sala de chat
      try {
        this.server.to(`chat_${chat_id}`).emit(eventName, messageData);
        this.logger.log(`Sent to chat room: chat_${chat_id}`);
      } catch (error) {
        this.logger.warn('Error in strategy 3 (chat room):', error.message);
      }

      // Estrategia 4: Enviar por sala específica si existe
      if (room) {
        try {
          this.server.to(room).emit(eventName, messageData);
          this.logger.log(`Sent to specific room: ${room}`);
        } catch (error) {
          this.logger.warn(
            'Error in strategy 4 (specific room):',
            error.message,
          );
        }
      }

      // Estrategia 5: Broadcast global como último recurso
      try {
        this.server.emit(eventName, messageData);
        this.logger.log('Sent via global broadcast');
      } catch (error) {
        this.logger.warn(
          'Error in strategy 5 (global broadcast):',
          error.message,
        );
      }

      this.logger.log(
        `Message sent with multiple strategies - Issuer: ${issuerSent}, Receiver: ${receiverSent}`,
      );

      return { issuerSent, receiverSent };
    } catch (error) {
      this.logger.error(
        'Error sending message with multiple strategies:',
        error,
      );
      return { issuerSent: false, receiverSent: false };
    }
  }

  // Método específico para enviar mensajes en tiempo real SOLO al receptor
  async sendRealtimeMessage(messageData: any) {
    try {
      const { issuer_id, receiver_id, chat_id } = messageData;

      this.logger.log(
        `📨 Sending real-time message from ${issuer_id} to ${receiver_id}`,
      );

      // Enviar SOLO al receptor usando múltiples estrategias
      let receiverSent = false;

      // Estrategia 1: Socket directo del receptor
      try {
        receiverSent = await this.sendToUser(
          receiver_id.toString(),
          'received-message',
          {
            ...messageData,
            eventType: 'received-message',
            timestamp: new Date().toISOString(),
          },
        );
      } catch (error) {
        this.logger.warn('Error sending to receiver socket:', error.message);
      }

      // Estrategia 2: Sala personal del receptor (si no se envió por socket directo)
      if (!receiverSent) {
        try {
          this.server.to(`user_${receiver_id}`).emit('received-message', {
            ...messageData,
            eventType: 'received-message',
            timestamp: new Date().toISOString(),
          });
          receiverSent = true;
        } catch (error) {
          this.logger.warn('Error sending to user room:', error.message);
        }
      }

      // Estrategia 3: Sala del chat solo si no llegó por usuario directo
      if (!receiverSent) {
        try {
          this.server
            .to(`chat_${chat_id}`)
            .except(`user_${issuer_id}`)
            .emit('received-message', {
              ...messageData,
              eventType: 'received-message',
              timestamp: new Date().toISOString(),
            });
        } catch (error) {
          this.logger.warn('Error sending to chat room:', error.message);
        }
      }

      this.logger.log(`📨 Real-time message sent - Receiver: ${receiverSent}`);

      return { receiverSent };
    } catch (error) {
      this.logger.error('Error sending real-time message:', error);
      return { receiverSent: false };
    }
  }

  // Método para enviar mensaje a múltiples usuarios
  async sendToUsers(
    userIds: string[],
    event: string,
    message: any,
  ): Promise<number> {
    let sentCount = 0;
    for (const userId of userIds) {
      const sent = await this.sendToUser(userId, event, message);
      if (sent) sentCount++;
    }
    this.logger.log(
      `Sent event '${event}' to ${sentCount}/${userIds.length} users`,
    );
    return sentCount;
  }

  // Método para mantener conexión activa
  @SubscribeMessage('ping')
  async handlePing(client: Socket) {
    try {
      const user = this.socketService.getUser(client.id);
      if (user) {
        // Actualizar timestamp del último ping
        this.socketService.updateLastPing(client.id);

        client.emit('pong', {
          timestamp: new Date().toISOString(),
          userId: user.userId,
          socketId: client.id,
          connected: true,
        });
        this.logger.log(`Ping received from ${user.email} (${user.userId})`);
      } else {
        client.emit('pong', {
          timestamp: new Date().toISOString(),
          connected: false,
          error: 'User not found',
        });
      }
    } catch (error) {
      this.logger.error('Error handling ping:', error);
      client.emit('pong', {
        timestamp: new Date().toISOString(),
        connected: false,
        error: error.message,
      });
    }
  }

  // Evento para desconexión explícita del usuario
  @SubscribeMessage('user-disconnect')
  async handleUserDisconnect(@ConnectedSocket() client: Socket) {
    try {
      const user = this.socketService.getUser(client.id);

      if (user) {
        console.log('Usuario solicitando desconexión:', {
          userId: user.userId,
          email: user.email,
        });

        // Obtener usuarios que tienen chats con este usuario
        const userIdsWithChats = await this.socketService.getUserIdsWithChats(
          user.userId.toString(),
        );

        // Remover usuario de la lista de conectados
        this.socketService.removeUser(client.id);

        // Notificar a usuarios que tienen chats con este usuario
        for (const relatedUserId of userIdsWithChats) {
          await this.sendToUser(relatedUserId.toString(), 'user-offline', {
            user_id: user.userId,
            is_online: false,
            timestamp: new Date().toISOString(),
          });
        }

        // Emitir user-status-changed a todos los usuarios conectados
        if (this.server) {
          this.server.emit('user-status-changed', {
            user_id: user.userId,
            is_online: false,
            timestamp: new Date().toISOString(),
          });
        }

        // Desconectar el socket
        client.disconnect();

        this.logger.log(
          `User ${user.email} disconnected via user-disconnect event`,
        );
      }
    } catch (error) {
      this.logger.error('Error handling user-disconnect:', error);
    }
  }

  // Evento para cuando el usuario cierra sesión explícitamente
  @SubscribeMessage('logout')
  async handleLogout(@ConnectedSocket() client: Socket) {
    try {
      console.log('========================================');
      console.log('=== LOGOUT EXPLÍCITO ===');
      console.log('========================================');
      console.log('Socket ID:', client.id);
      console.log('Timestamp:', new Date().toISOString());

      const user = this.socketService.getUser(client.id);

      if (user) {
        console.log('Usuario cerrando sesión:', {
          userId: user.userId,
          email: user.email,
        });

        // Obtener usuarios que tienen chats con este usuario
        const userIdsWithChats = await this.socketService.getUserIdsWithChats(
          user.userId.toString(),
        );
        console.log('Usuarios con chats relacionados:', userIdsWithChats);

        // Notificar a usuarios que tienen chats con este usuario que está offline
        for (const relatedUserId of userIdsWithChats) {
          await this.sendToUser(relatedUserId.toString(), 'user-offline', {
            user_id: user.userId,
            is_online: false,
            timestamp: new Date().toISOString(),
          });
        }

        // Remover usuario de la lista de conectados
        this.socketService.removeUser(client.id);
        console.log('Usuario removido de la lista de conectados');

        // Confirmar logout al cliente
        client.emit('logout-success', {
          message: 'Sesión cerrada exitosamente',
          timestamp: new Date().toISOString(),
        });

        // Desconectar el socket
        client.disconnect();

        console.log('✅ Logout completado');
        console.log('========================================\n');
      } else {
        console.log('⚠️ Usuario no encontrado');
        client.emit('logout-error', { message: 'Usuario no autenticado' });
        console.log('========================================\n');
      }
    } catch (error) {
      console.error('❌ Error en handleLogout:', error);
      this.logger.error('Error handling logout:', error);
      client.emit('logout-error', { message: 'Error al cerrar sesión' });
    }
  }

  // Método para verificar estado de conexión del cliente
  @SubscribeMessage('check-connection')
  async handleCheckConnection(client: Socket) {
    try {
      const user = this.socketService.getUser(client.id);
      const isConnected = client.connected;

      client.emit('connection-status', {
        connected: isConnected,
        authenticated: !!user,
        userId: user?.userId,
        email: user?.email,
        socketId: client.id,
        timestamp: new Date().toISOString(),
      });

      this.logger.log(
        `Connection check for ${user?.email || 'unknown'} - Connected: ${isConnected}`,
      );
    } catch (error) {
      this.logger.error('Error checking connection:', error);
      client.emit('connection-status', {
        connected: false,
        authenticated: false,
        error: error.message,
        timestamp: new Date().toISOString(),
      });
    }
  }

  // Método para unirse automáticamente a salas de chat (cuando el usuario abre el chat)
  @SubscribeMessage('join-chat')
  async handleJoinChat(
    client: Socket,
    data: { chatId: string; userId: string },
  ) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        client.emit('join-chat-error', {
          success: false,
          message: 'Usuario no autenticado',
          code: 'UNAUTHENTICATED',
        });
        return;
      }

      const chatId = parseInt(data.chatId);
      const userId = parseInt(data.userId);

      // Registrar que el usuario tiene este chat abierto
      this.socketService.addOpenChat(userId, chatId);

      // Unirse a la sala del chat
      client.join(`chat_${data.chatId}`);

      // También unirse a la sala personal del usuario
      client.join(`user_${data.userId}`);

      client.emit('join-chat-success', {
        success: true,
        message: 'Unido al chat exitosamente',
        chatId: data.chatId,
        userId: data.userId,
      });

      this.logger.log(`User ${user.email} joined chat ${data.chatId}`);
    } catch (error) {
      this.logger.error('Error joining chat:', error);
      client.emit('join-chat-error', {
        success: false,
        message: 'Error al unirse al chat',
        code: 'JOIN_ERROR',
      });
    }
  }

  // Método para salir de un chat (cuando el usuario cierra el chat)
  @SubscribeMessage('leave-chat')
  async handleLeaveChat(
    client: Socket,
    data: { chatId: string; userId: string },
  ) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        client.emit('leave-chat-error', {
          success: false,
          message: 'Usuario no autenticado',
          code: 'UNAUTHENTICATED',
        });
        return;
      }

      const chatId = parseInt(data.chatId);
      const userId = parseInt(data.userId);

      // Remover el chat de la lista de chats abiertos del usuario
      this.socketService.removeOpenChat(userId, chatId);

      // Salir de la sala del chat
      client.leave(`chat_${data.chatId}`);

      client.emit('leave-chat-success', {
        success: true,
        message: 'Salió del chat exitosamente',
        chatId: data.chatId,
        userId: data.userId,
      });

      this.logger.log(`User ${user.email} left chat ${data.chatId}`);
    } catch (error) {
      this.logger.error('Error leaving chat:', error);
      client.emit('leave-chat-error', {
        success: false,
        message: 'Error al salir del chat',
        code: 'LEAVE_ERROR',
      });
    }
  }

  // Eventos específicos para mensajes
  @SubscribeMessage('connectionChats')
  async handleConnectionChats(client: Socket, userId: string) {
    try {
      const user = this.socketService.getUser(client.id);

      if (!user) {
        client.emit('error', { message: 'User not authenticated' });
        return;
      }

      const chatSummaries =
        await this.socketService.getUserChatSummaries(userId);
      client.emit('connectionChats', chatSummaries);
    } catch (error) {
      this.logger.error('Error getting chat summaries:', error);
      client.emit('error', { message: 'Failed to get chat summaries' });
    }
  }

  @SubscribeMessage('messageDelivered')
  async handleMessageDelivered(client: Socket, messageId: string) {
    try {
      const user = this.socketService.getUser(client.id);
      if (!user) {
        client.emit('error', { message: 'User not authenticated' });
        return;
      }

      // Marcar mensaje como entregado
      const result = await this.socketService.markMessageAsDelivered(messageId);
      client.emit('messageDelivered', result);
    } catch (error) {
      this.logger.error('Error marking message as delivered:', error);
      client.emit('error', { message: 'Failed to mark message as delivered' });
    }
  }

  @SubscribeMessage('messageRead')
  async handleMessageRead(client: Socket, data: { user: any }) {
    try {
      console.log('========================================');
      console.log('=== EVENTO messageRead RECIBIDO ===');
      console.log('========================================');
      console.log('Socket ID:', client.id);
      console.log('Timestamp:', new Date().toISOString());
      console.log('Data recibida:', JSON.stringify(data, null, 2));

      const user = this.socketService.getUser(client.id);
      console.log(
        'Usuario autenticado:',
        user ? { userId: user.userId, email: user.email } : 'No autenticado',
      );

      if (!user) {
        console.log('❌ Usuario no autenticado');
        client.emit('error', { message: 'User not authenticated' });
        console.log('========================================\n');
        return;
      }

      // Obtener chat_id del previous_message
      const chatId = data.user?.previous_message?.chat_id;
      console.log('Chat ID extraído:', chatId);

      if (!chatId) {
        console.log('❌ Chat ID no encontrado en previous_message');
        client.emit('error', {
          message: 'Chat ID not found in previous_message',
        });
        console.log('========================================\n');
        return;
      }

      console.log(
        `📖 Marcando mensajes como leídos para usuario ${user.userId} en chat ${chatId}`,
      );

      // Marcar todos los mensajes del chat como leídos
      await this.socketService.markMessagesAsRead(chatId, user.userId);
      console.log('✅ Mensajes marcados como leídos');

      // Obtener chats actualizados para el usuario actual
      console.log('📋 Obteniendo chats actualizados del usuario...');
      const userChats = await this.socketService.getUserChatSummaries(
        user.userId.toString(),
      );
      console.log(`Chats del usuario:`, userChats.length, 'chats');

      // Obtener el otro usuario del chat para actualizar sus chats también
      // Acceder a prisma a través del servicio
      const prismaService = (this.socketService as any).prisma;
      const chat = await prismaService.chat.findUnique({
        where: { id: chatId },
        select: { issuer_id: true, receiver_id: true },
      });
      console.log('Chat encontrado:', chat);

      if (chat) {
        const otherUserId =
          chat.issuer_id === user.userId ? chat.receiver_id : chat.issuer_id;
        console.log('ID del otro usuario:', otherUserId);

        const otherUserChats = await this.socketService.getUserChatSummaries(
          otherUserId.toString(),
        );
        console.log(`Chats del otro usuario:`, otherUserChats.length, 'chats');

        // Emitir actualización al otro usuario si está conectado
        console.log('📥 Actualizando chats del otro usuario...');
        await this.sendToUser(otherUserId.toString(), 'get-chats-user', {
          success: true,
          chats: otherUserChats,
        });
      }

      // Emitir actualización al usuario actual
      console.log('📥 Emitiendo actualización de chats al usuario actual...');
      client.emit('get-chats-user', {
        success: true,
        chats: userChats,
      });

      // Emitir evento específico de chat marcado como leído para actualizar solo ese chat
      console.log('📥 Emitiendo evento chat-marked-as-read...');
      client.emit('chat-marked-as-read', {
        success: true,
        chat_id: chatId,
        unread_count: 0, // Ya no hay mensajes no leídos
        has_unread_messages: false,
        timestamp: new Date().toISOString(),
      });

      // Actualizar total de mensajes no leídos para ambos usuarios
      await this.emitUnreadCount(user.userId, client.id);
      if (chat) {
        const otherUserId =
          chat.issuer_id === user.userId ? chat.receiver_id : chat.issuer_id;
        await this.emitUnreadCount(otherUserId);
      }

      console.log('✅ Proceso de messageRead completado');
      console.log('========================================\n');
      this.logger.log(
        `Messages marked as read for user ${user.userId} in chat ${chatId}`,
      );
    } catch (error) {
      console.error('❌ Error en messageRead:', error);
      console.error('Stack trace:', error.stack);
      this.logger.error('Error marking message as read:', error);
      client.emit('error', { message: 'Failed to mark message as read' });
      console.log('========================================\n');
    }
  }

  @SubscribeMessage('newMessage')
  async handleNewMessage(client: Socket, messageData: any) {
    try {
      const user = this.socketService.getUser(client.id);
      if (!user) {
        client.emit('error', { message: 'User not authenticated' });
        return;
      }

      // Procesar nuevo mensaje
      const result = await this.socketService.sendNewMessage(messageData);

      // Solo a los dos participantes (antes se enviaba a todos los usuarios conectados)
      const payload: any = (result as any)?.data ?? result;
      const issuerId = payload?.issuer_id;
      const receiverId = payload?.receiver_id;
      client.emit('newMessage', result);
      if (receiverId != null) this.server.to(`user_${receiverId}`).emit('newMessage', result);
      if (issuerId != null) this.server.to(`user_${issuerId}`).except(client.id).emit('newMessage', result);
    } catch (error) {
      this.logger.error('Error sending new message:', error);
      client.emit('error', { message: 'Failed to send message' });
    }
  }
}
