import { Injectable } from '@nestjs/common';
import { SupabaseService } from './supabase.service';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SocketService {
  private connectedUsers = new Map<string, any>();
  private subscriptions = new Map<string, any>();
  // Trackear qué chats están abiertos por cada usuario (userId -> Set<chatId>)
  private openChatsByUser = new Map<number, Set<number>>();

  constructor(
    private supabaseService: SupabaseService,
    private prisma: PrismaService,
  ) {}

  addUser(userId: string, socketId: string, userData: any) {
    this.connectedUsers.set(socketId, {
      userId,
      socketId,
      ...userData,
      connectedAt: new Date(),
      lastPing: new Date(), // Rastrear último ping
    });
  }

  updateLastPing(socketId: string) {
    const user = this.connectedUsers.get(socketId);
    if (user) {
      user.lastPing = new Date();
      this.connectedUsers.set(socketId, user);
    }
  }

  removeUser(socketId: string) {
    const user = this.connectedUsers.get(socketId);
    if (user) {
      // Unsubscribe from Supabase channels if any
      const subscription = this.subscriptions.get(socketId);
      if (subscription) {
        this.supabaseService.unsubscribeFromChannel(subscription);
        this.subscriptions.delete(socketId);
      }

      // Limpiar chats abiertos cuando el usuario se desconecta
      const userId = parseInt(user.userId.toString());
      this.openChatsByUser.delete(userId);

      this.connectedUsers.delete(socketId);
    }
  }

  getUser(socketId: string) {
    return this.connectedUsers.get(socketId);
  }

  getUserByUserId(userId: string) {
    for (const [socketId, user] of this.connectedUsers) {
      if (user.userId.toString() === userId.toString()) {
        return { socketId, user };
      }
    }
    return null;
  }

  getAllUsers() {
    return Array.from(this.connectedUsers.values());
  }

  async subscribeToUserChannel(socketId: string, userId: string) {
    try {
      const channel = `user_${userId}`;
      const subscription = await this.supabaseService.subscribeToChannel(
        channel,
        (payload) => {
          // Emit to specific socket
          const user = this.connectedUsers.get(socketId);
          if (user) {
            // This will be handled by the gateway
            return payload;
          }
        },
      );

      this.subscriptions.set(socketId, subscription);
      return subscription;
    } catch (error) {
      console.error('Error subscribing to user channel:', error);
      throw error;
    }
  }

  async broadcastToRoom(room: string, event: string, data: any) {
    // This method can be used to broadcast to specific rooms
    // Implementation depends on your specific needs
    return { room, event, data };
  }

  async sendToUser(userId: string, event: string, data: any) {
    const userConnection = this.getUserByUserId(userId);
    if (userConnection) {
      return {
        socketId: userConnection.socketId,
        event,
        data,
      };
    }
    return null;
  }

  // Funciones específicas para mensajes
  async getUserChatSummaries(userId: string) {
    try {
      console.log('========================================');
      console.log('=== getUserChatSummaries - INICIO ===');
      console.log('========================================');
      console.log('userId:', userId);

      // Obtener todos los chats donde el usuario es issuer o receiver
      console.log('🔍 Buscando chats en BD...');
      const chats = await this.prisma.chat.findMany({
        where: {
          OR: [
            { issuer_id: parseInt(userId) },
            { receiver_id: parseInt(userId) },
          ],
        },
        include: {
          issuer: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
              type_user: true,
            },
          },
          receiver: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
              type_user: true,
            },
          },
          messages: {
            orderBy: { created_at: 'desc' },
            take: 1, // Solo el último mensaje
            select: {
              id: true,
              message: true,
              type_message: true,
              message_status: true,
              created_at: true,
              updated_at: true,
              issuer_id: true,
              receiver_id: true,
              chat_id: true,
            },
          },
        },
        orderBy: { updated_at: 'desc' },
      });

      console.log(`✅ Chats encontrados:`, chats.length);

      // Formatear los datos para el frontend
      console.log('🔄 Formateando chats...');
      const formattedChats = await Promise.all(
        chats.map(async (chat) => {
          const lastMessage = chat.messages[0] || null;
          const otherUser =
            chat.issuer_id === parseInt(userId) ? chat.receiver : chat.issuer;

          // Calcular unread_count para este usuario en este chat
          // IMPORTANTE: Solo cuenta mensajes RECIBIDOS por el usuario (receiver_id = userId)
          // NO cuenta mensajes enviados por el usuario (issuer_id = userId)
          const unreadCount = await this.calculateUnreadCount(
            chat.id,
            parseInt(userId),
          );
          console.log(
            `  Chat ${chat.id}: unread_count = ${unreadCount} (solo mensajes RECIBIDOS por usuario ${userId}, NO cuenta mensajes ENVIADOS)`,
          );

          // Si hay último mensaje, construir previousMessage con TODOS los campos necesarios
          let previousMessage: any = null;
          if (lastMessage) {
            // IMPORTANTE: Si el mensaje fue enviado por el usuario actual, nunca debe tener estado "read"
            // Solo los mensajes recibidos pueden estar en estado "read"
            let messageStatus = lastMessage.message_status;
            const isMessageFromUser =
              lastMessage.issuer_id === parseInt(userId);

            if (isMessageFromUser && messageStatus === 'read') {
              // Si el mensaje es del usuario pero está marcado como "read", cambiarlo a "delivered"
              // Esto previene que se muestre como leído un mensaje propio
              messageStatus = 'delivered';
              console.log(
                `  ⚠️ Mensaje propio (id: ${lastMessage.id}) tenía estado 'read', cambiado a 'delivered'`,
              );
            }

            // Crear objeto base
            previousMessage = {
              id: lastMessage.id,
              message: lastMessage.message,
              type_message: lastMessage.type_message,
              message_status: messageStatus, // Usar el estado corregido
              created_at: lastMessage.created_at,
              updated_at: lastMessage.updated_at || lastMessage.created_at,
              issuer_id: lastMessage.issuer_id,
              receiver_id: lastMessage.receiver_id,
              chat_id: lastMessage.chat_id || chat.id,
            };

            // El unread_count en previous_message solo tiene sentido si el mensaje fue RECIBIDO por el usuario
            // Si el mensaje fue ENVIADO por el usuario (issuer_id = userId), entonces unread_count = 0
            const isMessageReceivedByUser =
              lastMessage.receiver_id === parseInt(userId);
            const previousMessageUnreadCount = isMessageReceivedByUser
              ? unreadCount
              : 0;

            console.log(
              `  📨 previous_message - issuer_id: ${lastMessage.issuer_id}, receiver_id: ${lastMessage.receiver_id}, userId: ${userId}`,
            );
            console.log(
              `  📊 previous_message unread_count: ${previousMessageUnreadCount} (mensaje ${isMessageReceivedByUser ? 'recibido' : 'enviado'} por usuario)`,
            );

            // AGREGAR unread_count como propiedad separada para asegurar que se incluya
            Object.defineProperty(previousMessage, 'unread_count', {
              value: previousMessageUnreadCount,
              writable: true,
              enumerable: true,
              configurable: true,
            });

            // También asignar directamente por si acaso
            previousMessage.unread_count = previousMessageUnreadCount;

            // Verificar inmediatamente que tiene unread_count
            if (!('unread_count' in previousMessage)) {
              console.error(
                `❌ ERROR CRÍTICO: previousMessage NO tiene unread_count después de crearlo!`,
              );
              previousMessage.unread_count = previousMessageUnreadCount; // Forzar agregar
            }

            // Verificar que el valor no sea undefined
            if (
              previousMessage.unread_count === undefined ||
              previousMessage.unread_count === null
            ) {
              previousMessage.unread_count = previousMessageUnreadCount;
            }
          }

          console.log(
            `  previous_message formateado:`,
            previousMessage
              ? {
                  id: previousMessage.id,
                  message_status: previousMessage.message_status,
                  unread_count: previousMessage.unread_count,
                  has_unread_count_prop: 'unread_count' in previousMessage,
                  unread_count_type: typeof previousMessage.unread_count,
                }
              : null,
          );

          const formattedChat = {
            id: chat.id,
            user_id: otherUser.id,
            issuer_id: chat.issuer_id,
            receiver_id: chat.receiver_id,
            issuer: chat.issuer,
            receiver: chat.receiver,
            previous_message: previousMessage,
            chat_type: chat.chat_type,
            created_at: chat.created_at,
            updated_at: chat.updated_at,
            // Información adicional para el frontend
            other_user: otherUser,
            is_issuer: chat.issuer_id === parseInt(userId),
            unread_count: unreadCount,
            has_unread_messages: unreadCount > 0, // Campo booleano para facilitar el manejo en frontend
          };

          console.log(`  Chat ${chat.id} formateado:`, {
            id: formattedChat.id,
            user_id: formattedChat.user_id,
            unread_count: formattedChat.unread_count,
            previous_message: previousMessage
              ? {
                  id: previousMessage.id,
                  message_status: previousMessage.message_status,
                  unread_count: previousMessage.unread_count,
                  has_unread_count: 'unread_count' in previousMessage,
                }
              : null,
          });

          // Verificar que previous_message tiene unread_count
          if (
            formattedChat.previous_message &&
            !('unread_count' in formattedChat.previous_message)
          ) {
            console.error(
              `❌ ERROR: previous_message del chat ${chat.id} NO tiene unread_count!`,
            );
            console.error(
              'previous_message:',
              JSON.stringify(formattedChat.previous_message, null, 2),
            );
          }

          return formattedChat;
        }),
      );

      console.log(`✅ Chats formateados:`, formattedChats.length);

      // Verificar y asegurar que cada chat tenga unread_count en previous_message
      formattedChats.forEach((chat, index) => {
        if (chat.previous_message) {
          const hasUnreadCount = 'unread_count' in chat.previous_message;
          console.log(`Chat ${index + 1} (ID: ${chat.id}) - previous_message:`);
          console.log(`  - Tiene unread_count:`, hasUnreadCount);

          if (!hasUnreadCount) {
            console.error(
              `❌ ERROR: Chat ${chat.id} - previous_message NO tiene unread_count!`,
            );
            console.error(
              'previous_message antes de corregir:',
              JSON.stringify(chat.previous_message, null, 2),
            );

            // Corregir: agregar unread_count si falta
            const unreadCount = chat.unread_count || 0;
            chat.previous_message = {
              ...chat.previous_message,
              unread_count: unreadCount,
            };
            console.log(
              `  ✅ CORREGIDO: unread_count agregado = ${unreadCount}`,
            );
          } else {
            console.log(
              `  ✅ unread_count value:`,
              chat.previous_message.unread_count,
            );
          }

          // Verificar después de la corrección
          const hasUnreadCountAfter = 'unread_count' in chat.previous_message;
          console.log(
            `  - Después de verificación:`,
            hasUnreadCountAfter ? '✅ OK' : '❌ ERROR',
          );
        }
      });

      // Verificar serialización JSON
      const jsonString = JSON.stringify(formattedChats[0] || {});
      const parsedBack = JSON.parse(jsonString);
      if (parsedBack.previous_message) {
        const hasInJson = 'unread_count' in parsedBack.previous_message;
        console.log('📋 Verificación JSON serializado:');
        console.log(
          `  - previous_message tiene unread_count en JSON:`,
          hasInJson,
        );
        if (hasInJson) {
          console.log(
            `  - unread_count en JSON:`,
            parsedBack.previous_message.unread_count,
          );
        }
      }

      // FORZAR que previous_message tenga unread_count antes de retornar (SIEMPRE)
      formattedChats.forEach((chat) => {
        if (chat.previous_message) {
          // SIEMPRE asegurar que tiene unread_count, incluso si es 0
          if (
            !('unread_count' in chat.previous_message) ||
            chat.previous_message.unread_count === undefined
          ) {
            console.log(
              `⚠️ FORZANDO unread_count en chat ${chat.id} (campo faltante o undefined)`,
            );
            chat.previous_message.unread_count = chat.unread_count || 0;
          } else {
            // Asegurar que el valor no sea undefined
            if (chat.previous_message.unread_count === undefined) {
              chat.previous_message.unread_count = chat.unread_count || 0;
            }
          }
        }
      });

      // Log final con verificación
      if (formattedChats.length > 0 && formattedChats[0].previous_message) {
        const finalCheck = formattedChats[0].previous_message;
        console.log('🔍 VERIFICACIÓN FINAL antes de retornar:');
        console.log(`  - previous_message.id:`, finalCheck.id);
        console.log(
          `  - previous_message tiene unread_count:`,
          'unread_count' in finalCheck,
        );
        console.log(
          `  - previous_message.unread_count:`,
          finalCheck.unread_count,
        );
        console.log(
          `  - Tipo de unread_count:`,
          typeof finalCheck.unread_count,
        );
      }

      console.log(
        '📤 Retornando chats - Primer chat completo:',
        JSON.stringify(formattedChats[0] || {}, null, 2),
      );
      console.log('========================================\n');

      return formattedChats;
    } catch (error) {
      console.error('❌ Error en getUserChatSummaries:', error);
      console.error('Stack trace:', error.stack);
      return [];
    }
  }

  // Obtener IDs de usuarios que tienen chats con un usuario específico
  async getUserIdsWithChats(userId: string): Promise<number[]> {
    try {
      const chats = await this.prisma.chat.findMany({
        where: {
          OR: [
            { issuer_id: parseInt(userId) },
            { receiver_id: parseInt(userId) },
          ],
        },
        select: {
          issuer_id: true,
          receiver_id: true,
        },
      });

      // Extraer IDs únicos de usuarios que tienen chats con este usuario
      const userIds = new Set<number>();
      chats.forEach((chat) => {
        if (chat.issuer_id !== parseInt(userId)) {
          userIds.add(chat.issuer_id);
        }
        if (chat.receiver_id !== parseInt(userId)) {
          userIds.add(chat.receiver_id);
        }
      });

      return Array.from(userIds);
    } catch (error) {
      console.error('Error getting user IDs with chats:', error);
      return [];
    }
  }

  async markMessageAsDelivered(messageId: string) {
    // Marcar mensaje como entregado
    return { messageId, status: 'delivered' };
  }

  // Actualizar estado de un mensaje específico
  async updateMessageStatus(
    messageId: number,
    status: 'sent' | 'delivered' | 'read',
  ): Promise<void> {
    try {
      const now = new Date();
      const updateData: any = {
        message_status: status,
        updated_at: now,
      };

      // Actualizar timestamps según el estado
      if (status === 'delivered') {
        updateData.delivered_at = now;
      } else if (status === 'read') {
        updateData.read_at = now;
        updateData.is_read = true;
        // Si no tiene delivered_at, también actualizarlo
        const existingMessage = await this.prisma.message.findUnique({
          where: { id: messageId },
        });
        const existingMsg = existingMessage as any;
        if (!existingMsg?.delivered_at) {
          updateData.delivered_at = now;
        }
      }

      await this.prisma.message.update({
        where: { id: messageId },
        data: updateData,
      });
    } catch (error) {
      console.error('Error updating message status:', error);
      throw error;
    }
  }

  // Calcular unread_count para un usuario en un chat
  // IMPORTANTE: Solo cuenta mensajes RECIBIDOS por el usuario (receiver_id = userId)
  // NO cuenta mensajes enviados por el usuario (issuer_id = userId)
  // Usa message_status como criterio principal (si es 'read', está leído)
  async calculateUnreadCount(chatId: number, userId: number): Promise<number> {
    try {
      const unreadCount = await this.prisma.message.count({
        where: {
          chat_id: chatId,
          receiver_id: userId, // SOLO mensajes recibidos por el usuario
          message_status: { not: 'read' }, // Solo contar mensajes que NO están en estado 'read'
        },
      });
      console.log(
        `  📊 calculateUnreadCount - chatId: ${chatId}, userId: ${userId}, unreadCount: ${unreadCount}`,
      );
      console.log(
        `  ✅ Solo cuenta mensajes RECIBIDOS (receiver_id=${userId}), NO cuenta mensajes ENVIADOS`,
      );
      return unreadCount;
    } catch (error) {
      console.error('Error calculating unread count:', error);
      return 0;
    }
  }

  // Calcular el total de mensajes no leídos de TODOS los chats de un usuario
  async calculateTotalUnreadCount(userId: number): Promise<number> {
    try {
      // Obtener todos los chats donde el usuario participa
      const chats = await this.prisma.chat.findMany({
        where: {
          OR: [{ issuer_id: userId }, { receiver_id: userId }],
        },
        select: {
          id: true,
        },
      });

      // Si no hay chats, retornar 0
      if (chats.length === 0) {
        return 0;
      }

      // Extraer los IDs de los chats
      const chatIds = chats.map((chat) => chat.id);

      // Contar todos los mensajes no leídos de todos los chats en una sola consulta
      // IMPORTANTE: Solo cuenta mensajes RECIBIDOS por el usuario (receiver_id = userId)
      // NO cuenta mensajes enviados por el usuario (issuer_id = userId)
      // Usar message_status como criterio principal (si es 'read', está leído)
      const totalUnread = await this.prisma.message.count({
        where: {
          chat_id: {
            in: chatIds,
          },
          receiver_id: userId, // SOLO mensajes recibidos por el usuario
          message_status: { not: 'read' }, // Solo contar mensajes que NO están en estado 'read'
        },
      });
      console.log(
        `  📊 calculateTotalUnreadCount - userId: ${userId}, totalUnread: ${totalUnread} (solo mensajes RECIBIDOS)`,
      );

      return totalUnread;
    } catch (error: any) {
      // Si es un error de conexión a la base de datos, solo loggear una vez y retornar 0
      if (error?.code === 'P1001') {
        // Error de conexión a la base de datos - no loggear cada vez para evitar spam
        // Solo loggear ocasionalmente (cada 10 errores aproximadamente)
        if (Math.random() < 0.1) {
          console.warn(
            '⚠️ Error de conexión a la base de datos (Supabase). Verifica tu conexión a internet y la configuración de DATABASE_URL.',
          );
        }
        return 0;
      }
      // Para otros errores, loggear normalmente
      console.error('Error calculating total unread count:', error);
      return 0;
    }
  }

  // Marcar todos los mensajes de un chat como leídos para un usuario
  async markMessagesAsRead(chatId: number, userId: number): Promise<void> {
    try {
      console.log('========================================');
      console.log('=== markMessagesAsRead - INICIO ===');
      console.log('========================================');
      console.log('chatId:', chatId);
      console.log('userId:', userId, 'tipo:', typeof userId);

      // IMPORTANTE: PRIMERO corregir cualquier mensaje propio que esté incorrectamente marcado como "read"
      const fixOwnMessages = await this.prisma.message.updateMany({
        where: {
          chat_id: chatId,
          issuer_id: userId, // Mensajes enviados por el usuario
          message_status: 'read', // Que estén incorrectamente marcados como "read"
        },
        data: {
          message_status: 'delivered', // Cambiar a "delivered"
          is_read: false, // No deben estar marcados como leídos
          read_at: null, // Limpiar read_at
        },
      });

      if (fixOwnMessages.count > 0) {
        console.log(
          `⚠️ CORRECCIÓN markMessagesAsRead: ${fixOwnMessages.count} mensajes propios estaban incorrectamente marcados como "read", fueron corregidos a "delivered"`,
        );
      }

      // Listar todos los mensajes propios para verificación
      const ownMessagesBefore = await this.prisma.message.findMany({
        where: {
          chat_id: chatId,
          issuer_id: userId,
        },
        select: {
          id: true,
          issuer_id: true,
          receiver_id: true,
          message_status: true,
        },
      });

      console.log(
        `📋 markMessagesAsRead - Mensajes propios encontrados: ${ownMessagesBefore.length}`,
        ownMessagesBefore.map((m) => ({
          id: m.id,
          issuer_id: m.issuer_id,
          message_status: m.message_status,
        })),
      );

      console.log('🔍 Buscando mensajes no leídos RECIBIDOS por el usuario...');
      // IMPORTANTE: Solo buscar mensajes RECIBIDOS por el usuario (receiver_id = userId)
      // EXCLUIR mensajes ENVIADOS por el usuario (issuer_id = userId)
      // Usar una query más explícita para asegurar que funciona correctamente
      const allUnreadMessages = await this.prisma.message.findMany({
        where: {
          chat_id: chatId,
          receiver_id: userId, // Solo mensajes recibidos por el usuario
          is_read: false,
          message_status: { not: 'read' }, // Solo mensajes que no están ya en estado 'read'
        },
        select: {
          id: true,
          is_read: true,
          issuer_id: true,
          receiver_id: true,
          message_status: true,
        },
      });

      // FILTRAR en JavaScript para excluir mensajes propios (doble verificación)
      const unreadMessages = allUnreadMessages.filter(
        (m) => m.issuer_id !== userId,
      );

      console.log(
        `📬 Total mensajes recibidos no leídos: ${allUnreadMessages.length}`,
      );
      console.log(
        `📬 Mensajes propios encontrados en la query: ${allUnreadMessages.filter((m) => m.issuer_id === userId).length}`,
      );
      console.log(
        `📬 Mensajes que se marcarán como read (después de filtrar propios): ${unreadMessages.length}`,
      );
      console.log(
        'IDs de mensajes a marcar:',
        unreadMessages.map((m) => m.id),
      );
      console.log(
        'Detalles:',
        unreadMessages.map((m) => ({
          id: m.id,
          issuer_id: m.issuer_id,
          receiver_id: m.receiver_id,
          esPropio: m.issuer_id === userId,
          message_status: m.message_status,
        })),
      );

      // Verificar que NINGÚN mensaje propio esté en la lista (doble verificación)
      const ownMessagesInList = unreadMessages.filter(
        (m) => m.issuer_id === userId,
      );
      if (ownMessagesInList.length > 0) {
        console.error(
          `❌ ERROR CRÍTICO markMessagesAsRead: Se encontraron ${ownMessagesInList.length} mensajes propios en la lista de mensajes a marcar como read!`,
          ownMessagesInList,
        );
        throw new Error(
          `Intento de marcar ${ownMessagesInList.length} mensajes propios como read - esto no debería suceder`,
        );
      }

      if (unreadMessages.length > 0) {
        console.log('🔄 Marcando mensajes como leídos...');
        const now = new Date();

        // Actualizar solo los IDs específicos de los mensajes que DEBEN ser marcados como read
        // Esto es más seguro que usar updateMany con condiciones
        const messageIds = unreadMessages.map((m) => m.id);

        const result = await this.prisma.message.updateMany({
          where: {
            id: { in: messageIds }, // Solo actualizar estos IDs específicos
            issuer_id: { not: userId }, // Doble verificación: excluir mensajes propios
            receiver_id: userId, // Solo mensajes recibidos
          },
          data: {
            is_read: true,
            read_at: now,
            message_status: 'read',
            updated_at: now,
          },
        });

        console.log(
          `✅ Mensajes actualizados: ${result.count} mensajes RECIBIDOS por usuario ${userId}`,
        );
        console.log(`📋 IDs actualizados:`, messageIds);

        // Verificar DESPUÉS de la actualización que ningún mensaje propio esté marcado como "read"
        const ownMessagesAfter = await this.prisma.message.findMany({
          where: {
            chat_id: chatId,
            issuer_id: userId,
          },
          select: { id: true, issuer_id: true, message_status: true },
        });

        const ownMessagesReadAfter = ownMessagesAfter.filter(
          (m) => m.message_status === 'read',
        );
        if (ownMessagesReadAfter.length > 0) {
          console.error(
            `❌ ERROR markMessagesAsRead: Después de la actualización, ${ownMessagesReadAfter.length} mensajes propios están marcados como 'read'!`,
            ownMessagesReadAfter,
          );
          // Corregir inmediatamente
          await this.prisma.message.updateMany({
            where: {
              chat_id: chatId,
              issuer_id: userId,
              message_status: 'read',
            },
            data: {
              message_status: 'delivered',
              is_read: false,
              read_at: null,
            },
          });
          console.log(
            `✅ CORRECCIÓN AUTOMÁTICA markMessagesAsRead: Mensajes propios corregidos`,
          );
        } else {
          console.log(
            `✅ markMessagesAsRead - Verificación: Ningún mensaje propio está marcado como 'read' después de la actualización`,
          );
        }
      } else {
        console.log('ℹ️ No hay mensajes para actualizar');
      }

      console.log('========================================\n');
    } catch (error) {
      console.error('❌ Error en markMessagesAsRead:', error);
      console.error('Stack trace:', error.stack);
      throw error;
    }
  }

  async markMessageAsRead(chatId: number, userId: number) {
    try {
      // Marcar todos los mensajes no leídos como leídos
      await this.markMessagesAsRead(chatId, userId);

      return {
        status: 'success',
        message: 'Mensajes marcados como leídos',
        chatId,
        userId,
      };
    } catch (error) {
      console.error('Error marking message as read:', error);
      return {
        status: 'error',
        message: 'Error al marcar mensajes como leídos',
        chatId,
        userId,
      };
    }
  }

  async getMessagesParticipant(chatId: string, userId: string) {
    // Obtener mensajes de un chat específico
    return { chatId, userId, messages: [] };
  }

  async sendNewMessage(messageData: any) {
    try {
      console.log('========================================');
      console.log('=== sendNewMessage - INICIO ===');
      console.log('========================================');
      console.log(
        'messageData recibido:',
        JSON.stringify(messageData, null, 2),
      );

      // Validar que los campos requeridos estén presentes
      if (
        !messageData.issuer_id ||
        !messageData.receiver_id ||
        !messageData.chat_id ||
        !messageData.message
      ) {
        console.log('❌ Faltan campos requeridos');
        return {
          status: 'error',
          message:
            'Faltan campos requeridos: issuer_id, receiver_id, chat_id, message',
          data: null,
        };
      }

      console.log('📝 Creando mensaje en BD...');
      console.log('  - issuer_id:', messageData.issuer_id);
      console.log('  - receiver_id:', messageData.receiver_id);
      console.log('  - chat_id:', messageData.chat_id);
      console.log('  - message:', messageData.message);
      console.log('  - type_message:', messageData.type_message || 'normal');

      // Crear el mensaje en la base de datos
      const message = await this.prisma.message.create({
        data: {
          issuer_id: messageData.issuer_id,
          receiver_id: messageData.receiver_id,
          chat_id: messageData.chat_id,
          message: messageData.message,
          type_message: messageData.type_message || 'normal',
          message_status: 'sent', // Estado inicial: sent
          last_message_sender: messageData.issuer_id.toString(),
          unread_count: 0,
          is_online: true,
        },
        include: {
          issuer: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
              type_user: true,
            },
          },
          receiver: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              profilePhoto: true,
              type_user: true,
            },
          },
          proposal: true,
        },
      });

      console.log('✅ Mensaje creado en BD:', JSON.stringify(message, null, 2));
      console.log('  - ID:', message.id);
      console.log('  - message_status:', message.message_status);
      console.log('  - created_at:', message.created_at);

      // Actualizar el chat con la fecha de actualización
      console.log('🔄 Actualizando fecha del chat...');
      await this.prisma.chat.update({
        where: { id: messageData.chat_id },
        data: { updated_at: new Date() },
      });
      console.log('✅ Chat actualizado');

      const result = {
        status: 'success',
        message: 'Mensaje enviado exitosamente',
        data: message,
      };

      console.log('📤 Retornando resultado:', JSON.stringify(result, null, 2));
      console.log('========================================\n');

      return result;
    } catch (error) {
      console.error('❌ Error en sendNewMessage:', error);
      console.error('Stack trace:', error.stack);
      return {
        status: 'error',
        message: 'Error al enviar el mensaje',
        data: null,
      };
    }
  }

  // Actualizar mensajes pendientes a "delivered" cuando el receptor se conecta
  // Busca todos los mensajes con estado "sent" que fueron enviados a este usuario
  async updatePendingMessagesToDelivered(receiverId: number): Promise<number> {
    try {
      console.log('========================================');
      console.log('=== updatePendingMessagesToDelivered - INICIO ===');
      console.log('========================================');
      console.log('receiverId:', receiverId);

      // Buscar todos los mensajes con estado "sent" que fueron enviados a este usuario
      const pendingMessages = await this.prisma.message.findMany({
        where: {
          receiver_id: receiverId, // Mensajes recibidos por este usuario
          message_status: 'sent', // Que estén en estado "sent"
          issuer_id: { not: receiverId }, // Excluir mensajes propios (por seguridad)
        },
        select: { id: true, issuer_id: true, receiver_id: true, chat_id: true },
      });

      console.log(
        `📬 Mensajes pendientes encontrados: ${pendingMessages.length}`,
      );
      console.log(
        'IDs de mensajes:',
        pendingMessages.map((m) => m.id),
      );

      if (pendingMessages.length > 0) {
        const now = new Date();
        const messageIds = pendingMessages.map((m) => m.id);

        // Actualizar todos los mensajes pendientes a "delivered"
        const result = await this.prisma.message.updateMany({
          where: {
            id: { in: messageIds },
            receiver_id: receiverId,
            message_status: 'sent',
            issuer_id: { not: receiverId }, // Doble verificación
          },
          data: {
            message_status: 'delivered',
            delivered_at: now,
            updated_at: now,
          },
        });

        console.log(`✅ Mensajes actualizados a "delivered": ${result.count}`);

        // Obtener los IDs únicos de los emisores para notificarlos
        const uniqueIssuerIds = [
          ...new Set(pendingMessages.map((m) => m.issuer_id)),
        ];
        console.log(
          `📤 Emisores a notificar: ${uniqueIssuerIds.length}`,
          uniqueIssuerIds,
        );

        console.log('========================================\n');

        return result.count;
      } else {
        console.log('ℹ️ No hay mensajes pendientes para actualizar');
        console.log('========================================\n');
        return 0;
      }
    } catch (error) {
      console.error('❌ Error en updatePendingMessagesToDelivered:', error);
      console.error('Stack trace:', error.stack);
      return 0;
    }
  }

  // Métodos para trackear chats abiertos
  addOpenChat(userId: number, chatId: number) {
    if (!this.openChatsByUser.has(userId)) {
      this.openChatsByUser.set(userId, new Set<number>());
    }
    this.openChatsByUser.get(userId)!.add(chatId);
    console.log(
      `✅ Usuario ${userId} abrió chat ${chatId}. Chats abiertos:`,
      Array.from(this.openChatsByUser.get(userId)!),
    );
  }

  removeOpenChat(userId: number, chatId: number) {
    const openChats = this.openChatsByUser.get(userId);
    if (openChats) {
      openChats.delete(chatId);
      if (openChats.size === 0) {
        this.openChatsByUser.delete(userId);
      }
      console.log(
        `❌ Usuario ${userId} cerró chat ${chatId}. Chats abiertos:`,
        Array.from(openChats),
      );
    }
  }

  isChatOpenForUser(userId: number, chatId: number): boolean {
    const openChats = this.openChatsByUser.get(userId);
    return openChats ? openChats.has(chatId) : false;
  }

  areBothUsersInChat(
    chatId: number,
    issuerId: number,
    receiverId: number,
  ): boolean {
    const issuerHasOpen = this.isChatOpenForUser(issuerId, chatId);
    const receiverHasOpen = this.isChatOpenForUser(receiverId, chatId);
    const bothOpen = issuerHasOpen && receiverHasOpen;

    console.log(
      `🔍 Verificando si ambos usuarios tienen el chat ${chatId} abierto:`,
    );
    console.log(`  - Emisor ${issuerId}: ${issuerHasOpen ? '✅' : '❌'}`);
    console.log(`  - Receptor ${receiverId}: ${receiverHasOpen ? '✅' : '❌'}`);
    console.log(`  - Ambos abiertos: ${bothOpen ? '✅ SÍ' : '❌ NO'}`);

    return bothOpen;
  }
}
