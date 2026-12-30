import { Injectable, BadRequestException } from '@nestjs/common';
import { ProposalStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseStorageService } from '../storage/supabase-storage.service';
import { NotificationService } from '../notification/notification.service';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { CreateJobProposalDto } from './dto/create-job-proposal.dto';
import { UpdateJobProposalDto } from './dto/update-job-proposal.dto';
import { SocketGateway } from '../socket/socket.gateway';
import { JobQueueService } from '../../common/jobs/job-queue.service';
import { NOTIFICATION_DELIVERY_JOB } from '../socket/notification-delivery.job';

/** Pendientes / recibidas / historial — tab Propuestas (profesional) */
const PROFESSIONAL_PROPOSAL_STATUSES: ProposalStatus[] = [
  ProposalStatus.active,
  ProposalStatus.canceled,
  ProposalStatus.accepted,
];

/** Trabajos reales — tab Trabajos (profesional) */
const PROFESSIONAL_JOB_STATUSES: ProposalStatus[] = [ProposalStatus.accepted];

@Injectable()
export class JobProposalService {
  constructor(
    private prisma: PrismaService,
    private supabaseStorage: SupabaseStorageService,
    private notificationService: NotificationService,
    private googleMapsService: GoogleMapsService,
    private socketGateway: SocketGateway,
    private jobs: JobQueueService,
  ) {}

  /** Avisa en tiempo real al receptor de la propuesta (badge de Trabajos en fixora_worker y contador de notificaciones). */
  private async emitProposalNotification(
    receiverId: number,
    notification: unknown,
  ) {
    try {
      await this.socketGateway.sendToUser(
        String(receiverId),
        'new-notification',
        notification,
      );
      await this.socketGateway.emitUnreadCount(receiverId);
    } catch (error) {
      console.error('⚠️ Error al emitir la notificación de propuesta:', error);
    }
  }

  private async resolveProposalLocation(dto: CreateJobProposalDto) {
    const lat = dto.location_lat;
    const lng = dto.location_lng;
    if (lat == null || lng == null || Number.isNaN(lat) || Number.isNaN(lng)) {
      throw new BadRequestException(
        'Debes indicar la ubicación del trabajo en el mapa',
      );
    }

    let address = dto.location_address?.trim() || null;
    if (!address) {
      try {
        const geocodeResult = await this.googleMapsService.reverseGeocode(
          lat,
          lng,
        );
        if (
          typeof geocodeResult === 'object' &&
          geocodeResult?.formatted_address
        ) {
          address = geocodeResult.formatted_address;
        } else if (typeof geocodeResult === 'string') {
          address = geocodeResult;
        } else {
          address = null;
        }
      } catch {
        address = null;
      }
    }

    return {
      location_lat: lat,
      location_lng: lng,
      location_address: address,
    };
  }

  async create(createJobProposalDto: CreateJobProposalDto) {
    try {
      console.log(
        '🔍 DEBUG: Creando job proposal con datos:',
        createJobProposalDto,
      );

      // Verificar que ambos usuarios existen
      const [issuer, receiver] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: createJobProposalDto.issuer_id },
        }),
        this.prisma.user.findUnique({
          where: { id: createJobProposalDto.receiver_id },
        }),
      ]);

      console.log(
        '🔍 DEBUG: Issuer encontrado:',
        issuer?.first_name,
        issuer?.first_surname,
      );
      console.log(
        '🔍 DEBUG: Receiver encontrado:',
        receiver?.first_name,
        receiver?.first_surname,
      );

      if (!issuer || !receiver) {
        return {
          status: 'error',
          message: 'Uno o ambos usuarios no existen',
          data: null,
        };
      }

      // Si hay job_id, verificar si ya existe una propuesta de este profesional para este trabajo
      if (createJobProposalDto.job_id) {
        const existingProposal = await this.prisma.jobProposal.findFirst({
          where: {
            job_id: createJobProposalDto.job_id,
            issuer_id: createJobProposalDto.issuer_id,
            status: {
              in: ['active', 'accepted'],
            },
          },
          include: {
            message: true,
          },
        });

        if (existingProposal) {
          console.log(
            '⚠️ Ya existe una propuesta activa para este trabajo, actualizando...',
          );
          // Actualizar la propuesta existente
          const updatedProposal = await this.prisma.jobProposal.update({
            where: { id: existingProposal.id },
            data: {
              description: createJobProposalDto.description,
              price_total: createJobProposalDto.price_total,
              currency: createJobProposalDto.currency,
              // accepts_payment_methods eliminado del modelo simplificado
              updated_at: new Date(),
            },
            include: {
              message: {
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
              },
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

          // También actualizar el mensaje del chat
          await this.prisma.message.update({
            where: { id: existingProposal.message_id },
            data: {
              message:
                createJobProposalDto.description || 'Propuesta actualizada',
              updated_at: new Date(),
            },
          });

          return {
            status: 'success',
            message: 'Propuesta actualizada correctamente',
            data: updatedProposal,
          };
        }
      }

      // Buscar chat existente entre estos dos usuarios
      console.log(
        '🔍 DEBUG: Buscando chat existente entre usuarios:',
        createJobProposalDto.issuer_id,
        'y',
        createJobProposalDto.receiver_id,
      );

      let chat = await this.prisma.chat.findFirst({
        where: {
          AND: [
            {
              OR: [
                {
                  issuer_id: createJobProposalDto.issuer_id,
                  receiver_id: createJobProposalDto.receiver_id,
                },
                {
                  issuer_id: createJobProposalDto.receiver_id,
                  receiver_id: createJobProposalDto.issuer_id,
                },
              ],
            },
          ],
        },
      });

      console.log('🔍 DEBUG: Chat encontrado:', chat?.id);

      // Si no existe el chat, crearlo
      if (!chat) {
        console.log('🔍 DEBUG: Creando nuevo chat');
        chat = await this.prisma.chat.create({
          data: {
            issuer_id: createJobProposalDto.issuer_id,
            receiver_id: createJobProposalDto.receiver_id,
            chat_type: 'private',
            message_text: {},
          },
        });
        console.log('🔍 DEBUG: Chat creado con ID:', chat.id);
      }

      // Crear el mensaje en el chat
      console.log('🔍 DEBUG: Creando mensaje en chat ID:', chat.id);

      const message = await this.prisma.message.create({
        data: {
          issuer_id: createJobProposalDto.issuer_id,
          receiver_id: createJobProposalDto.receiver_id,
          chat_id: chat.id,
          message: createJobProposalDto.description || 'Propuesta de trabajo',
          type_message: 'proposal',
          message_status: 'sent',
          last_message_sender: createJobProposalDto.issuer_id.toString(),
          unread_count: 1,
          is_online: true,
        },
      });

      console.log('🔍 DEBUG: Mensaje creado con ID:', message.id);

      const locationData =
        await this.resolveProposalLocation(createJobProposalDto);

      // Ahora crear la propuesta con el message_id correcto
      console.log('🔍 DEBUG: Creando job proposal con message_id:', message.id);

      const jobProposal = await this.prisma.jobProposal.create({
        data: {
          message_id: message.id,
          job_id: createJobProposalDto.job_id,
          user_id: createJobProposalDto.user_id,
          issuer_id: createJobProposalDto.issuer_id,
          receiver_id: createJobProposalDto.receiver_id,
          title: createJobProposalDto.title,
          description: createJobProposalDto.description,
          images: {}, // Inicialmente vacío
          status: 'active',
          price_total: createJobProposalDto.price_total,
          currency: createJobProposalDto.currency,
          last_editor_id: createJobProposalDto.issuer_id,
          ...locationData,
        },
        include: {
          message: {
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
          },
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

      // Procesar imágenes si están presentes
      let imageUrls: string[] = [];
      if (
        createJobProposalDto.images &&
        Array.isArray(createJobProposalDto.images)
      ) {
        try {
          imageUrls = await this.supabaseStorage.uploadProposalImages(
            createJobProposalDto.images,
            jobProposal.id,
          );

          // Actualizar la propuesta con las URLs de las imágenes
          const updatedProposal = await this.prisma.jobProposal.update({
            where: { id: jobProposal.id },
            data: { images: imageUrls },
            include: {
              message: {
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
              },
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

          // Crear notificación para el usuario receptor
          try {
            console.log(
              '🔔 Creando notificación para el receptor de la propuesta...',
            );
            await this.jobs.enqueue(NOTIFICATION_DELIVERY_JOB, {
              realtime: true,
              notification: {
                user_id: createJobProposalDto.receiver_id, // El que recibe la propuesta
                from_user_id: createJobProposalDto.issuer_id, // El que envía la propuesta
                type: 'proposal_received',
                title: 'Nueva propuesta recibida',
                message: `Has recibido una nueva propuesta: ${createJobProposalDto.title}`,
                is_read: false,
                proposal_id: updatedProposal.id, // Relacionar con la propuesta
                metadata: {
                  proposal_id: updatedProposal.id,
                  message_id: message.id,
                  chat_id: chat.id,
                  issuer_id: createJobProposalDto.issuer_id,
                  receiver_id: createJobProposalDto.receiver_id,
                },
              },
            });
            console.log('✅ Notificación creada para el receptor');
          } catch (notificationError) {
            console.error('⚠️ Error al crear notificación:', notificationError);
            // No fallar el proceso si la notificación falla
          }

          return {
            status: 'success',
            message: 'Propuesta de trabajo creada exitosamente',
            data: updatedProposal,
          };
        } catch (imageError) {
          console.error('Error al procesar imágenes:', imageError);
          // Si hay error con las imágenes, eliminar la propuesta creada
          try {
            await this.prisma.jobProposal.delete({
              where: { id: jobProposal.id },
            });
          } catch (deleteError) {
            console.error('Error al eliminar propuesta:', deleteError);
          }

          return {
            status: 'error',
            message: `Error al procesar las imágenes: ${imageError.message}`,
            data: null,
          };
        }
      }

      console.log(
        '🔍 DEBUG: Job proposal creada exitosamente con ID:',
        jobProposal.id,
      );

      // Crear notificación para el usuario receptor
      try {
        console.log(
          '🔔 Creando notificación para el receptor de la propuesta...',
        );
        await this.jobs.enqueue(NOTIFICATION_DELIVERY_JOB, {
          realtime: true,
          notification: {
            user_id: createJobProposalDto.receiver_id, // El que recibe la propuesta
            from_user_id: createJobProposalDto.issuer_id, // El que envía la propuesta
            type: 'proposal_received',
            title: 'Nueva propuesta recibida',
            message: `Has recibido una nueva propuesta: ${createJobProposalDto.title}`,
            is_read: false,
            proposal_id: jobProposal.id, // Relacionar con la propuesta
            metadata: {
              proposal_id: jobProposal.id,
              message_id: message.id,
              chat_id: chat.id,
              issuer_id: createJobProposalDto.issuer_id,
              receiver_id: createJobProposalDto.receiver_id,
            },
          },
        });
        console.log('✅ Notificación creada para el receptor');
      } catch (notificationError) {
        console.error('⚠️ Error al crear notificación:', notificationError);
        // No fallar el proceso si la notificación falla
      }

      console.log('🔍 DEBUG: ✅ PROCESO COMPLETADO');

      return {
        status: 'success',
        message: 'Propuesta de trabajo creada exitosamente',
        data: jobProposal,
      };
    } catch (error) {
      console.error('Error creating job proposal:', error);
      return {
        status: 'error',
        message: 'Error al crear la propuesta de trabajo',
        data: null,
      };
    }
  }

  async updateProposalStatus(
    proposalId: number,
    status: string,
    rating?: number,
    raterId?: number,
    ratedUserId?: number,
  ) {
    try {
      console.log(
        '🔍 DEBUG: Actualizando status de propuesta:',
        proposalId,
        'a:',
        status,
      );

      // Si el status es 'accepted' o 'accept', relacionar la propuesta con el receiver
      if (status === 'accepted' || status === 'accept') {
        console.log('🔍 DEBUG: Procesando aceptación de propuesta');

        // Obtener la propuesta para identificar al receiver
        const proposal = await this.prisma.jobProposal.findUnique({
          where: { id: proposalId },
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
        const updatedProposal = await this.prisma.jobProposal.update({
          where: { id: proposalId },
          data: {
            user_id: proposal.receiver_id, // Relacionar con el receiver
            status: 'accepted' as any,
            updated_at: new Date(),
          },
          include: {
            message: {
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
            },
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

        console.log(
          '🔍 DEBUG: ✅ Propuesta aceptada y relacionada con receiver ID:',
          proposal.receiver_id,
        );

        return {
          status: 'success',
          message: 'Propuesta aceptada exitosamente',
          data: updatedProposal,
        };
      }

      if (status === 'accepted') {
        // Obtener la propuesta con los IDs de los usuarios
        const proposal = await this.prisma.jobProposal.findUnique({
          where: { id: proposalId },
          select: {
            issuer_id: true,
            receiver_id: true,
          },
        });

        if (proposal) {
          // paid_jobs del issuer y finished_works del receiver, en paralelo
          await Promise.all([
            this.prisma.user.update({
              where: { id: proposal.issuer_id },
              data: { paid_jobs: { increment: 1 } },
            }),
            this.prisma.user.update({
              where: { id: proposal.receiver_id },
              data: { finished_works: { increment: 1 } },
            }),
          ]);
        }
      }

      let updatedProposal: any = null;
      let updatedUser: any = null;
      let actualProposalId = proposalId;
      let effectiveRatedUserId = ratedUserId;

      if (status === 'rating_status' && rating && raterId) {
        console.log(
          `🔄 Procesando rating_status para propuesta/job ${proposalId} con rating ${rating}, raterId ${raterId}, ratedUserId ${ratedUserId}`,
        );

        // Obtener la propuesta para determinar quién es el cliente y quién el trabajador
        let proposal = await this.prisma.jobProposal.findUnique({
          where: { id: proposalId },
          select: {
            id: true,
            issuer_id: true,
            receiver_id: true,
            job_id: true,
          },
        });

        // Si no se encuentra por ID, buscar por job_id (el frontend envía jobId)
        if (!proposal) {
          console.log(
            `🔍 Propuesta ${proposalId} no encontrada directamente, buscando por job_id...`,
          );
          const proposalsByJob = await this.prisma.jobProposal.findMany({
            where: { job_id: proposalId },
            select: {
              id: true,
              issuer_id: true,
              receiver_id: true,
              job_id: true,
            },
            take: 1,
          });
          proposal = proposalsByJob[0] || null;
          if (proposal) {
            console.log(`✅ Propuesta encontrada por job_id: ${proposal.id}`);
            actualProposalId = proposal.id; // Actualizar para usarlo después
          }
        }

        if (!proposal) {
          throw new Error(`Propuesta o trabajo ${proposalId} no encontrado`);
        }

        // Determinar quién califica:
        // - issuer = profesional (quien envió la propuesta)
        // - receiver = cliente (quien recibió la propuesta)
        const isRaterIssuer = raterId === proposal.issuer_id; // Profesional califica
        const isRaterReceiver = raterId === proposal.receiver_id; // Cliente califica

        if (!isRaterIssuer && !isRaterReceiver) {
          throw new Error(
            `El usuario ${raterId} no está autorizado para calificar esta propuesta`,
          );
        }

        // Determinar ratedUserId automáticamente si no se proporcionó
        if (!effectiveRatedUserId || effectiveRatedUserId === 0) {
          if (isRaterReceiver) {
            // Cliente califica al profesional (issuer)
            effectiveRatedUserId = proposal.issuer_id;
            console.log(
              `👤 ratedUserId determinado: profesional (issuer) = ${effectiveRatedUserId}`,
            );
          } else if (isRaterIssuer) {
            // Profesional califica al cliente (receiver)
            effectiveRatedUserId = proposal.receiver_id;
            console.log(
              `👤 ratedUserId determinado: cliente (receiver) = ${effectiveRatedUserId}`,
            );
          }
        }

        console.log(
          `👤 RaterId ${raterId} es ${isRaterIssuer ? 'PROFESIONAL (issuer)' : 'CLIENTE (receiver)'}`,
        );

        // Verificar si ya existe una reseña para esta propuesta
        const existingReview = await this.prisma.review.findFirst({
          where: {
            user_id: raterId,
            job_id: actualProposalId,
          },
        });

        let review;
        if (existingReview) {
          // Actualizar la reseña existente
          review = await this.prisma.review.update({
            where: { id: existingReview.id },
            data: {
              comment: `Calificación actualizada del trabajo`,
            },
          });
          console.log(`📝 Reseña actualizada - ID: ${review.id}`);
        } else {
          // Crear una nueva reseña
          review = await this.prisma.review.create({
            data: {
              user_id: raterId, // Quien está calificando
              user_review_id: effectiveRatedUserId, // Usuario siendo calificado
              job_id: actualProposalId,
              comment: `Calificación automática del trabajo`,
            },
          });
          console.log(`📝 Nueva reseña creada - ID: ${review.id}`);
        }

        // Obtener el usuario actual para calcular el nuevo promedio
        const currentUser = await this.prisma.user.findUnique({
          where: { id: effectiveRatedUserId },
          select: { rating: true, reviewsCount: true },
        });

        if (!currentUser) {
          throw new Error(`Usuario ${effectiveRatedUserId} no encontrado`);
        }

        console.log(
          `📊 Usuario actual - Rating: ${currentUser.rating}, Reseñas: ${currentUser.reviewsCount}`,
        );

        // Calcular el nuevo promedio usando el rating actual del usuario
        const currentTotal = currentUser.rating * currentUser.reviewsCount;
        const newTotal = currentTotal + rating;
        const newReviewsCount = currentUser.reviewsCount + 1;
        const newAverageRating = newTotal / newReviewsCount;
        const roundedRating = Math.round(newAverageRating * 10) / 10; // Redondear a 1 decimal

        console.log(
          `📊 Cálculo: (${currentUser.rating} × ${currentUser.reviewsCount}) + ${rating} = ${newTotal} / ${newReviewsCount} = ${newAverageRating} → Redondeado: ${roundedRating}`,
        );

        // Actualizar el rating promedio del usuario que recibe la calificación
        updatedUser = await this.prisma.user.update({
          where: { id: effectiveRatedUserId },
          data: {
            rating: roundedRating,
            reviewsCount: newReviewsCount,
          },
          select: {
            id: true,
            first_name: true,
            rating: true,
            reviewsCount: true,
          },
        });
        console.log(
          `✅ Usuario actualizado - ID: ${updatedUser.id}, Rating promedio: ${updatedUser.rating}, Total reseñas: ${updatedUser.reviewsCount}`,
        );

        // Actualizar el rating_status correspondiente:
        // - rating_reviewer = calificación del CLIENTE al profesional
        // - rating_receiver = calificación del PROFESIONAL al cliente
        if (isRaterReceiver) {
          // Cliente califica al profesional
          await this.prisma.$executeRaw`
            UPDATE "JobProposal" 
            SET rating_status_reviwer = true, rating_reviewer = ${rating}
            WHERE id = ${actualProposalId}
          `;
          console.log(
            `✅ CLIENTE calificó al profesional: rating_reviewer = ${rating}`,
          );
        } else if (isRaterIssuer) {
          // Profesional califica al cliente
          await this.prisma.$executeRaw`
            UPDATE "JobProposal" 
            SET rating_status_receiver = true, rating_receiver = ${rating}
            WHERE id = ${actualProposalId}
          `;
          console.log(
            `✅ PROFESIONAL calificó al cliente: rating_receiver = ${rating}`,
          );
        }

        // También actualizar el Job relacionado si existe
        const proposalForJob = await this.prisma.jobProposal.findUnique({
          where: { id: actualProposalId },
          select: { job_id: true },
        });
        if (proposalForJob?.job_id) {
          if (isRaterReceiver) {
            await this.prisma.job.update({
              where: { id: proposalForJob.job_id },
              data: { rating_status_reviwer: true, rating_reviewer: rating },
            });
            console.log(
              `✅ Job ${proposalForJob.job_id} actualizado con rating_reviewer = ${rating}`,
            );
          } else if (isRaterIssuer) {
            await this.prisma.job.update({
              where: { id: proposalForJob.job_id },
              data: { rating_status_receiver: true, rating_receiver: rating },
            });
            console.log(
              `✅ Job ${proposalForJob.job_id} actualizado con rating_receiver = ${rating}`,
            );
          }
        }

        // Verificar que se actualizó correctamente
        updatedProposal = await this.prisma.jobProposal.findUnique({
          where: { id: actualProposalId },
          select: {
            id: true,
            rating_status_reviwer: true,
            rating_status_receiver: true,
            rating_reviewer: true,
            rating_receiver: true,
          } as any,
        });

        if (updatedProposal) {
          console.log(
            `✅ Propuesta actualizada - ID: ${updatedProposal.id}, Cliente calificó: ${updatedProposal.rating_status_reviwer}, Profesional calificó: ${updatedProposal.rating_status_receiver}`,
          );
          console.log(
            `📊 Ratings - Cliente al profesional: ${updatedProposal.rating_reviewer}, Profesional al cliente: ${updatedProposal.rating_receiver}`,
          );
          console.log(
            `🎯 RESUMEN: Usuario ${effectiveRatedUserId} ahora tiene rating ${updatedUser.rating}, Propuesta ${actualProposalId} tiene rating del ${isRaterReceiver ? 'CLIENTE' : 'PROFESIONAL'}: ${rating}`,
          );
        } else {
          console.log(
            `❌ Warning: No se pudo encontrar la propuesta ${actualProposalId} después de la actualización`,
          );
        }

        // Retornar resultado del rating sin actualizar status
        return {
          status: 'success',
          message: 'Rating actualizado exitosamente',
          data: {
            proposal: updatedProposal,
            user: updatedUser,
          },
        };
      }

      // Solo actualizar el status si NO es rating_status
      const updateData: any = {
        updated_at: new Date(),
      };

      if (status !== 'rating_status') {
        updateData.status = status as any; // Cast to ProposalStatus enum
      }

      updatedProposal = await this.prisma.jobProposal.update({
        where: { id: proposalId },
        data: updateData,
        include: {
          message: {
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
          },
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

      console.log(
        `✅ Propuesta ${proposalId} actualizada exitosamente a estado: ${status}`,
      );
      return {
        status: 'success',
        message: `Propuesta actualizada a estado: ${status}`,
        data: updatedProposal,
      };
    } catch (error) {
      console.error(
        `❌ Error al actualizar propuesta ${proposalId} a ${status}:`,
        error,
      );
      return {
        status: 'error',
        message: `Error al actualizar propuesta a ${status}`,
        data: null,
      };
    }
  }

  /** Campos de la lista de propuestas del cliente (compartido por la lista y su historial paginado). */
  private userProposalListSelect(): any {
    return {
      id: true,
      message_id: true,
      user_id: true,
      issuer_id: true,
      receiver_id: true,
      title: true,
      description: true,
      images: true,
      status: true,
      created_at: true,
      updated_at: true,
      price_total: true,
      currency: true,
      last_editor_id: true,
      _count: {
        select: {
          workExtraItems: true,
        },
      },
      workExtraItems: {
        select: {
          id: true,
          title: true,
          unit_price: true,
          quantity: true,
          purchased_by: true,
        },
      },
      message: {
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
      },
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
    };
  }

  /**
   * Propuestas del cliente.
   * - Sin `historyLimit`: todas (compatibilidad).
   * - Con `historyLimit`: activas y canceladas completas + solo las N aceptadas más recientes
   *   (sin imágenes, que la lista no usa); el resto con getUserProposalsHistory.
   */
  async getUserProposals(userId: number, historyLimit?: number) {
    try {
      const participant = {
        OR: [{ issuer_id: userId }, { receiver_id: userId }],
      };
      const select = this.userProposalListSelect();

      if (!historyLimit) {
        const proposals = await this.prisma.jobProposal.findMany({
          where: participant,
          select,
          orderBy: { created_at: 'desc' },
        });
        return {
          status: 'success',
          message: `Se encontraron ${proposals.length} propuestas`,
          data: proposals,
        };
      }

      const take = Math.min(Math.max(historyLimit, 1), 50);
      const { images: _images, ...listSelect } = select;
      const openStatuses = [ProposalStatus.active, ProposalStatus.canceled];
      const [open, history] = await Promise.all([
        this.prisma.jobProposal.findMany({
          where: { AND: [participant, { status: { in: openStatuses } }] },
          select: listSelect,
          orderBy: { created_at: 'desc' },
        }),
        this.prisma.jobProposal.findMany({
          where: { AND: [participant, { status: { notIn: openStatuses } }] },
          select: listSelect,
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          take: take + 1,
        }),
      ]);
      const proposals = [...open, ...history.slice(0, take)];
      return {
        status: 'success',
        message: `Se encontraron ${proposals.length} propuestas`,
        data: proposals,
        history: { limit: take, has_more: history.length > take },
      };
    } catch (error) {
      console.error('Error al obtener propuestas:', error);
      return {
        status: 'error',
        message: 'Error al obtener propuestas',
        data: null,
      };
    }
  }

  /** Siguientes páginas del historial (propuestas aceptadas) del cliente, más recientes primero. */
  async getUserProposalsHistory(userId: number, page = 1, limit = 20) {
    try {
      const take = Math.min(Math.max(limit || 20, 1), 50);
      const currentPage = Math.max(page || 1, 1);
      const { images: _images, ...listSelect } = this.userProposalListSelect();
      const rows = await this.prisma.jobProposal.findMany({
        where: {
          AND: [
            { OR: [{ issuer_id: userId }, { receiver_id: userId }] },
            {
              status: {
                notIn: [ProposalStatus.active, ProposalStatus.canceled],
              },
            },
          ],
        },
        select: listSelect,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (currentPage - 1) * take,
        take: take + 1,
      });
      return {
        status: 'success',
        message: 'Historial obtenido',
        data: {
          items: rows.slice(0, take),
          page: currentPage,
          limit: take,
          has_more: rows.length > take,
        },
      };
    } catch (error) {
      console.error('Error al obtener historial de propuestas:', error);
      return {
        status: 'error',
        message: 'Error al obtener el historial',
        data: null,
      };
    }
  }

  /** Etapas en las que un trabajo sigue "activo" para el profesional (las demás van al historial). */
  private static readonly ACTIVE_JOB_STATUSES = [
    'accepted',
    'in_progress',
    'completed_work',
    'finished_work',
    'payment_pending',
  ] as const;

  private professionalJobInclude() {
    return {
      user: {
        select: {
          id: true,
          first_name: true,
          first_surname: true,
          email: true,
          profilePhoto: true,
          type_user: true,
          phone: true,
        },
      },
      _count: {
        select: {
          workExtraItems: true,
        },
      },
    };
  }

  /**
   * Propuestas y trabajos del profesional.
   * - Sin `historyLimit`: devuelve todo (compatibilidad con clientes anteriores).
   * - Con `historyLimit`: lo activo completo (es poco y alimenta contadores) y del historial
   *   solo los `historyLimit` más recientes; el resto se pide con getProfessionalHistory.
   */
  async getProfessionalProposals(userId: number, historyLimit?: number) {
    try {
      const participantFilter = {
        OR: [{ receiver_id: userId }, { issuer_id: userId }],
      };
      const jobParticipantFilter = {
        OR: [
          { assigned_professional_id: userId },
          { receiver_id: userId },
          { issuer_id: userId },
        ],
      };

      // Listado sin imágenes (el detalle de la propuesta las trae); propuestas y trabajos en paralelo
      const { images: _images, ...select } = this.jobProposalListSelect();
      const include = this.professionalJobInclude();

      if (!historyLimit) {
        const [proposalRows, jobRows] = await Promise.all([
          this.prisma.jobProposal.findMany({
            where: {
              AND: [
                participantFilter,
                { status: { in: [...PROFESSIONAL_PROPOSAL_STATUSES] } },
              ],
            },
            select,
            orderBy: { created_at: 'desc' },
          }) as Promise<any[]>,
          this.prisma.job.findMany({
            where: jobParticipantFilter,
            omit: { images: true },
            include,
            orderBy: { created_at: 'desc' },
          }),
        ]);

        return {
          status: 'success',
          message: `${proposalRows.length} propuestas, ${jobRows.length} trabajos`,
          data: {
            proposals: proposalRows,
            jobs: jobRows,
            counts: {
              proposals: proposalRows.length,
              jobs: jobRows.length,
            },
          },
        };
      }

      const take = Math.min(Math.max(historyLimit, 1), 50);
      const activeJobStatuses = [
        ...JobProposalService.ACTIVE_JOB_STATUSES,
      ] as any[];
      const historyProposalStatuses = PROFESSIONAL_PROPOSAL_STATUSES.filter(
        (st) => st !== ProposalStatus.active,
      );

      const [activeProposals, historyProposals, activeJobs, historyJobs] =
        await Promise.all([
          this.prisma.jobProposal.findMany({
            where: {
              AND: [participantFilter, { status: ProposalStatus.active }],
            },
            select,
            orderBy: { created_at: 'desc' },
          }) as Promise<any[]>,
          // +1 para saber si hay más sin contar toda la tabla
          this.prisma.jobProposal.findMany({
            where: {
              AND: [
                participantFilter,
                { status: { in: historyProposalStatuses } },
              ],
            },
            select,
            orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
            take: take + 1,
          }) as Promise<any[]>,
          this.prisma.job.findMany({
            where: {
              AND: [
                jobParticipantFilter,
                { status: { in: activeJobStatuses } },
              ],
            },
            omit: { images: true },
            include,
            orderBy: { created_at: 'desc' },
          }),
          this.prisma.job.findMany({
            where: {
              AND: [
                jobParticipantFilter,
                { status: { notIn: activeJobStatuses } },
              ],
            },
            omit: { images: true },
            include,
            orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
            take: take + 1,
          }),
        ]);

      const proposalsHasMore = historyProposals.length > take;
      const jobsHasMore = historyJobs.length > take;
      const proposals = [
        ...activeProposals,
        ...historyProposals.slice(0, take),
      ];
      const jobs = [...activeJobs, ...historyJobs.slice(0, take)];

      return {
        status: 'success',
        message: `${proposals.length} propuestas, ${jobs.length} trabajos`,
        data: {
          proposals,
          jobs,
          counts: {
            proposals: proposals.length,
            jobs: jobs.length,
          },
          history: {
            limit: take,
            proposals_has_more: proposalsHasMore,
            jobs_has_more: jobsHasMore,
          },
        },
      };
    } catch (error) {
      console.error('Error al obtener propuestas del profesional:', error);
      return {
        status: 'error',
        message: 'Error al obtener propuestas del profesional',
        data: null,
      };
    }
  }

  /** Páginas siguientes del historial (propuestas cerradas o trabajos terminados), más recientes primero. */
  async getProfessionalHistory(
    userId: number,
    type: 'proposals' | 'jobs',
    page = 1,
    limit = 20,
  ) {
    try {
      const take = Math.min(Math.max(limit || 20, 1), 50);
      const skip = (Math.max(page || 1, 1) - 1) * take;
      let rows: any[];

      if (type === 'jobs') {
        const activeJobStatuses = [
          ...JobProposalService.ACTIVE_JOB_STATUSES,
        ] as any[];
        rows = await this.prisma.job.findMany({
          where: {
            AND: [
              {
                OR: [
                  { assigned_professional_id: userId },
                  { receiver_id: userId },
                  { issuer_id: userId },
                ],
              },
              { status: { notIn: activeJobStatuses } },
            ],
          },
          omit: { images: true },
          include: this.professionalJobInclude(),
          orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
          skip,
          take: take + 1,
        });
      } else {
        const { images: _images, ...select } = this.jobProposalListSelect();
        rows = (await this.prisma.jobProposal.findMany({
          where: {
            AND: [
              { OR: [{ receiver_id: userId }, { issuer_id: userId }] },
              {
                status: {
                  in: PROFESSIONAL_PROPOSAL_STATUSES.filter(
                    (st) => st !== ProposalStatus.active,
                  ),
                },
              },
            ],
          },
          select,
          orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
          skip,
          take: take + 1,
        })) as any[];
      }

      const hasMore = rows.length > take;
      return {
        status: 'success',
        message: 'Historial obtenido',
        data: {
          items: rows.slice(0, take),
          page: Math.max(page || 1, 1),
          limit: take,
          has_more: hasMore,
        },
      };
    } catch (error) {
      console.error('Error al obtener historial del profesional:', error);
      return {
        status: 'error',
        message: 'Error al obtener el historial',
        data: null,
      };
    }
  }

  private jobProposalListSelect() {
    return {
      id: true,
      message_id: true,
      job_id: true,
      user_id: true,
      issuer_id: true,
      receiver_id: true,
      title: true,
      description: true,
      images: true,
      status: true,
      created_at: true,
      updated_at: true,
      price_total: true,
      currency: true,
      location_address: true,
      location_lat: true,
      location_lng: true,
      last_editor_id: true,
      _count: {
        select: {
          workExtraItems: true,
        },
      },
      message: {
        select: {
          id: true,
          is_read: true,
          read_at: true,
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
      },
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
    } as any;
  }

  async getProposalsByConfirmedPayment(userId: number) {
    try {
      const proposals = await this.prisma.jobProposal.findMany({
        where: {
          AND: [
            { status: 'accepted' },
            {
              OR: [{ receiver_id: userId }, { issuer_id: userId }],
            },
          ],
        },
        select: {
          id: true,
          message_id: true,
          user_id: true,
          issuer_id: true,
          receiver_id: true,
          title: true,
          description: true,
          images: true,
          status: true,
          created_at: true,
          updated_at: true,
          price_total: true,
          currency: true,
          message: {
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
          },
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
        } as any,
        orderBy: { created_at: 'desc' },
      });

      return {
        status: 'success',
        message: `Se encontraron ${proposals.length} propuestas con pago confirmado`,
        data: proposals,
      };
    } catch (error) {
      console.error('Error al obtener propuestas con pago confirmado:', error);
      return {
        status: 'error',
        message: 'Error al obtener propuestas con pago confirmado',
        data: null,
      };
    }
  }

  async getAllProposalsDebug() {
    try {
      const allProposals = await this.prisma.jobProposal.findMany({
        select: {
          id: true,
          title: true,
          issuer_id: true,
          receiver_id: true,
          user_id: true,
          status: true,
          created_at: true,
          message_id: true,
        },
        orderBy: { created_at: 'desc' },
      });

      return {
        status: 'success',
        message: `Total de propuestas en BD: ${allProposals.length}`,
        data: allProposals,
      };
    } catch (error) {
      console.error('Error en getAllProposalsDebug:', error);
      return {
        status: 'error',
        message: 'Error al obtener propuestas de debug',
        data: null,
      };
    }
  }

  async findAll() {
    try {
      const proposals = await this.prisma.jobProposal.findMany({
        include: {
          message: {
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
          },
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
        orderBy: { created_at: 'desc' },
      });

      return {
        status: 'success',
        message: `Se encontraron ${proposals.length} propuestas`,
        data: proposals,
      };
    } catch (error) {
      console.error('Error getting all proposals:', error);
      return {
        status: 'error',
        message: 'Error al obtener propuestas',
        data: null,
      };
    }
  }

  async findOne(id: number) {
    try {
      const proposal = await this.prisma.jobProposal.findUnique({
        where: { id },
        include: {
          message: {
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
          },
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

      if (!proposal) {
        return {
          status: 'error',
          message: 'Propuesta no encontrada',
          data: null,
        };
      }

      return {
        status: 'success',
        message: 'Propuesta obtenida exitosamente',
        data: proposal,
      };
    } catch (error) {
      console.error('Error getting proposal:', error);
      return {
        status: 'error',
        message: 'Error al obtener la propuesta',
        data: null,
      };
    }
  }

  async update(id: number, updateJobProposalDto: UpdateJobProposalDto) {
    try {
      // Obtener la propuesta actual para verificar las imágenes existentes
      const currentProposal = await this.prisma.jobProposal.findUnique({
        where: { id },
        select: {
          images: true,
          issuer_id: true,
          receiver_id: true,
          title: true,
        },
      });

      if (!currentProposal) {
        return {
          status: 'error',
          message: 'Propuesta no encontrada',
          data: null,
        };
      }

      // Preparar datos de actualización
      const updateData: any = {
        ...updateJobProposalDto,
        updated_at: new Date(),
      };

      // Actualizar last_editor_id si viene en el DTO
      if (updateJobProposalDto.last_editor_id) {
        updateData.last_editor_id = updateJobProposalDto.last_editor_id;
      }

      // Procesar materiales extras si vienen en el DTO
      if (
        updateJobProposalDto['materials'] &&
        Array.isArray(updateJobProposalDto['materials'])
      ) {
        const materials = updateJobProposalDto['materials'];

        // Eliminar materiales existentes
        await this.prisma.workExtraItem.deleteMany({
          where: { proposal_id: id },
        });

        // Crear nuevos materiales
        if (materials.length > 0) {
          await this.prisma.workExtraItem.createMany({
            data: materials.map((material: any, index: number) => ({
              proposal_id: id,
              source_type: 'proposal',
              title: material.title,
              unit_price: material.unit_price,
              quantity: material.quantity,
              purchased_by: material.purchased_by,
              created_by_user_id:
                updateJobProposalDto.last_editor_id ||
                currentProposal.issuer_id,
              sort_order: index,
            })),
          });
        }

        // Eliminar 'materials' del updateData para que no cause error en Prisma
        delete updateData['materials'];
      }

      // Procesar imágenes si están presentes en la actualización
      if (
        updateJobProposalDto.images &&
        Array.isArray(updateJobProposalDto.images)
      ) {
        try {
          // Eliminar imágenes anteriores si existen
          if (currentProposal.images && Array.isArray(currentProposal.images)) {
            await this.supabaseStorage.deleteProposalImages(
              currentProposal.images as string[],
            );
          }

          // Subir nuevas imágenes
          const imageUrls = await this.supabaseStorage.uploadProposalImages(
            updateJobProposalDto.images,
            id,
          );

          updateData.images = imageUrls;
        } catch (imageError) {
          console.error('Error al actualizar imágenes:', imageError);
          return {
            status: 'error',
            message: `Error al actualizar las imágenes: ${imageError.message}`,
            data: null,
          };
        }
      }

      const updatedProposal = await this.prisma.jobProposal.update({
        where: { id },
        data: updateData,
        include: {
          message: {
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
          },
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

      // Enviar notificación si se actualizó last_editor_id
      if (updateJobProposalDto.last_editor_id) {
        const editorId = updateJobProposalDto.last_editor_id;
        const recipientId =
          editorId === currentProposal.issuer_id
            ? currentProposal.receiver_id
            : currentProposal.issuer_id;

        try {
          await this.jobs.enqueue(NOTIFICATION_DELIVERY_JOB, {
            realtime: false,
            notification: {
              user_id: recipientId,
              type: 'proposal_updated',
              title: 'Propuesta modificada',
              message: `La propuesta "${updateJobProposalDto.title || currentProposal.title}" ha sido modificada`,
              is_read: false,
              proposal_id: id,
              metadata: {
                proposal_id: id,
                editor_id: editorId,
              },
            },
          });
        } catch (notifError) {
          console.error('Error al enviar notificación de edición:', notifError);
        }
      }

      return {
        status: 'success',
        message: 'Propuesta actualizada exitosamente',
        data: updatedProposal,
      };
    } catch (error) {
      console.error('Error updating proposal:', error);
      return {
        status: 'error',
        message: 'Error al actualizar la propuesta',
        data: null,
      };
    }
  }

  async uploadImages(id: number, images: string[]) {
    try {
      // Verificar que la propuesta existe
      const proposal = await this.prisma.jobProposal.findUnique({
        where: { id },
        select: { id: true, images: true },
      });

      if (!proposal) {
        return {
          status: 'error',
          message: 'Propuesta no encontrada',
          data: null,
        };
      }

      // Subir primero las nuevas (las URLs que ya existían se conservan tal cual)
      const imageUrls = await this.supabaseStorage.uploadProposalImages(
        images,
        id,
      );

      // Borrar solo las anteriores que ya no se usan (antes se borraban también
      // las que se conservaban y quedaban rotas)
      if (proposal.images && Array.isArray(proposal.images)) {
        const keep = new Set(imageUrls);
        const removed = (proposal.images as string[]).filter(
          (url) => typeof url === 'string' && !keep.has(url),
        );
        if (removed.length > 0) {
          await this.supabaseStorage.deleteProposalImages(removed);
        }
      }

      // Actualizar la propuesta con las nuevas URLs
      const updatedProposal = await this.prisma.jobProposal.update({
        where: { id },
        data: { images: imageUrls },
        include: {
          message: {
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
          },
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

      return {
        status: 'success',
        message: 'Imágenes subidas exitosamente',
        data: updatedProposal,
      };
    } catch (error) {
      console.error('Error uploading images:', error);
      return {
        status: 'error',
        message: `Error al subir imágenes: ${error.message}`,
        data: null,
      };
    }
  }

  async remove(id: number) {
    try {
      // Obtener la propuesta para eliminar las imágenes asociadas
      const proposal = await this.prisma.jobProposal.findUnique({
        where: { id },
        select: { images: true },
      });

      if (!proposal) {
        return {
          status: 'error',
          message: 'Propuesta no encontrada',
          data: null,
        };
      }

      // Eliminar imágenes de Supabase Storage si existen
      if (proposal.images && Array.isArray(proposal.images)) {
        try {
          await this.supabaseStorage.deleteProposalImages(
            proposal.images as string[],
          );
        } catch (imageError) {
          console.error('Error al eliminar imágenes de Supabase:', imageError);
          // Continuar con la eliminación de la propuesta aunque falle la eliminación de imágenes
        }
      }

      // Eliminar la propuesta de la base de datos
      await this.prisma.jobProposal.delete({
        where: { id },
      });

      return {
        status: 'success',
        message: 'Propuesta eliminada exitosamente',
        data: null,
      };
    } catch (error) {
      console.error('Error deleting proposal:', error);
      return {
        status: 'error',
        message: 'Error al eliminar la propuesta',
        data: null,
      };
    }
  }

  async updateReviewStatus(proposalId: number) {
    try {
      // Verificar que la propuesta existe
      const proposal = await this.prisma.jobProposal.findUnique({
        where: { id: proposalId },
      });

      if (!proposal) {
        return {
          status: 'error',
          message: 'Propuesta no encontrada',
          data: null,
        };
      }

      // Actualizar solo el review_status a true
      const updatedProposal = await this.prisma.jobProposal.update({
        where: { id: proposalId },
        data: {
          updated_at: new Date(),
        },
        include: {
          message: {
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
          },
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

      return {
        status: 'success',
        message: 'Review status actualizado exitosamente',
        data: updatedProposal,
      };
    } catch (error) {
      console.error('Error updating review status:', error);
      return {
        status: 'error',
        message: 'Error al actualizar el review status',
        data: null,
      };
    }
  }

  async checkProposalExists(jobId: number, professionalId: number) {
    try {
      const proposal = await this.prisma.jobProposal.findFirst({
        where: {
          job_id: jobId,
          issuer_id: professionalId,
          status: {
            in: ['active', 'accepted'],
          },
        },
        include: {
          message: true,
        },
      });

      return {
        status: 'success',
        data: {
          exists: !!proposal,
          proposal: proposal || null,
        },
      };
    } catch (error) {
      console.error('Error checking proposal:', error);
      return {
        status: 'error',
        message: 'Error al verificar la propuesta',
        data: { exists: false, proposal: null },
      };
    }
  }

  async acceptProposalAndCreateJob(proposalId: number) {
    console.log(
      '🔍 DEBUG acceptProposalAndCreateJob - proposalId:',
      proposalId,
    );
    try {
      // 1. Obtener la propuesta
      const proposal = await this.prisma.jobProposal.findUnique({
        where: { id: proposalId },
        include: {
          message: true,
        },
      });

      console.log(
        '🔍 DEBUG proposal found:',
        proposal ? 'SÍ' : 'NO',
        'status:',
        proposal?.status,
      );

      if (!proposal) {
        return {
          status: 'error',
          message: 'Propuesta no encontrada',
          data: null,
        };
      }

      if (proposal.status !== 'active') {
        return {
          status: 'error',
          message: 'La propuesta ya no está activa',
          data: null,
        };
      }

      // 2. Determinar quién es el profesional (issuer o receiver)
      // Obtener información de los usuarios para identificar al profesional
      // Ambos usuarios en paralelo (no dependen entre sí)
      const [issuerUser, receiverUser] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: proposal.issuer_id },
          select: { type_user: true },
        }),
        this.prisma.user.findUnique({
          where: { id: proposal.receiver_id },
          select: { type_user: true },
        }),
      ]);

      console.log('🔍 DEBUG issuerUser type:', issuerUser?.type_user);
      console.log('🔍 DEBUG receiverUser type:', receiverUser?.type_user);

      // El profesional es quien tiene type_user = 'worker'
      let professionalId: number;
      if (issuerUser?.type_user === 'worker') {
        professionalId = proposal.issuer_id;
      } else if (receiverUser?.type_user === 'worker') {
        professionalId = proposal.receiver_id;
      } else {
        // Si ninguno es worker, usar issuer_id por defecto
        professionalId = proposal.issuer_id;
      }

      console.log('🔍 DEBUG assigned_professional_id será:', professionalId);

      // 3. Crear el trabajo heredando datos de la propuesta
      const newJob = await this.prisma.job.create({
        data: {
          id_user: proposal.user_id, // Cliente que publicó el trabajo original
          issuer_id: proposal.issuer_id,
          receiver_id: proposal.receiver_id,
          title: proposal.title,
          description: proposal.description || '',
          category: 'general', // Puedes ajustar esto según tu lógica
          budget: {
            min: proposal.price_total || 0,
            max: proposal.price_total || 0,
          },
          price: proposal.price_total?.toString() || '0',
          location: proposal.location_address || '',
          location_lat: proposal.location_lat || 0,
          location_lng: proposal.location_lng || 0,
          location_address: proposal.location_address || '',
          status: 'accepted', // Estado inicial del trabajo
          urgency: 'normal',
          professions: {},
          images: proposal.images || {},
          // Trabajo privado asignado al profesional
          is_private: true,
          assigned_professional_id: professionalId,
        },
      });

      console.log(
        '✅ Trabajo creado con assigned_professional_id:',
        professionalId,
      );

      // 3. Actualizar el estado de la propuesta a 'accepted'
      const updatedProposal = await this.prisma.jobProposal.update({
        where: { id: proposalId },
        data: {
          status: 'accepted',
          updated_at: new Date(),
        },
        include: {
          message: {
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
          },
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

      console.log('✅ Propuesta aceptada y trabajo creado:', {
        proposalId,
        jobId: newJob.id,
      });

      return {
        status: 'success',
        message: 'Propuesta aceptada y trabajo creado exitosamente',
        data: {
          proposal: updatedProposal,
          job: newJob,
        },
      };
    } catch (error) {
      console.error('Error accepting proposal and creating job:', error);
      return {
        status: 'error',
        message: 'Error al aceptar la propuesta',
        data: null,
      };
    }
  }

  async markProposalAsRead(proposalId: number, userId: number) {
    try {
      const proposal = await this.prisma.jobProposal.findUnique({
        where: { id: proposalId },
        select: { message_id: true, receiver_id: true, issuer_id: true },
      });

      if (!proposal) {
        return {
          status: 'error',
          message: 'Propuesta no encontrada',
          data: null,
        };
      }

      // Solo marcar como leído si el usuario es el receptor del mensaje
      // (quien recibe la propuesta)
      const isReceiver = proposal.receiver_id === userId;

      if (!isReceiver) {
        // Si no es el receptor, no necesita marcar como leído
        return {
          status: 'success',
          message: 'No es necesario marcar como leído',
          data: null,
        };
      }

      // Marcar el mensaje como leído
      await this.prisma.message.update({
        where: { id: proposal.message_id },
        data: {
          is_read: true,
          read_at: new Date(),
          message_status: 'read',
        },
      });

      return {
        status: 'success',
        message: 'Propuesta marcada como leída',
        data: null,
      };
    } catch (error) {
      console.error('Error al marcar propuesta como leída:', error);
      return {
        status: 'error',
        message: 'Error al marcar propuesta como leída',
        data: null,
      };
    }
  }
}
