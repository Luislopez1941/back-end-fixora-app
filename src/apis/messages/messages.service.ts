import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';
import { UpdateMessageStatusDto } from './dto/update-message-status.dto';
import { SocketGateway } from '../socket/socket.gateway';

@Injectable()
export class MessagesService {
  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => SocketGateway))
    private socketGateway: SocketGateway,
  ) {}

  async create(createMessageDto: CreateMessageDto) {
    try {
      // Verificar que el chat existe
      const chat = await this.prisma.chat.findUnique({
        where: { id: createMessageDto.chat_id },
      });

      if (!chat) {
        return {
          status: 'warning',
          message: 'El chat no existe',
        };
      }

      // Verificar que los usuarios existen
      const [issuer, receiver] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: createMessageDto.issuer_id },
        }),
        this.prisma.user.findUnique({
          where: { id: createMessageDto.receiver_id },
        }),
      ]);

      if (!issuer || !receiver) {
        return {
          status: 'warning',
          message: 'Uno o ambos usuarios no existen',
        };
      }

      const message = await this.prisma.message.create({
        data: {
          ...createMessageDto,
          message_status: createMessageDto.message_status || 'sent', // Valor por defecto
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
          chat: {
            select: {
              id: true,
              chat_type: true,
              created_at: true,
            },
          },
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
      });

      return {
        status: 'success',
        message: 'Mensaje creado exitosamente',
        data: message,
      };
    } catch (error) {
      console.error('Error en create message:', error);
      return {
        status: 'error',
        message: 'Error al crear el mensaje',
      };
    }
  }

  async findAll() {
    try {
      const messages = await this.prisma.message.findMany({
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
          chat: {
            select: {
              id: true,
              chat_type: true,
              created_at: true,
            },
          },
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: 'desc' },
      });

      return {
        status: 'success',
        message: 'Mensajes obtenidos exitosamente',
        data: messages,
      };
    } catch (error) {
      console.error('Error en findAll messages:', error);
      return {
        status: 'error',
        message: 'Error al obtener los mensajes',
      };
    }
  }

  async findByChat(chatId: number, userId?: number) {
    try {
      // Si se proporciona userId, marcar todos los mensajes del chat como leídos para ese usuario
      // Actualizar is_read, read_at y message_status a "read"
      if (userId) {
        const now = new Date();
        await this.prisma.message.updateMany({
          where: {
            chat_id: chatId,
            receiver_id: userId,
            is_read: false,
          },
          data: {
            is_read: true,
            read_at: now,
            message_status: 'read',
            updated_at: now,
          },
        });
      }

      const messages = await this.prisma.message.findMany({
        where: { chat_id: chatId },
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
          chat: {
            select: {
              id: true,
              chat_type: true,
              created_at: true,
            },
          },
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: 'asc' },
      });

      return {
        status: 'success',
        message: 'Mensajes del chat obtenidos exitosamente',
        data: messages,
      };
    } catch (error) {
      console.error('Error en findByChat messages:', error);
      return {
        status: 'error',
        message: 'Error al obtener los mensajes del chat',
      };
    }
  }

  async getChat(issuerId: number, receiverId: number, userId?: number) {
    try {
      const viewingUserId = Number(userId || issuerId);
      const issuerIdNum = Number(issuerId);
      const receiverIdNum = Number(receiverId);

      const userSelect = {
        select: {
          id: true,
          first_name: true,
          first_surname: true,
          email: true,
          profilePhoto: true,
          type_user: true,
        },
      };

      // Buscar chat existente entre los dos usuarios
      let chat = await this.prisma.chat.findFirst({
        where: {
          OR: [
            { issuer_id: issuerIdNum, receiver_id: receiverIdNum },
            { issuer_id: receiverIdNum, receiver_id: issuerIdNum },
          ],
        },
        include: { issuer: userSelect, receiver: userSelect },
      });

      // Crear el chat si no existe
      if (!chat) {
        const [issuerExists, receiverExists] = await Promise.all([
          this.prisma.user.findUnique({ where: { id: issuerIdNum }, select: { id: true } }),
          this.prisma.user.findUnique({ where: { id: receiverIdNum }, select: { id: true } }),
        ]);
        if (!issuerExists || !receiverExists) {
          return { status: 'error', message: 'Uno o ambos usuarios no existen' };
        }
        chat = await this.prisma.chat.create({
          data: {
            issuer_id: issuerIdNum,
            receiver_id: receiverIdNum,
            chat_type: 'private',
            message_text: {},
          },
          include: { issuer: userSelect, receiver: userSelect },
        });
      }

      const chatIssuerId = Number(chat.issuer_id);
      const chatReceiverId = Number(chat.receiver_id);

      // Verificar participación
      if (viewingUserId !== chatIssuerId && viewingUserId !== chatReceiverId) {
        return { status: 'error', message: 'El usuario no es participante de este chat' };
      }

      // Cargar últimos 15 mensajes
      const messages = await this.prisma.message.findMany({
        where: { chat_id: chat.id },
        take: 15,
        orderBy: { created_at: 'desc' },
        include: {
          issuer: userSelect,
          receiver: userSelect,
          proposal: { include: { user: userSelect } },
        },
      });

      const chronologicalMessages = [...messages].reverse();
      const otherUser = chatIssuerId === viewingUserId ? chat.receiver : chat.issuer;
      const isIssuer = chatIssuerId === viewingUserId;

      // Marcar mensajes como leídos en background (no bloquea la respuesta)
      const unreadIds = messages
        .filter(
          (m) =>
            Number(m.receiver_id) === viewingUserId &&
            Number(m.issuer_id) !== viewingUserId &&
            m.message_status !== 'read',
        )
        .map((m) => m.id);

      if (unreadIds.length > 0) {
        const now = new Date();
        (async () => {
          try {
            await this.prisma.message.updateMany({
              where: {
                id: { in: unreadIds },
                issuer_id: { not: viewingUserId },
                receiver_id: viewingUserId,
              },
              data: { is_read: true, read_at: now, message_status: 'read', updated_at: now },
            });
          } catch {
            // best-effort
          }
        })();
      }

      return {
        status: 'success',
        message: 'Chat obtenido exitosamente',
        data: {
          ...chat,
          messages: chronologicalMessages,
          other_user: otherUser,
          is_issuer: isIssuer,
          unread_count: unreadIds.length,
          has_unread_messages: unreadIds.length > 0,
        },
      };
    } catch (error) {
      console.error('Error en getChat:', error);
      return {
        status: 'error',
        message: 'Error al obtener el chat',
      };
    }
  }

  async getChatByUser(chatId: number, userId: number) {
    try {
      const userIdNum = Number(userId);

      // ── FAST PATH: Cargar chat + mensajes en paralelo ─────────────────────
      const [chat, recentMessages] = await Promise.all([
        this.prisma.chat.findFirst({
          where: {
            id: chatId,
            OR: [{ issuer_id: userIdNum }, { receiver_id: userIdNum }],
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
          },
        }),
        this.prisma.message.findMany({
          where: { chat_id: chatId },
          take: 15,
          orderBy: { created_at: 'desc' },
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
            proposal: {
              include: {
                user: {
                  select: {
                    id: true,
                    first_name: true,
                    first_surname: true,
                    email: true,
                    profilePhoto: true,
                    type_user: true,
                  },
                },
              },
            },
          },
        }),
      ]);

      if (!chat) {
        return {
          status: 'error',
          message: 'Chat no encontrado o no tienes permisos para acceder a este chat',
        };
      }

      // Ordenar cronológicamente (más antiguo primero)
      const messages = [...recentMessages].reverse();

      const otherUser = chat.issuer_id === userIdNum ? chat.receiver : chat.issuer;
      const isIssuer = chat.issuer_id === userIdNum;

      // ── BACKGROUND: Marcar como leídos sin bloquear el response ──────────
      // Esto ocurre de forma asíncrona DESPUÉS de retornar la respuesta
      const messagesToMark = recentMessages.filter(
        (m) => Number(m.receiver_id) === userIdNum &&
               Number(m.issuer_id) !== userIdNum &&
               m.message_status !== 'read',
      );

      if (messagesToMark.length > 0) {
        const messageIds = messagesToMark.map((m) => m.id);
        const now = new Date();

        // Fire-and-forget: no bloqueamos el response
        (async () => {
          try {
            await this.prisma.message.updateMany({
              where: {
                id: { in: messageIds },
                issuer_id: { not: userIdNum },
                receiver_id: userIdNum,
              },
              data: {
                is_read: true,
                read_at: now,
                message_status: 'read',
                updated_at: now,
              },
            });

            // Notificar a los emisores vía socket (un evento por emisor único)
            const uniqueIssuerIds = [...new Set(messagesToMark.map((m) => m.issuer_id))];
            for (const issuerId of uniqueIssuerIds) {
              const msgsFromIssuer = messagesToMark.filter((m) => m.issuer_id === issuerId);
              for (const msg of msgsFromIssuer) {
                this.socketGateway.sendToUser(issuerId.toString(), 'message-status-updated', {
                  messageId: msg.id,
                  chatId: chatId,
                  message_status: 'read',
                }).catch(() => {});
              }
            }
          } catch {
            // No afecta al response si falla el marking
          }
        })();
      }

      return {
        status: 'success',
        message: 'Chat obtenido exitosamente',
        data: {
          chat: {
            id: chat.id,
            chat_type: chat.chat_type,
            created_at: chat.created_at,
            updated_at: chat.updated_at,
            issuer_id: chat.issuer_id,
            receiver_id: chat.receiver_id,
            issuer: chat.issuer,
            receiver: chat.receiver,
            messages,
            other_user: otherUser,
            is_issuer: isIssuer,
            unread_count: messagesToMark.length,
            has_unread_messages: messagesToMark.length > 0,
          },
        },
      };
    } catch (error) {
      console.error('Error en getChatByUser:', error);
      return {
        status: 'error',
        message: 'Error al obtener el chat',
      };
    }
  }

  // Método para cargar más mensajes anteriores (paginación)
  async getMoreMessages(
    chatId: number,
    userId: number,
    beforeMessageId?: number,
  ) {
    try {
      console.log('========================================');
      console.log('=== getMoreMessages - INICIO ===');
      console.log('========================================');
      console.log(`📖 Chat ID: ${chatId}`);
      console.log(`📖 Usuario: ${userId}`);
      console.log(`📖 Antes del mensaje ID: ${beforeMessageId || 'N/A'}`);

      const whereClause: any = {
        chat_id: chatId,
      };

      // Si hay un beforeMessageId, obtener mensajes anteriores a ese mensaje
      if (beforeMessageId) {
        // Obtener la fecha del mensaje anterior para filtrar
        const beforeMessage = await this.prisma.message.findUnique({
          where: { id: beforeMessageId },
          select: { created_at: true },
        });

        if (beforeMessage) {
          whereClause.created_at = {
            lt: beforeMessage.created_at,
          };
        }
      }

      const messages = await this.prisma.message.findMany({
        where: whereClause,
        take: 15, // Cargar 15 mensajes anteriores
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
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: 'desc' }, // Ordenar por más recientes primero
      });

      // Invertir para mostrar en orden cronológico (más antiguos primero)
      const reversedMessages = [...messages].reverse();

      // Verificar si hay más mensajes anteriores
      const hasMore = messages.length === 15; // Si trajo 15, probablemente hay más

      console.log(
        `✅ getMoreMessages - Mensajes obtenidos: ${reversedMessages.length}`,
      );
      console.log(`✅ getMoreMessages - ¿Hay más mensajes?: ${hasMore}`);

      return {
        status: 'success',
        message: 'Mensajes anteriores obtenidos exitosamente',
        data: {
          messages: reversedMessages,
          hasMore: hasMore,
          count: reversedMessages.length,
        },
      };
    } catch (error) {
      console.error('Error en getMoreMessages:', error);
      return {
        status: 'error',
        message: 'Error al obtener mensajes anteriores',
      };
    }
  }

  async findByUser(userId: number) {
    try {
      const messages = await this.prisma.message.findMany({
        where: {
          OR: [{ issuer_id: userId }, { receiver_id: userId }],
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
          chat: {
            select: {
              id: true,
              chat_type: true,
              created_at: true,
            },
          },
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: 'desc' },
      });

      return {
        status: 'success',
        message: 'Mensajes del usuario obtenidos exitosamente',
        data: messages,
      };
    } catch (error) {
      console.error('Error en findByUser messages:', error);
      return {
        status: 'error',
        message: 'Error al obtener los mensajes del usuario',
      };
    }
  }

  async findOne(id: number) {
    try {
      const message = await this.prisma.message.findUnique({
        where: { id },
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
          chat: {
            select: {
              id: true,
              chat_type: true,
              created_at: true,
            },
          },
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
      });

      // Debug: Verificar si el mensaje tiene propuesta asociada
      if (message && message.type_message === 'proposal') {
        // Verificar directamente en la base de datos
        const proposalCheck = await this.prisma.jobProposal.findUnique({
          where: { message_id: id },
          include: {
            user: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                email: true,
                profilePhoto: true,
                type_user: true,
              },
            },
          },
        });
      }

      if (!message) {
        return {
          status: 'warning',
          message: 'Mensaje no encontrado',
        };
      }

      return {
        status: 'success',
        message: 'Mensaje encontrado',
        data: message,
      };
    } catch (error) {
      console.error('Error en findOne message:', error);
      return {
        status: 'error',
        message: 'Error al obtener el mensaje',
      };
    }
  }

  async update(id: number, updateMessageDto: UpdateMessageDto) {
    try {
      const existingMessage = await this.prisma.message.findUnique({
        where: { id },
      });

      if (!existingMessage) {
        return {
          status: 'warning',
          message: 'Mensaje no encontrado',
        };
      }

      const message = await this.prisma.message.update({
        where: { id },
        data: updateMessageDto,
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
          chat: {
            select: {
              id: true,
              chat_type: true,
              created_at: true,
            },
          },
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
      });

      return {
        status: 'success',
        message: 'Mensaje actualizado exitosamente',
        data: message,
      };
    } catch (error) {
      console.error('Error en update message:', error);
      return {
        status: 'error',
        message: 'Error al actualizar el mensaje',
      };
    }
  }

  async remove(id: number) {
    try {
      const existingMessage = await this.prisma.message.findUnique({
        where: { id },
      });

      if (!existingMessage) {
        return {
          status: 'warning',
          message: 'Mensaje no encontrado',
        };
      }

      await this.prisma.message.delete({
        where: { id },
      });

      return {
        status: 'success',
        message: 'Mensaje eliminado exitosamente',
      };
    } catch (error) {
      console.error('Error en remove message:', error);
      return {
        status: 'error',
        message: 'Error al eliminar el mensaje',
      };
    }
  }

  // Método para verificar y arreglar mensajes huérfanos
  async fixOrphanedProposalMessages() {
    try {
      // Buscar mensajes con type_message: "proposal" que no tienen propuesta asociada
      const orphanedMessages = await this.prisma.message.findMany({
        where: {
          type_message: 'proposal',
          proposal: null,
        },
        include: {
          issuer: true,
          receiver: true,
        },
      });

      for (const message of orphanedMessages) {
        // Crear una propuesta básica para este mensaje
        const proposal = await this.prisma.jobProposal.create({
          data: {
            message_id: message.id,
            user_id: message.issuer_id, // El emisor es quien hace la propuesta
            issuer_id: message.issuer_id,
            receiver_id: message.receiver_id,
            title: message.title || 'Propuesta de trabajo',
            description: message.message || 'Sin descripción',
            status: 'active',
          },
          include: {
            user: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                email: true,
                profilePhoto: true,
                type_user: true,
              },
            },
          },
        });
      }

      return {
        status: 'success',
        message: `Se procesaron ${orphanedMessages.length} mensajes huérfanos`,
        data: { processedCount: orphanedMessages.length },
      };
    } catch (error) {
      console.error('Error en fixOrphanedProposalMessages:', error);
      return {
        status: 'error',
        message: 'Error al procesar mensajes huérfanos',
      };
    }
  }

  async updateStatus(id: number, updateStatusDto: UpdateMessageStatusDto) {
    try {
      console.log(
        '🔍 DEBUG: Actualizando status de mensaje:',
        id,
        'con datos:',
        updateStatusDto,
      );

      const existingMessage = await this.prisma.message.findUnique({
        where: { id },
        include: {
          proposal: true,
        },
      });

      if (!existingMessage) {
        return {
          status: 'warning',
          message: 'Mensaje no encontrado',
        };
      }

      console.log(
        '🔍 DEBUG: Mensaje encontrado - Tipo:',
        existingMessage.type_message,
      );
      console.log('🔍 DEBUG: Tiene propuesta:', !!existingMessage.proposal);

      const updateData: any = {};
      const now = new Date();

      // Si se está actualizando el message_status
      if (updateStatusDto.message_status) {
        updateData.message_status = updateStatusDto.message_status;

        // Actualizar timestamps según el estado
        if (updateStatusDto.message_status === 'delivered') {
          // Si cambia a delivered, actualizar delivered_at
          updateData.delivered_at = now;
        } else if (updateStatusDto.message_status === 'read') {
          // Si cambia a read, actualizar read_at e is_read
          // Si no tiene delivered_at, también actualizarlo
          updateData.read_at = now;
          updateData.is_read = true;
          const existingMsg = existingMessage as any;
          if (!existingMsg.delivered_at) {
            updateData.delivered_at = now;
          }
        } else if (updateStatusDto.message_status === 'sent') {
          // Si vuelve a sent, limpiar timestamps
          updateData.delivered_at = null;
          updateData.read_at = null;
          updateData.is_read = false;
        }

        updateData.updated_at = now;
      }

      // Si se está actualizando el proposal_status
      if (updateStatusDto.proposal_status) {
        if (!existingMessage.proposal) {
          return {
            status: 'warning',
            message: 'Este mensaje no tiene una propuesta asociada',
          };
        }

        // Si es 'accepted' o 'accept', relacionar la propuesta con el receiver
        if (
          updateStatusDto.proposal_status === 'accepted' ||
          updateStatusDto.proposal_status === 'accept'
        ) {
          console.log(
            '🔍 DEBUG: Procesando aceptación de propuesta desde mensaje',
          );

          // Obtener la propuesta para identificar al receiver
          const proposal = await this.prisma.jobProposal.findUnique({
            where: { message_id: id },
            select: {
              id: true,
              receiver_id: true,
              user_id: true,
              issuer_id: true,
              title: true,
            },
          });

          if (!proposal) {
            return {
              status: 'error',
              message: 'Propuesta no encontrada',
              data: null,
            };
          }

          console.log(
            '🔍 DEBUG: Propuesta encontrada - Receiver ID:',
            proposal.receiver_id,
          );
          console.log('🔍 DEBUG: User ID actual:', proposal.user_id);
          console.log('🔍 DEBUG: Issuer ID:', proposal.issuer_id);

          // Actualizar la propuesta para relacionarla con el receiver
          await this.prisma.jobProposal.update({
            where: { message_id: id },
            data: {
              user_id: proposal.receiver_id, // Relacionar con el receiver
              status: 'accepted' as any,
              updated_at: new Date(),
            },
          });

          console.log(
            '🔍 DEBUG: ✅ Propuesta aceptada y relacionada con receiver ID:',
            proposal.receiver_id,
          );
        }

        // Si es confirmed_payment, actualizar los campos de los usuarios
        if (updateStatusDto.proposal_status === 'confirmed_payment') {
          // Obtener la propuesta con los IDs de los usuarios
          const proposal = await this.prisma.jobProposal.findUnique({
            where: { message_id: id },
            select: {
              issuer_id: true,
              receiver_id: true,
            },
          });

          if (proposal) {
            // Actualizar paid_jobs del issuer (quien emitió la propuesta)
            await this.prisma.user.update({
              where: { id: proposal.issuer_id },
              data: {
                paid_jobs: {
                  increment: 1,
                },
              },
            });

            // Actualizar finished_works del receiver (quien recibió la propuesta)
            await this.prisma.user.update({
              where: { id: proposal.receiver_id },
              data: {
                finished_works: {
                  increment: 1,
                },
              },
            });
          }
        }

        // Actualizar el status de la propuesta usando SQL raw con manejo de errores
        try {
          await this.prisma.$executeRaw`
            UPDATE "JobProposal" 
            SET status = ${updateStatusDto.proposal_status}::"ProposalStatus"
            WHERE message_id = ${id}
          `;
        } catch (error) {
          // Si falla el cast al enum, intentar agregar el valor al enum dinámicamente
          if (error.code === '42804') {
            await this.prisma.$executeRaw`
              ALTER TYPE "ProposalStatus" ADD VALUE IF NOT EXISTS ${updateStatusDto.proposal_status}
            `;
            await this.prisma.$executeRaw`
              UPDATE "JobProposal" 
              SET status = ${updateStatusDto.proposal_status}::"ProposalStatus"
              WHERE message_id = ${id}
            `;
          } else {
            throw error;
          }
        }

        // Si el status es completed_work, actualizar contadores de usuarios
        if (updateStatusDto.proposal_status === 'completed_work') {
          // Verificar que el mensaje es de tipo proposal
          if (existingMessage.type_message === 'proposal') {
            // Incrementar completed_works para el receptor (receiver)
            await this.prisma.$executeRaw`
              UPDATE users 
              SET completed_works = completed_works + 1 
              WHERE id = ${existingMessage.receiver_id}
            `;

            // Incrementar paid_jobs para el emisor (issuer)
            await this.prisma.$executeRaw`
              UPDATE users 
              SET paid_jobs = paid_jobs + 1 
              WHERE id = ${existingMessage.issuer_id}
            `;
          }
        }
      }

      // Obtener el mensaje actualizado con todas las relaciones
      const message = await this.prisma.message.findUnique({
        where: { id },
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
          chat: {
            select: {
              id: true,
              chat_type: true,
              created_at: true,
            },
          },
          proposal: {
            include: {
              user: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  email: true,
                  profilePhoto: true,
                  type_user: true,
                },
              },
            },
          },
        },
      });

      // Preparar respuesta con información adicional si es completed_work
      let responseMessage = 'Estado actualizado exitosamente';
      let additionalInfo: any = null;

      if (
        updateStatusDto.proposal_status === 'completed_work' &&
        existingMessage.type_message === 'proposal'
      ) {
        responseMessage =
          '🎉 ¡Trabajo marcado como completado! Contadores actualizados.';
        additionalInfo = {
          workCompleted: true,
          receiverUpdated: `Usuario ${existingMessage.receiver_id}: +1 trabajos completados`,
          issuerUpdated: `Usuario ${existingMessage.issuer_id}: +1 trabajos pagados`,
          message:
            'Los contadores de trabajos han sido actualizados exitosamente',
        };
      }

      return {
        status: 'success',
        message: responseMessage,
        data: message,
        additionalInfo,
      };
    } catch (error) {
      console.error('Error en updateStatus message:', error);
      return {
        status: 'error',
        message: 'Error al actualizar el estado',
      };
    }
  }
}
