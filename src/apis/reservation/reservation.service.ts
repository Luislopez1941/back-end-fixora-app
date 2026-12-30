import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import {
  CatalogItemType,
  NotificationType,
  Prisma,
  ReservationStatus,
  SaleStatus,
  WalletBucket,
  WalletTransactionKind,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleMapsService } from '../google-maps/google-maps.service';
import { NotificationService } from '../notification/notification.service';
import { SocketGateway } from '../socket/socket.gateway';
import { JobQueueService } from '../../common/jobs/job-queue.service';
import { NOTIFICATION_DELIVERY_JOB } from '../socket/notification-delivery.job';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { CreateSaleDto } from './dto/create-sale.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { ReportAttendanceDto } from './dto/report-attendance.dto';
import {
  canReportAttendance,
  getServiceWindow,
  isAppointmentInWorkflow,
  isWorkflowAction,
  parseAttendanceSnapshot,
} from './utils/reservation-attendance.util';
import { WalletService } from '../wallet/wallet.service';
import { PromotionsService } from '../promotions/promotions.service';
import { LoyaltyEngineService } from '../loyalty-program/loyalty-engine.service';

/** Descuento (centavos) guardado en la reserva por una promoción o un cupón: payment_snapshot.discount.amount_cents */
function reservationDiscountCents(paymentSnapshot: unknown): number {
  const discount = ((paymentSnapshot ?? {}) as Record<string, any>).discount;
  const cents = Number(discount?.amount_cents);
  return Number.isInteger(cents) && cents > 0 ? cents : 0;
}

/** Citas ya iniciadas que siguen abiertas: se quedan en Próximas aunque su hora haya pasado */
const STARTED_STATUSES: ReservationStatus[] = [
  ReservationStatus.in_progress,
  ReservationStatus.finished_work,
  ReservationStatus.completed_work,
];

@Injectable()
export class ReservationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly googleMapsService: GoogleMapsService,
    private readonly notificationService: NotificationService,
    private readonly socketGateway: SocketGateway,
    private readonly walletService: WalletService,
    private readonly promotionsService: PromotionsService,
    private readonly loyaltyEngine: LoyaltyEngineService,
    private readonly jobs: JobQueueService,
  ) {}

  private readonly reservationUserSelect = {
    id: true,
    first_name: true,
    first_surname: true,
    email: true,
    phone: true,
    profilePhoto: true,
    location_address: true,
    location_lat: true,
    location_lng: true,
    location_street: true,
    location_colony: true,
    location_city: true,
    location_state: true,
    location_postal_code: true,
    location_country: true,
    work_location: true,
    work_location_status: true,
  } as const;

  private extractCurrencyFromPaymentCode(code: string): string | null {
    const normalized = (code || '').trim().toLowerCase();
    const parts = normalized.split('_');
    if (parts.length < 2) return null;
    const maybeCurrency = parts[parts.length - 1]?.toUpperCase();
    if (!maybeCurrency || maybeCurrency.length < 3 || maybeCurrency.length > 8)
      return null;
    return maybeCurrency;
  }

  private parsePaymentMethodMeta(
    paymentMethodType?: {
      id: number;
      code: string;
      name: string;
    } | null,
  ) {
    if (!paymentMethodType) return null;
    const code = (paymentMethodType.code || '').trim().toLowerCase();
    const [rawMethod, rawCurrency] = code.split('_');
    const normalizedMethod = rawMethod ?? null;

    return {
      ...paymentMethodType,
      method: normalizedMethod,
      currency: rawCurrency ? rawCurrency.toUpperCase() : null,
    };
  }

  private decorateReservationPaymentMeta<
    T extends {
      paymentMethodType?: { id: number; code: string; name: string } | null;
      [key: string]: any;
    },
  >(reservation: T) {
    return {
      ...reservation,
      paymentMethodType: this.parsePaymentMethodMeta(
        reservation.paymentMethodType ?? null,
      ),
    };
  }

  private parseServiceLocationSnapshot(raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;
    const latitude =
      typeof record.latitude === 'number'
        ? record.latitude
        : Number(record.latitude);
    const longitude =
      typeof record.longitude === 'number'
        ? record.longitude
        : Number(record.longitude);

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return null;
    }

    return {
      latitude,
      longitude,
      address:
        typeof record.address === 'string' ? record.address.trim() : undefined,
      note: typeof record.note === 'string' ? record.note.trim() : undefined,
    };
  }

  private parseWorkLocation(raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;
    const latitude =
      typeof record.latitude === 'number'
        ? record.latitude
        : Number(record.latitude);
    const longitude =
      typeof record.longitude === 'number'
        ? record.longitude
        : Number(record.longitude);

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return null;
    }

    return {
      note: typeof record.note === 'string' ? record.note.trim() : undefined,
      latitude,
      longitude,
    };
  }

  private buildUserAddress(user: {
    location_address?: string | null;
    location_street?: string | null;
    location_colony?: string | null;
    location_city?: string | null;
    location_state?: string | null;
    location_postal_code?: string | null;
    location_country?: string | null;
  }): string | null {
    if (user.location_address?.trim()) {
      return user.location_address.trim();
    }

    const parts = [
      user.location_street,
      user.location_colony,
      user.location_city,
      user.location_state,
      user.location_postal_code,
      user.location_country,
    ]
      .map((part) => (typeof part === 'string' ? part.trim() : ''))
      .filter((part) => part.length > 0);

    return parts.length > 0 ? parts.join(', ') : null;
  }

  private resolveServiceLocation(reservation: {
    service_delivery_mode?: string | null;
    service_location_snapshot?: unknown;
    issuer: {
      location_address?: string | null;
      location_lat?: number | null;
      location_lng?: number | null;
      location_street?: string | null;
      location_colony?: string | null;
      location_city?: string | null;
      location_state?: string | null;
      location_postal_code?: string | null;
      location_country?: string | null;
    };
    receiver: {
      location_address?: string | null;
      location_lat?: number | null;
      location_lng?: number | null;
      location_street?: string | null;
      location_colony?: string | null;
      location_city?: string | null;
      location_state?: string | null;
      location_postal_code?: string | null;
      location_country?: string | null;
      work_location?: unknown;
      work_location_status?: boolean | null;
    };
  }) {
    const mode =
      reservation.service_delivery_mode === 'home'
        ? 'home'
        : reservation.service_delivery_mode === 'on_site'
          ? 'on_site'
          : null;

    const bookingSnapshot = this.parseServiceLocationSnapshot(
      reservation.service_location_snapshot,
    );

    if (
      mode === 'home' &&
      bookingSnapshot?.latitude != null &&
      bookingSnapshot?.longitude != null
    ) {
      return {
        mode,
        label: 'A domicilio',
        address: bookingSnapshot.address || null,
        latitude: bookingSnapshot.latitude,
        longitude: bookingSnapshot.longitude,
        note: bookingSnapshot.note || null,
        source: 'booking_snapshot',
      };
    }

    if (mode === 'on_site') {
      const professional = reservation.receiver;
      const workLocation = this.parseWorkLocation(professional.work_location);

      if (
        professional.work_location_status &&
        workLocation?.latitude != null &&
        workLocation?.longitude != null
      ) {
        return {
          mode,
          label: 'En sitio',
          address:
            workLocation.note || this.buildUserAddress(professional) || null,
          latitude: workLocation.latitude,
          longitude: workLocation.longitude,
          note: workLocation.note || null,
          source: 'work_location',
        };
      }

      if (
        professional.location_lat != null &&
        professional.location_lng != null
      ) {
        return {
          mode,
          label: 'En sitio',
          address: this.buildUserAddress(professional),
          latitude: professional.location_lat,
          longitude: professional.location_lng,
          note: null,
          source: 'profile_location',
        };
      }
    }

    if (mode === 'home') {
      const client = reservation.issuer;

      if (client.location_lat != null && client.location_lng != null) {
        return {
          mode,
          label: 'A domicilio',
          address: this.buildUserAddress(client),
          latitude: client.location_lat,
          longitude: client.location_lng,
          note: null,
          source: 'profile_location',
        };
      }
    }

    return {
      mode,
      label:
        mode === 'home'
          ? 'A domicilio'
          : mode === 'on_site'
            ? 'En sitio'
            : 'Por definir',
      address: null,
      latitude: null,
      longitude: null,
      note: null,
      source: null,
    };
  }

  private decorateReservationAttendance<
    T extends {
      date: Date;
      start_time: string;
      end_time: string;
      status: ReservationStatus | string;
      attendance_snapshot?: unknown;
    },
  >(reservation: T) {
    const attendance = parseAttendanceSnapshot(reservation.attendance_snapshot);
    const serviceWindow = getServiceWindow(
      reservation.date,
      reservation.start_time,
      reservation.end_time,
    );

    return {
      attendance,
      service_window: serviceWindow,
      can_report_attendance: canReportAttendance(
        String(reservation.status),
        serviceWindow,
      ),
      is_in_workflow: isAppointmentInWorkflow(String(reservation.status)),
    };
  }

  private decorateReservationListItem<
    T extends {
      date: Date;
      start_time: string;
      end_time: string;
      status: ReservationStatus | string;
      attendance_snapshot?: unknown;
      service_delivery_mode?: string | null;
      service_location_snapshot?: unknown;
      issuer: Parameters<
        ReservationService['resolveServiceLocation']
      >[0]['issuer'];
      receiver: Parameters<
        ReservationService['resolveServiceLocation']
      >[0]['receiver'];
      paymentMethodType?: { id: number; code: string; name: string } | null;
      workExtraItems?: Array<{
        id: number;
        title: string;
        description: string | null;
        unit_price: Prisma.Decimal;
        quantity: Prisma.Decimal;
        currency: string;
        photo_url: string | null;
        purchased_by: string;
      }>;
    },
  >(reservation: T) {
    const extras = reservation.workExtraItems ?? [];
    const clientPayTotal = extras
      .filter((item) => item.purchased_by === 'client')
      .reduce(
        (sum, item) => sum + Number(item.unit_price) * Number(item.quantity),
        0,
      );

    return {
      ...this.decorateReservationPaymentMeta(reservation),
      ...this.decorateReservationAttendance(reservation),
      service_location: this.resolveServiceLocation(reservation),
      extra_items: extras.map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        unit_price: Number(item.unit_price),
        quantity: Number(item.quantity),
        line_total: Number(
          (Number(item.unit_price) * Number(item.quantity)).toFixed(2),
        ),
        currency: item.currency,
        photo_url: item.photo_url,
        purchased_by: item.purchased_by,
        purchased_by_label:
          item.purchased_by === 'provider'
            ? 'Lo compra el profesional'
            : 'Lo paga el cliente',
      })),
      extra_items_summary: {
        count: extras.length,
        client_pay_total: Number(clientPayTotal.toFixed(2)),
      },
    };
  }

  private decorateReservationDetail<
    T extends {
      date: Date;
      start_time: string;
      end_time: string;
      status: ReservationStatus | string;
      attendance_snapshot?: unknown;
      service_delivery_mode?: string | null;
      service_location_snapshot?: unknown;
      issuer: Parameters<
        ReservationService['resolveServiceLocation']
      >[0]['issuer'];
      receiver: Parameters<
        ReservationService['resolveServiceLocation']
      >[0]['receiver'];
      paymentMethodType?: { id: number; code: string; name: string } | null;
    },
  >(reservation: T) {
    const serviceLocation = this.resolveServiceLocation(reservation);
    const hasCoordinates =
      serviceLocation.latitude != null && serviceLocation.longitude != null;

    return {
      ...this.decorateReservationListItem(reservation),
      service_location: {
        ...serviceLocation,
        map_image_url: hasCoordinates
          ? this.googleMapsService.buildStaticMapUrl(
              serviceLocation.latitude!,
              serviceLocation.longitude!,
            )
          : null,
        maps_open_url: hasCoordinates
          ? this.googleMapsService.buildGoogleMapsOpenUrl(
              serviceLocation.latitude!,
              serviceLocation.longitude!,
            )
          : null,
      },
    };
  }

  async create(createReservationDto: CreateReservationDto) {
    try {
      // Validar que los usuarios existan
      const issuer = await this.prisma.user.findUnique({
        where: { id: createReservationDto.issuer_id },
      });

      if (!issuer) {
        throw new NotFoundException(
          `Usuario con ID ${createReservationDto.issuer_id} no encontrado`,
        );
      }

      const receiver = await this.prisma.user.findUnique({
        where: { id: createReservationDto.receiver_id },
      });

      if (!receiver) {
        throw new NotFoundException(
          `Usuario con ID ${createReservationDto.receiver_id} no encontrado`,
        );
      }

      // Validar que el receiver tenga el calendario habilitado
      if (!receiver.calendar_enabled) {
        throw new BadRequestException(
          'El trabajador no tiene el calendario habilitado para recibir reservaciones',
        );
      }

      // Validar que no sea el mismo usuario
      if (createReservationDto.issuer_id === createReservationDto.receiver_id) {
        throw new BadRequestException(
          'No puedes hacer una reservación contigo mismo',
        );
      }

      // Convertir la fecha string a DateTime
      const reservationDate = new Date(createReservationDto.date);

      // Validar que la fecha no sea en el pasado
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      if (reservationDate < now) {
        throw new BadRequestException(
          'No puedes hacer una reservación en una fecha pasada',
        );
      }

      // Validar formato de horas (HH:MM)
      const timeRegex = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/;
      if (
        !timeRegex.test(createReservationDto.start_time) ||
        !timeRegex.test(createReservationDto.end_time)
      ) {
        throw new BadRequestException(
          'El formato de las horas debe ser HH:MM (ej: 09:00)',
        );
      }

      // Validar que la hora de fin sea mayor que la de inicio
      const [startHour, startMinute] = createReservationDto.start_time
        .split(':')
        .map(Number);
      const [endHour, endMinute] = createReservationDto.end_time
        .split(':')
        .map(Number);

      const startTimeMinutes = startHour * 60 + startMinute;
      const endTimeMinutes = endHour * 60 + endMinute;

      if (endTimeMinutes <= startTimeMinutes) {
        throw new BadRequestException(
          'La hora de fin debe ser mayor que la hora de inicio',
        );
      }

      if (createReservationDto.personnel_id) {
        const personnel = await this.prisma.personnel.findUnique({
          where: { id: createReservationDto.personnel_id },
        });
        if (!personnel) {
          throw new NotFoundException(
            `Personal con ID ${createReservationDto.personnel_id} no encontrado`,
          );
        }
      }

      let catalogItemSnapshot: Prisma.InputJsonValue | undefined =
        createReservationDto.selected_item_snapshot != null
          ? (createReservationDto.selected_item_snapshot as Prisma.InputJsonValue)
          : undefined;

      if (createReservationDto.catalog_item_id) {
        const catalogItem = await this.prisma.catalogItem.findUnique({
          where: { id: createReservationDto.catalog_item_id },
          select: {
            id: true,
            title: true,
            base_price: true,
            currency: true,
            item_type: true,
          },
        });
        if (!catalogItem) {
          throw new NotFoundException(
            `Ítem de catálogo con ID ${createReservationDto.catalog_item_id} no encontrado`,
          );
        }

        if (catalogItemSnapshot == null) {
          catalogItemSnapshot = {
            id: catalogItem.id,
            name: catalogItem.title,
            price:
              catalogItem.base_price != null
                ? Number(catalogItem.base_price)
                : null,
            currency: catalogItem.currency,
            item_type: catalogItem.item_type,
          };
        }
      }

      let paymentSnapshot: Prisma.InputJsonValue | undefined =
        createReservationDto.payment_snapshot != null
          ? (createReservationDto.payment_snapshot as Prisma.InputJsonValue)
          : undefined;

      if (createReservationDto.payment_method_type_id) {
        const paymentType = await this.prisma.paymentMethodType.findUnique({
          where: { id: createReservationDto.payment_method_type_id },
          select: { id: true, code: true, name: true, is_active: true },
        });
        if (!paymentType) {
          throw new NotFoundException(
            `Tipo de pago con ID ${createReservationDto.payment_method_type_id} no encontrado`,
          );
        }
        if (!paymentType.is_active) {
          throw new BadRequestException('El tipo de pago está inactivo');
        }

        const currencyFromMethod = this.extractCurrencyFromPaymentCode(
          paymentType.code,
        );
        const effectivePaymentCurrency =
          currencyFromMethod ?? createReservationDto.payment_currency ?? null;

        if (paymentSnapshot == null) {
          paymentSnapshot = {
            method_id: paymentType.id,
            method_code: paymentType.code,
            method_name: paymentType.name,
            currency: effectivePaymentCurrency,
          };
        }

        createReservationDto.payment_currency =
          effectivePaymentCurrency ?? undefined;
      }

      const deliveryMode = (
        createReservationDto.service_delivery_mode || ''
      ).trim();
      let serviceLocationSnapshot: Prisma.InputJsonValue | undefined;

      if (deliveryMode === 'home') {
        const snap = createReservationDto.service_location_snapshot;
        if (
          !snap ||
          typeof snap.latitude !== 'number' ||
          typeof snap.longitude !== 'number' ||
          Number.isNaN(snap.latitude) ||
          Number.isNaN(snap.longitude)
        ) {
          throw new BadRequestException(
            'Para citas a domicilio debes indicar la ubicación en el mapa',
          );
        }

        let address = snap.address?.trim() || undefined;
        if (!address) {
          try {
            address = await this.googleMapsService.reverseGeocode(
              snap.latitude,
              snap.longitude,
            );
          } catch {
            address = undefined;
          }
        }

        serviceLocationSnapshot = {
          latitude: snap.latitude,
          longitude: snap.longitude,
          address: address || null,
          note: snap.note?.trim() || null,
        };
      }

      // Crear la reservación. En la misma transacción se resuelve el descuento (cupón o la promoción vigente más
      // favorable, sin acumular) y se cuenta su uso, para que un cupón con límite no se use de más.
      const courtesy =
        ((paymentSnapshot ?? {}) as Record<string, unknown>).courtesy === true;
      // Reglas del profesional y "quién paga" se leen antes (si sus tablas aún no existen, valores por defecto)
      const discountContext = await this.promotionsService.loadDiscountContext(
        createReservationDto.receiver_id,
        createReservationDto.coupon_code,
      );
      // Canje de puntos: saldo del cliente con este profesional (vence antes lo que corresponda)
      if ((createReservationDto.redeem_points ?? 0) > 0) {
        const points = await this.loyaltyEngine.getClientPoints(
          createReservationDto.issuer_id,
          createReservationDto.receiver_id,
        );
        discountContext.loyalty = {
          balance: points.data.points,
          point_value_cents: points.data.point_value_cents,
          min_points_to_redeem: points.data.min_points_to_redeem,
          max_redeem_percent: points.data.max_redeem_percent,
        };
      }
      const reservation = await this.prisma.$transaction(async (tx) => {
        const discount = await this.promotionsService.reserveDiscountInTx(
          tx,
          {
            professionalId: createReservationDto.receiver_id,
            catalogItemId: createReservationDto.catalog_item_id,
            clientId: createReservationDto.issuer_id,
            couponCode: createReservationDto.coupon_code?.trim() || null,
            courtesy,
            redeemPoints: createReservationDto.redeem_points ?? null,
          },
          discountContext,
        );
        if (discount) {
          // Queda guardado para auditoría y para el precio de la venta al completar
          paymentSnapshot = {
            ...((paymentSnapshot ?? {}) as Record<string, unknown>),
            discount,
          } as Prisma.InputJsonValue;
        }
        const created = await tx.reservation.create({
          data: {
            issuer_id: createReservationDto.issuer_id,
            receiver_id: createReservationDto.receiver_id,
            personnel_id: createReservationDto.personnel_id,
            catalog_item_id: createReservationDto.catalog_item_id,
            selected_item_snapshot: catalogItemSnapshot,
            payment_method_type_id: createReservationDto.payment_method_type_id,
            payment_currency: createReservationDto.payment_currency ?? null,
            payment_snapshot: paymentSnapshot,
            date: reservationDate,
            start_time: createReservationDto.start_time,
            end_time: createReservationDto.end_time,
            service_delivery_mode: createReservationDto.service_delivery_mode,
            service_location_snapshot: serviceLocationSnapshot,
            notes: createReservationDto.notes,
            status: 'pending',
          },
          include: {
            issuer: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                email: true,
                phone: true,
              },
            },
            receiver: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                email: true,
                phone: true,
              },
            },
            personnel: {
              select: {
                id: true,
                full_name: true,
                role: true,
                phone: true,
              },
            },
            catalogItem: {
              select: {
                id: true,
                title: true,
                item_type: true,
                base_price: true,
                currency: true,
              },
            },
            paymentMethodType: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
          },
        });
        await this.promotionsService.recordRedemptionInTx(
          tx,
          discount,
          createReservationDto.issuer_id,
          created.id,
        );
        // Puntos canjeados: salen del monedero del cliente en la misma transacción (sin quedar negativo)
        if (discount?.points_used) {
          await this.walletService.applyMoveInTx(tx, {
            userId: createReservationDto.issuer_id,
            amountCents: -discount.points_used,
            bucket: WalletBucket.points,
            scopeUserId: createReservationDto.receiver_id,
            kind: WalletTransactionKind.spend,
            reason: `Canje de ${discount.points_used} puntos en tu cita`,
            idempotencyKey: `loyalty_redeem:${created.id}`,
            referenceType: 'reservation',
            referenceId: created.id,
          });
        }
        return created;
      });

      // Notificar al profesional (receiver) sobre la nueva reserva
      try {
        const issuerName =
          [issuer.first_name, issuer.first_surname].filter(Boolean).join(' ') ||
          'Un cliente';

        await this.jobs.enqueue(NOTIFICATION_DELIVERY_JOB, {
          realtime: true,
          notification: {
            user_id: createReservationDto.receiver_id,
            from_user_id: createReservationDto.issuer_id,
            type: NotificationType.reservation_created,
            title: 'Nueva reserva',
            message: `${issuerName} ha reservado una cita contigo.`,
            metadata: {
              reservation_id: reservation.id,
              date: reservation.date,
              start_time: reservation.start_time,
              end_time: reservation.end_time,
            },
          },
        });
      } catch (notificationError) {
        console.error(
          '⚠️ Error al crear notificación de reserva:',
          notificationError,
        );
        // No fallar la reserva si la notificación falla
      }

      return {
        status: 'success',
        message: 'Reservación creada exitosamente',
        data: this.decorateReservationPaymentMeta(reservation),
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      console.error('Error en create reservation:', error);
      console.error('Error details:', JSON.stringify(error, null, 2));
      throw new BadRequestException(
        `Error al crear la reservación: ${error.message || 'Error desconocido'}`,
      );
    }
  }

  async findByUserId(userId: number) {
    try {
      // Validar el usuario y traer sus citas a la vez (una sola espera)
      const [, reservations] = await Promise.all([
        this.assertUserExists(userId),
        this.fetchUserReservations(userId),
      ]);
      return this.buildReservationListResponse(
        reservations,
        'Reservaciones obtenidas exitosamente',
      );
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      console.error('Error en findByUserId reservation:', error);
      throw new BadRequestException('Error al obtener las reservaciones');
    }
  }

  /**
   * Horas ocupadas de un profesional para la app de clientes: SOLO fecha, inicio, fin y estado de las citas activas
   * (sin nombres, teléfonos ni direcciones de otros clientes). Por defecto desde hoy y 60 días adelante.
   */
  async findBusySlots(professionalId: number, from?: string, to?: string) {
    const start =
      from && !Number.isNaN(Date.parse(from))
        ? new Date(from)
        : new Date(new Date().setHours(0, 0, 0, 0));
    const end =
      to && !Number.isNaN(Date.parse(to))
        ? new Date(to)
        : new Date(start.getTime() + 60 * 86_400_000);
    end.setHours(23, 59, 59, 999);
    const rows = await this.prisma.reservation.findMany({
      where: {
        receiver_id: professionalId,
        date: { gte: new Date(start.getTime() - 86_400_000), lte: end },
        status: {
          notIn: [ReservationStatus.cancelled, ReservationStatus.rejected],
        },
      },
      select: { date: true, start_time: true, end_time: true, status: true },
      orderBy: [{ date: 'asc' }, { start_time: 'asc' }],
    });
    return { status: 'success', data: rows };
  }

  async findUpcomingByUserId(userId: number) {
    try {
      const now = new Date();
      // Validar el usuario y traer sus citas a la vez (una sola espera)
      // La base ya descarta las citas pasadas (con un día de margen por la zona horaria); el filtro fino por hora
      // se hace abajo. Las iniciadas se traen siempre aunque su fecha ya haya pasado.
      const dateFloor = new Date(this.startOfToday().getTime() - 86_400_000);
      const [, reservations] = await Promise.all([
        this.assertUserExists(userId),
        this.fetchUserReservations(
          userId,
          {
            OR: [
              { status: { in: STARTED_STATUSES } },
              {
                status: {
                  in: [ReservationStatus.pending, ReservationStatus.confirmed],
                },
                date: { gte: dateFloor },
              },
            ],
          },
          [{ date: 'asc' }, { start_time: 'asc' }],
        ),
      ]);

      // Próximas: las que no han pasado (fecha futura o hoy con hora futura) y las que ya se iniciaron y siguen
      // abiertas (en curso o terminando), aunque su hora ya haya pasado: al dar "Iniciar" no deben irse al Historial
      const upcomingReservations = reservations.filter((res) => {
        if (STARTED_STATUSES.includes(res.status as ReservationStatus))
          return true;
        const appointmentDate = new Date(res.date);
        const [hours, minutes] = (res.start_time || '00:00')
          .split(':')
          .map(Number);
        appointmentDate.setHours(hours, minutes, 0, 0);
        return appointmentDate >= now;
      });

      return this.buildReservationListResponse(
        upcomingReservations,
        'Citas próximas obtenidas exitosamente',
        'upcoming',
      );
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      console.error('Error en findUpcomingByUserId reservation:', error);
      throw new BadRequestException('Error al obtener las citas próximas');
    }
  }

  async findHistoryByUserId(
    userId: number,
    options: { limit?: number; page?: number } = {},
  ) {
    try {
      const now = new Date();
      // Historial paginado: más recientes primero. Sin límite, un usuario con años de citas cargaba todo.
      const limit = Math.min(Math.max(Number(options.limit) || 100, 1), 500);
      const page = Math.max(Number(options.page) || 1, 1);
      // Citas activas cuya fecha ya pasó (con un día de margen; la hora exacta se revisa abajo)
      const dateCeil = new Date(this.startOfToday().getTime() + 86_400_000);
      // Validar el usuario y traer sus citas a la vez (una sola espera)
      const [, reservations] = await Promise.all([
        this.assertUserExists(userId),
        this.fetchUserReservations(
          userId,
          {
            OR: [
              {
                status: {
                  in: [
                    ReservationStatus.completed,
                    ReservationStatus.cancelled,
                    ReservationStatus.rejected,
                    ReservationStatus.no_show,
                    ReservationStatus.service_failed,
                  ],
                },
              },
              {
                status: {
                  in: [ReservationStatus.pending, ReservationStatus.confirmed],
                },
                date: { lt: dateCeil },
              },
            ],
          },
          [{ date: 'desc' }, { id: 'desc' }],
          { take: limit, skip: (page - 1) * limit },
        ),
      ]);

      // Filtrar citas que ya pasaron (estados finales O citas activas que ya pasaron su hora)
      const historyReservations = reservations.filter((res) => {
        const status = res.status as ReservationStatus;

        // Si ya está en estado final, incluir siempre
        if (
          status === ReservationStatus.completed ||
          status === ReservationStatus.cancelled ||
          status === ReservationStatus.rejected ||
          status === ReservationStatus.no_show ||
          status === ReservationStatus.service_failed
        ) {
          return true;
        }

        // Una cita iniciada sigue en Próximas hasta completarse
        if (STARTED_STATUSES.includes(status)) return false;

        // Si está en estado activo, solo incluir si ya pasó la hora
        const appointmentDate = new Date(res.date);
        const [hours, minutes] = (res.start_time || '00:00')
          .split(':')
          .map(Number);
        appointmentDate.setHours(hours, minutes, 0, 0);
        return appointmentDate < now;
      });

      // hasMore: la página vino llena, así que puede haber citas más antiguas (la app pide la siguiente página)
      return {
        ...this.buildReservationListResponse(
          historyReservations,
          'Historial de citas obtenido exitosamente',
          'history',
        ),
        page,
        limit,
        hasMore: reservations.length === limit,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      console.error('Error en findHistoryByUserId reservation:', error);
      throw new BadRequestException('Error al obtener el historial de citas');
    }
  }

  private startOfToday(): Date {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }

  private async assertUserExists(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException(`Usuario con ID ${userId} no encontrado`);
    }
  }

  private async fetchUserReservations(
    userId: number,
    extraWhere: Prisma.ReservationWhereInput = {},
    orderBy:
      | Prisma.ReservationOrderByWithRelationInput
      | Prisma.ReservationOrderByWithRelationInput[] = { date: 'desc' },
    paging: { take?: number; skip?: number } = {},
  ) {
    return this.prisma.reservation.findMany({
      ...paging,
      where: {
        AND: [
          {
            OR: [{ issuer_id: userId }, { receiver_id: userId }],
          },
          extraWhere,
        ],
      },
      include: this.reservationListInclude,
      orderBy,
    });
  }

  private readonly reservationListInclude: Prisma.ReservationInclude = {
    issuer: {
      select: this.reservationUserSelect,
    },
    receiver: {
      select: this.reservationUserSelect,
    },
    catalogItem: {
      select: {
        id: true,
        title: true,
        item_type: true,
        base_price: true,
        currency: true,
      },
    },
    paymentMethodType: {
      select: {
        id: true,
        code: true,
        name: true,
      },
    },
    workExtraItems: {
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
    },
  };

  private buildReservationListResponse(
    reservations: Awaited<
      ReturnType<ReservationService['fetchUserReservations']>
    >,
    message: string,
    scope?: 'upcoming' | 'history',
  ) {
    return {
      status: 'success',
      message,
      scope: scope ?? 'all',
      data: reservations.map((row) => this.decorateReservationListItem(row)),
      count: reservations.length,
    };
  }

  async findByTypeAndId(type: string, id: number) {
    try {
      const normalizedType = type?.trim().toLowerCase();
      const isUserType = normalizedType === 'user';
      const isCompanyType = normalizedType === 'company';
      const isBranchType =
        normalizedType === 'company_branch' ||
        normalizedType === 'company-branch';

      if (!isUserType && !isCompanyType && !isBranchType) {
        throw new BadRequestException(
          'Tipo invalido. Usa `user`, `company` o `company_branch`',
        );
      }

      if (isUserType) {
        return this.findByUserId(id);
      }

      if (isCompanyType) {
        const company = await this.prisma.company.findUnique({
          where: { id },
        });

        if (!company) {
          throw new NotFoundException(`Empresa con ID ${id} no encontrada`);
        }

        const reservations = await this.prisma.reservation.findMany({
          where: {
            OR: [
              {
                issuer: {
                  companyMemberships: {
                    some: {
                      company_id: id,
                      is_active: true,
                    },
                  },
                },
              },
              {
                receiver: {
                  companyMemberships: {
                    some: {
                      company_id: id,
                      is_active: true,
                    },
                  },
                },
              },
            ],
          },
          include: {
            issuer: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                email: true,
                phone: true,
                profilePhoto: true,
              },
            },
            receiver: {
              select: {
                id: true,
                first_name: true,
                first_surname: true,
                email: true,
                phone: true,
                profilePhoto: true,
              },
            },
            catalogItem: {
              select: {
                id: true,
                title: true,
                item_type: true,
                base_price: true,
                currency: true,
              },
            },
            paymentMethodType: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
          },
          orderBy: {
            date: 'desc',
          },
        });

        return {
          status: 'success',
          message: 'Reservaciones obtenidas exitosamente',
          type: 'company',
          data: reservations.map((row) =>
            this.decorateReservationPaymentMeta(row),
          ),
          count: reservations.length,
        };
      }

      // Validar que la sucursal exista
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id },
      });

      if (!branch) {
        throw new NotFoundException(`Sucursal con ID ${id} no encontrada`);
      }

      // Reservaciones donde issuer o receiver pertenece a la sucursal
      const reservations = await this.prisma.reservation.findMany({
        where: {
          OR: [
            {
              issuer: {
                companyMemberships: {
                  some: {
                    branch_id: id,
                    is_active: true,
                  },
                },
              },
            },
            {
              receiver: {
                companyMemberships: {
                  some: {
                    branch_id: id,
                    is_active: true,
                  },
                },
              },
            },
          ],
        },
        include: {
          issuer: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              phone: true,
              profilePhoto: true,
            },
          },
          receiver: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              phone: true,
              profilePhoto: true,
            },
          },
          catalogItem: {
            select: {
              id: true,
              title: true,
              item_type: true,
              base_price: true,
              currency: true,
            },
          },
          paymentMethodType: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
        orderBy: {
          date: 'desc',
        },
      });

      return {
        status: 'success',
        message: 'Reservaciones obtenidas exitosamente',
        type: 'company_branch',
        data: reservations.map((row) =>
          this.decorateReservationPaymentMeta(row),
        ),
        count: reservations.length,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      console.error('Error en findByTypeAndId reservation:', error);
      throw new BadRequestException('Error al obtener las reservaciones');
    }
  }

  findAll() {
    return `This action returns all reservation`;
  }

  async reportAttendance(
    reservationId: number,
    reporterUserId: number,
    dto: ReportAttendanceDto,
  ) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        issuer: { select: { id: true, first_name: true, first_surname: true } },
        receiver: {
          select: { id: true, first_name: true, first_surname: true },
        },
        catalogItem: {
          select: { id: true, title: true, base_price: true, currency: true },
        },
        paymentMethodType: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException(
        `Reservación con ID ${reservationId} no encontrada`,
      );
    }

    const isClient = reporterUserId === reservation.issuer_id;
    const isProvider = reporterUserId === reservation.receiver_id;

    if (dto.actor === 'client' && !isClient) {
      throw new BadRequestException(
        'Solo el cliente puede reportar como client',
      );
    }
    if (dto.actor === 'provider' && !isProvider) {
      throw new BadRequestException(
        'Solo el profesional puede reportar como provider',
      );
    }

    const clientActions = [
      'arrived',
      'delayed',
      'not_attending',
      'mark_payment_sent',
    ] as const;
    const providerActions = [
      'checked_in',
      'delayed',
      'en_route',
      'complete_service',
    ] as const;

    if (
      dto.actor === 'client' &&
      !clientActions.includes(dto.action as (typeof clientActions)[number])
    ) {
      throw new BadRequestException('Acción no válida para el cliente');
    }

    if (
      dto.actor === 'provider' &&
      !providerActions.includes(dto.action as (typeof providerActions)[number])
    ) {
      throw new BadRequestException('Acción no válida para el profesional');
    }

    if (dto.action === 'delayed' && dto.delay_minutes == null) {
      throw new BadRequestException('Indica los minutos de retraso');
    }

    const serviceWindow = getServiceWindow(
      reservation.date,
      reservation.start_time,
      reservation.end_time,
    );

    if (
      !isWorkflowAction(dto.action) &&
      !canReportAttendance(String(reservation.status), serviceWindow)
    ) {
      throw new BadRequestException(
        'Esta acción solo está disponible cerca del horario de la cita',
      );
    }

    if (
      dto.action === 'complete_service' &&
      reservation.status !== ReservationStatus.in_progress
    ) {
      throw new BadRequestException(
        'Solo puedes terminar el servicio cuando la cita está en curso',
      );
    }

    if (
      dto.action === 'mark_payment_sent' &&
      reservation.status !== ReservationStatus.finished_work &&
      reservation.status !== ReservationStatus.completed_work
    ) {
      throw new BadRequestException(
        'Solo puedes marcar el pago cuando el servicio ya terminó',
      );
    }

    const snapshot = parseAttendanceSnapshot(reservation.attendance_snapshot);
    snapshot[dto.actor] = {
      action: dto.action,
      at: new Date().toISOString(),
      ...(dto.delay_minutes != null
        ? { delay_minutes: dto.delay_minutes }
        : {}),
      ...(dto.note?.trim() ? { note: dto.note.trim() } : {}),
    };

    let nextStatus = reservation.status;

    if (
      dto.action === 'checked_in' &&
      (reservation.status === ReservationStatus.pending ||
        reservation.status === ReservationStatus.confirmed)
    ) {
      nextStatus = ReservationStatus.in_progress;
    }

    if (dto.action === 'complete_service') {
      nextStatus = ReservationStatus.finished_work;
    }

    if (dto.action === 'mark_payment_sent') {
      nextStatus = ReservationStatus.completed;
    }

    if (dto.action === 'not_attending') {
      nextStatus = ReservationStatus.cancelled;
    }

    const shouldCreateSale = dto.action === 'mark_payment_sent';

    const { updated, saleInfo } = await this.prisma.$transaction(async (tx) => {
      const updatedReservation = await tx.reservation.update({
        where: { id: reservationId },
        data: {
          attendance_snapshot: snapshot as Prisma.InputJsonValue,
          status: nextStatus,
          updated_at: new Date(),
        },
        include: {
          issuer: { select: this.reservationUserSelect },
          receiver: { select: this.reservationUserSelect },
          catalogItem: {
            select: {
              id: true,
              title: true,
              item_type: true,
              base_price: true,
              currency: true,
            },
          },
          paymentMethodType: {
            select: { id: true, code: true, name: true },
          },
        },
      });

      let saleInfo: {
        public_code: string;
        total: string;
        created: boolean;
      } | null = null;

      if (shouldCreateSale) {
        const saleResult = await this.createSaleFromReservationInTx(
          tx,
          updatedReservation,
          {
            saleStatus: SaleStatus.paid,
            source: 'appointment_payment',
            updateReservationStatus: false,
          },
        );
        saleInfo = {
          public_code:
            saleResult.sale.public_code ??
            `INT-${String(saleResult.sale.id).padStart(8, '0')}`,
          total: String(saleResult.sale.total),
          created: saleResult.created,
        };
      }

      return { updated: updatedReservation, saleInfo };
    });

    // Cita iniciada → su trabajo en Trabajos (en progreso); cita pagada → su trabajo queda pagado
    if (
      dto.action === 'checked_in' &&
      nextStatus === ReservationStatus.in_progress &&
      dto.actor === 'provider'
    ) {
      await this.ensureJobForReservation(reservationId);
    }
    if (shouldCreateSale) {
      await this.markReservationJobPaid(reservationId);
      if (saleInfo) {
        await this.loyaltyEngine.onReservationCompleted({
          reservationId,
          professionalId: reservation.receiver_id,
          clientId: reservation.issuer_id,
          paidCents: Math.round(Number(saleInfo.total) * 100),
        });
      }
    }

    return {
      status: 'success',
      message: shouldCreateSale
        ? saleInfo?.created
          ? `Pago registrado. Venta ${saleInfo.public_code} creada.`
          : 'Pago registrado. La venta ya existía para esta cita.'
        : 'Asistencia registrada',
      data: {
        ...this.decorateReservationDetail(updated),
        ...(saleInfo
          ? {
              sale: {
                public_code: saleInfo.public_code,
                total: saleInfo.total,
                created: saleInfo.created,
              },
            }
          : {}),
      },
    };
  }

  async findOne(id: number) {
    try {
      const reservation = await this.prisma.reservation.findUnique({
        where: { id },
        include: {
          issuer: { select: this.reservationUserSelect },
          receiver: { select: this.reservationUserSelect },
          catalogItem: {
            select: {
              id: true,
              title: true,
              item_type: true,
              base_price: true,
              currency: true,
            },
          },
          paymentMethodType: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
          workExtraItems: {
            orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
          },
        },
      });

      if (!reservation) {
        throw new NotFoundException(`Reservación con ID ${id} no encontrada`);
      }

      return {
        status: 'success',
        message: 'Reservación obtenida exitosamente',
        data: this.decorateReservationDetail(reservation),
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      console.error('Error en findOne reservation:', error);
      throw new BadRequestException('Error al obtener la reservación');
    }
  }

  async update(id: number, updateReservationDto: UpdateReservationDto) {
    try {
      const currentReservation = await this.prisma.reservation.findUnique({
        where: { id },
        select: {
          id: true,
          issuer_id: true,
          receiver_id: true,
          personnel_id: true,
          catalog_item_id: true,
          selected_item_snapshot: true,
          payment_method_type_id: true,
          payment_currency: true,
          payment_snapshot: true,
          date: true,
          start_time: true,
          end_time: true,
        },
      });

      if (!currentReservation) {
        throw new NotFoundException(`Reservación con ID ${id} no encontrada`);
      }

      if (updateReservationDto.issuer_id != null) {
        const issuer = await this.prisma.user.findUnique({
          where: { id: updateReservationDto.issuer_id },
          select: { id: true },
        });
        if (!issuer) {
          throw new NotFoundException(
            `Usuario con ID ${updateReservationDto.issuer_id} no encontrado`,
          );
        }
      }

      if (updateReservationDto.receiver_id != null) {
        const receiver = await this.prisma.user.findUnique({
          where: { id: updateReservationDto.receiver_id },
          select: { id: true, calendar_enabled: true },
        });
        if (!receiver) {
          throw new NotFoundException(
            `Usuario con ID ${updateReservationDto.receiver_id} no encontrado`,
          );
        }
        if (!receiver.calendar_enabled) {
          throw new BadRequestException(
            'El trabajador no tiene el calendario habilitado para recibir reservaciones',
          );
        }
      }

      const nextIssuerId =
        updateReservationDto.issuer_id ?? currentReservation.issuer_id;
      const nextReceiverId =
        updateReservationDto.receiver_id ?? currentReservation.receiver_id;
      if (nextIssuerId === nextReceiverId) {
        throw new BadRequestException(
          'No puedes hacer una reservación contigo mismo',
        );
      }

      const nextStartTime =
        updateReservationDto.start_time ?? currentReservation.start_time;
      const nextEndTime =
        updateReservationDto.end_time ?? currentReservation.end_time;
      const timeRegex = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/;
      if (!timeRegex.test(nextStartTime) || !timeRegex.test(nextEndTime)) {
        throw new BadRequestException(
          'El formato de las horas debe ser HH:MM (ej: 09:00)',
        );
      }
      const [startHour, startMinute] = nextStartTime.split(':').map(Number);
      const [endHour, endMinute] = nextEndTime.split(':').map(Number);
      if (endHour * 60 + endMinute <= startHour * 60 + startMinute) {
        throw new BadRequestException(
          'La hora de fin debe ser mayor que la hora de inicio',
        );
      }

      if (updateReservationDto.personnel_id != null) {
        const personnel = await this.prisma.personnel.findUnique({
          where: { id: updateReservationDto.personnel_id },
          select: { id: true },
        });
        if (!personnel) {
          throw new NotFoundException(
            `Personal con ID ${updateReservationDto.personnel_id} no encontrado`,
          );
        }
      }

      let catalogItemSnapshot: Prisma.InputJsonValue | undefined =
        updateReservationDto.selected_item_snapshot !== undefined
          ? (updateReservationDto.selected_item_snapshot as Prisma.InputJsonValue)
          : (currentReservation.selected_item_snapshot as
              | Prisma.InputJsonValue
              | undefined);

      if (updateReservationDto.catalog_item_id != null) {
        const catalogItem = await this.prisma.catalogItem.findUnique({
          where: { id: updateReservationDto.catalog_item_id },
          select: {
            id: true,
            title: true,
            base_price: true,
            currency: true,
            item_type: true,
          },
        });
        if (!catalogItem) {
          throw new NotFoundException(
            `Ítem de catálogo con ID ${updateReservationDto.catalog_item_id} no encontrado`,
          );
        }
        if (updateReservationDto.selected_item_snapshot === undefined) {
          catalogItemSnapshot = {
            id: catalogItem.id,
            name: catalogItem.title,
            price:
              catalogItem.base_price != null
                ? Number(catalogItem.base_price)
                : null,
            currency: catalogItem.currency,
            item_type: catalogItem.item_type,
          };
        }
      }

      let paymentSnapshot: Prisma.InputJsonValue | undefined =
        updateReservationDto.payment_snapshot !== undefined
          ? (updateReservationDto.payment_snapshot as Prisma.InputJsonValue)
          : (currentReservation.payment_snapshot as
              | Prisma.InputJsonValue
              | undefined);

      if (updateReservationDto.payment_method_type_id != null) {
        const paymentType = await this.prisma.paymentMethodType.findUnique({
          where: { id: updateReservationDto.payment_method_type_id },
          select: { id: true, code: true, name: true, is_active: true },
        });
        if (!paymentType) {
          throw new NotFoundException(
            `Tipo de pago con ID ${updateReservationDto.payment_method_type_id} no encontrado`,
          );
        }
        if (!paymentType.is_active) {
          throw new BadRequestException('El tipo de pago está inactivo');
        }
        const currencyFromMethod = this.extractCurrencyFromPaymentCode(
          paymentType.code,
        );
        const effectivePaymentCurrency =
          currencyFromMethod ??
          updateReservationDto.payment_currency ??
          currentReservation.payment_currency ??
          null;
        if (updateReservationDto.payment_snapshot === undefined) {
          paymentSnapshot = {
            method_id: paymentType.id,
            method_code: paymentType.code,
            method_name: paymentType.name,
            currency: effectivePaymentCurrency,
          };
        }
        updateReservationDto.payment_currency =
          effectivePaymentCurrency ?? undefined;
      }

      const reservationDate =
        updateReservationDto.date != null
          ? new Date(updateReservationDto.date)
          : currentReservation.date;

      const updatedReservation = await this.prisma.reservation.update({
        where: { id },
        data: {
          issuer_id: updateReservationDto.issuer_id,
          receiver_id: updateReservationDto.receiver_id,
          personnel_id: updateReservationDto.personnel_id,
          catalog_item_id: updateReservationDto.catalog_item_id,
          selected_item_snapshot: catalogItemSnapshot,
          payment_method_type_id: updateReservationDto.payment_method_type_id,
          payment_currency:
            updateReservationDto.payment_currency !== undefined
              ? updateReservationDto.payment_currency
              : undefined,
          payment_snapshot: paymentSnapshot,
          date: reservationDate,
          start_time: updateReservationDto.start_time,
          end_time: updateReservationDto.end_time,
          service_delivery_mode: updateReservationDto.service_delivery_mode,
          notes: updateReservationDto.notes,
          status: updateReservationDto.appointment_status,
        },
        include: {
          issuer: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              phone: true,
            },
          },
          receiver: {
            select: {
              id: true,
              first_name: true,
              first_surname: true,
              email: true,
              phone: true,
            },
          },
          personnel: {
            select: {
              id: true,
              full_name: true,
              role: true,
              phone: true,
            },
          },
          catalogItem: {
            select: {
              id: true,
              title: true,
              item_type: true,
              base_price: true,
              currency: true,
            },
          },
          paymentMethodType: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      });

      return {
        status: 'success',
        message: 'Reservación actualizada exitosamente',
        data: this.decorateReservationPaymentMeta(updatedReservation),
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException(
        `Error al actualizar la reservación: ${error.message || 'Error desconocido'}`,
      );
    }
  }

  remove(id: number) {
    return `This action removes a #${id} reservation`;
  }

  private resolveReservationServicePricing(reservation: {
    catalog_item_id: number | null;
    selected_item_snapshot: unknown;
    payment_currency: string | null;
    payment_snapshot: unknown;
    catalogItem?: {
      id: number;
      title: string;
      item_type: CatalogItemType | null;
      base_price: Prisma.Decimal | null;
      currency: string;
    } | null;
  }) {
    const snapshot = (reservation.selected_item_snapshot ?? {}) as Record<
      string,
      unknown
    >;
    const paymentSnap = (reservation.payment_snapshot ?? {}) as Record<
      string,
      unknown
    >;

    const title =
      reservation.catalogItem?.title ??
      String(snapshot.name ?? snapshot.title ?? 'Servicio');
    const itemType =
      reservation.catalogItem?.item_type ?? CatalogItemType.service;
    const currency =
      reservation.payment_currency?.trim() ||
      reservation.catalogItem?.currency ||
      String(snapshot.currency ?? paymentSnap.currency ?? 'MXN');

    let basePrice: Prisma.Decimal | null =
      reservation.catalogItem?.base_price ?? null;
    if (basePrice == null && snapshot.price != null) {
      basePrice = new Prisma.Decimal(String(snapshot.price));
    }
    if (basePrice == null && paymentSnap.amount != null) {
      basePrice = new Prisma.Decimal(String(paymentSnap.amount));
    }

    const itemSnapshot =
      Object.keys(snapshot).length > 0
        ? snapshot
        : {
            id: reservation.catalogItem?.id ?? reservation.catalog_item_id,
            name: title,
            price: basePrice?.toString() ?? '0',
            currency,
            item_type: itemType,
          };

    return {
      title,
      itemType,
      currency,
      basePrice,
      itemSnapshot,
      catalogItemId: reservation.catalog_item_id,
    };
  }

  private async createSaleFromReservationInTx(
    tx: Prisma.TransactionClient,
    reservation: {
      id: number;
      issuer_id: number;
      receiver_id: number;
      catalog_item_id: number | null;
      selected_item_snapshot: unknown;
      payment_currency: string | null;
      payment_method_type_id: number | null;
      payment_snapshot: unknown;
      catalogItem?: {
        id: number;
        title: string;
        item_type: CatalogItemType | null;
        base_price: Prisma.Decimal | null;
        currency: string;
      } | null;
    },
    options: {
      saleStatus?: SaleStatus;
      appointmentStatus?: ReservationStatus;
      paymentMethodTypeId?: number | null;
      companyId?: number | null;
      branchId?: number | null;
      taxTotal?: number;
      discountTotal?: number;
      notes?: string | null;
      factura?: boolean;
      source?: string;
      updateReservationStatus?: boolean;
    } = {},
  ) {
    const existing = await tx.sale.findFirst({
      where: { reservation_id: reservation.id },
      include: { lines: { orderBy: { line_no: 'asc' } } },
    });
    if (existing) {
      return { sale: existing, created: false as const };
    }

    const pricing = this.resolveReservationServicePricing(reservation);
    const extras = await tx.workExtraItem.findMany({
      where: {
        reservation_id: reservation.id,
        purchased_by: 'client',
      },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
    });

    const serviceUnit = pricing.basePrice ?? new Prisma.Decimal(0);
    const hasService =
      pricing.catalogItemId != null || pricing.basePrice != null;
    if (!hasService && extras.length === 0) {
      throw new BadRequestException(
        'La cita no tiene servicio ni materiales cobrables al cliente',
      );
    }

    const saleStatus = options.saleStatus ?? SaleStatus.paid;
    const paymentMethodId =
      options.paymentMethodTypeId ?? reservation.payment_method_type_id;

    const serviceQty = new Prisma.Decimal(1);
    const serviceSubtotal = serviceUnit.mul(serviceQty);

    let extrasSubtotal = new Prisma.Decimal(0);
    const extraLines: Array<{
      line_no: number;
      title: string;
      quantity: Prisma.Decimal;
      unit_price: Prisma.Decimal;
      line_subtotal: Prisma.Decimal;
      line_total: Prisma.Decimal;
      item_snapshot: Prisma.InputJsonValue;
    }> = [];

    let lineNo = 1;
    if (hasService) {
      lineNo = 2;
    }

    for (const extra of extras) {
      const qty = extra.quantity;
      const unit = extra.unit_price;
      const lineSubtotal = unit.mul(qty);
      extrasSubtotal = extrasSubtotal.add(lineSubtotal);
      extraLines.push({
        line_no: lineNo++,
        title: extra.title,
        quantity: qty,
        unit_price: unit,
        line_subtotal: lineSubtotal,
        line_total: lineSubtotal,
        item_snapshot: {
          source: 'work_extra_item',
          id: extra.id,
          description: extra.description,
          photo_url: extra.photo_url,
          purchased_by: extra.purchased_by,
          currency: extra.currency,
        } as Prisma.InputJsonValue,
      });
    }

    const subtotal = serviceSubtotal.add(extrasSubtotal);
    const tax = new Prisma.Decimal(options.taxTotal ?? 0);
    // Sin descuento explícito, se usa el de la reserva (promoción o cupón); solo sobre el servicio, nunca negativo
    const discount = new Prisma.Decimal(
      options.discountTotal ??
        (hasService
          ? Math.min(
              Number(serviceSubtotal),
              reservationDiscountCents(reservation.payment_snapshot) / 100,
            )
          : 0),
    );
    const total = subtotal.add(tax).sub(discount);
    if (total.lessThan(0)) {
      throw new BadRequestException(
        'El total de la venta no puede ser negativo',
      );
    }

    const sale = await tx.sale.create({
      data: {
        public_code: null,
        customer_user_id: reservation.issuer_id,
        seller_user_id: reservation.receiver_id,
        company_id: options.companyId ?? null,
        branch_id: options.branchId ?? null,
        reservation_id: reservation.id,
        status: saleStatus,
        currency: pricing.currency,
        subtotal,
        tax_total: tax,
        discount_total: discount,
        total,
        payment_method_type_id: paymentMethodId ?? null,
        notes: options.notes ?? null,
        paid_at: saleStatus === SaleStatus.paid ? new Date() : null,
        metadata: {
          source: options.source ?? 'reservation_close',
          ...(options.factura === true ? { factura_requested: true } : {}),
        } as Prisma.InputJsonValue,
      },
    });

    const publicCode = `INT-${String(sale.id).padStart(8, '0')}`;
    const saleWithCode = await tx.sale.update({
      where: { id: sale.id },
      data: { public_code: publicCode, updated_at: new Date() },
    });

    const linesToCreate: Prisma.SaleLineCreateManyInput[] = [];

    if (hasService) {
      linesToCreate.push({
        sale_id: sale.id,
        catalog_item_id: pricing.catalogItemId,
        line_no: 1,
        title: pricing.title,
        item_type: pricing.itemType,
        quantity: serviceQty,
        unit_price: serviceUnit,
        line_subtotal: serviceSubtotal,
        line_total: serviceSubtotal,
        item_snapshot: pricing.itemSnapshot as Prisma.InputJsonValue,
      });
    }

    for (const line of extraLines) {
      linesToCreate.push({
        sale_id: sale.id,
        catalog_item_id: null,
        line_no: line.line_no,
        title: line.title,
        item_type: CatalogItemType.article,
        quantity: line.quantity,
        unit_price: line.unit_price,
        line_subtotal: line.line_subtotal,
        line_total: line.line_total,
        item_snapshot: line.item_snapshot,
      });
    }

    if (linesToCreate.length) {
      await tx.saleLine.createMany({ data: linesToCreate });
    }

    if (options.factura === true) {
      await tx.invoice.create({
        data: {
          sale_id: sale.id,
          status: 'draft',
          document_snapshot: {
            internal_sale_folio: publicCode,
            total: total.toString(),
            currency: pricing.currency,
            request_factura: true,
          } as Prisma.InputJsonValue,
        },
      });
    }

    if (
      options.updateReservationStatus !== false &&
      options.appointmentStatus
    ) {
      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          status: options.appointmentStatus,
          updated_at: new Date(),
        },
      });
    }

    const lines = await tx.saleLine.findMany({
      where: { sale_id: sale.id },
      orderBy: { line_no: 'asc' },
    });

    return {
      sale: { ...saleWithCode, lines },
      created: true as const,
      public_code: publicCode,
    };
  }

  async createSale(reservationId: number, dto: CreateSaleDto) {
    const appointmentStatus = (dto.appointment_status ??
      'completed') as ReservationStatus;
    const saleStatus = (dto.sale_status ?? 'paid') as SaleStatus;

    const existingSale = await this.prisma.sale.findFirst({
      where: { reservation_id: reservationId },
      select: { id: true, public_code: true },
    });
    if (existingSale) {
      throw new BadRequestException(
        `Ya existe una venta para esta cita (folio ${existingSale.public_code ?? existingSale.id})`,
      );
    }

    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        catalogItem: {
          select: {
            id: true,
            title: true,
            item_type: true,
            base_price: true,
            currency: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException(
        `Reservación con ID ${reservationId} no encontrada`,
      );
    }

    const paymentMethodId =
      dto.payment_method_type_id ?? reservation.payment_method_type_id;
    if (paymentMethodId) {
      const pm = await this.prisma.paymentMethodType.findUnique({
        where: { id: paymentMethodId },
        select: { id: true, is_active: true },
      });
      if (!pm) {
        throw new NotFoundException(
          `Tipo de pago con ID ${paymentMethodId} no encontrado`,
        );
      }
      if (!pm.is_active) {
        throw new BadRequestException('El tipo de pago está inactivo');
      }
    }

    if (dto.company_id != null) {
      const c = await this.prisma.company.findUnique({
        where: { id: dto.company_id },
        select: { id: true },
      });
      if (!c) {
        throw new NotFoundException(
          `Empresa con ID ${dto.company_id} no encontrada`,
        );
      }
    }
    if (dto.branch_id != null) {
      const b = await this.prisma.companyBranch.findUnique({
        where: { id: dto.branch_id },
        select: { id: true, company_id: true },
      });
      if (!b) {
        throw new NotFoundException(
          `Sucursal con ID ${dto.branch_id} no encontrada`,
        );
      }
      if (dto.company_id != null && b.company_id !== dto.company_id) {
        throw new BadRequestException(
          'La sucursal no pertenece a la empresa indicada',
        );
      }
    }

    const result = await this.prisma.$transaction(async (tx) =>
      this.createSaleFromReservationInTx(tx, reservation, {
        saleStatus,
        appointmentStatus,
        paymentMethodTypeId: paymentMethodId ?? null,
        companyId: dto.company_id ?? null,
        branchId: dto.branch_id ?? null,
        taxTotal: dto.tax_total,
        discountTotal: dto.discount_total,
        notes: dto.notes ?? null,
        factura: dto.factura === true,
        source: 'reservation_close',
      }),
    );

    const full = await this.prisma.sale.findUnique({
      where: { id: result.sale.id },
      include: {
        lines: true,
        invoice: true,
        reservation: { select: { id: true, status: true, date: true } },
        customer: {
          select: {
            id: true,
            first_name: true,
            first_surname: true,
            email: true,
          },
        },
        seller: {
          select: {
            id: true,
            first_name: true,
            first_surname: true,
            email: true,
          },
        },
        paymentMethodType: { select: { id: true, code: true, name: true } },
      },
    });

    return {
      status: 'success',
      message: 'Venta creada y cita actualizada',
      data: {
        sale: full,
        appointment_status: appointmentStatus,
      },
    };
  }

  /**
   * Worker marca el trabajo como completado
   * Calcula total (servicio + materiales) y notifica al cliente
   */
  /** Trabajo ligado a una cita (se guarda en jobs.requirements.reservation_id; no hace falta columna nueva). */
  private findJobForReservation(reservationId: number) {
    return this.prisma.job.findFirst({
      where: {
        requirements: { path: ['reservation_id'], equals: reservationId },
      },
    });
  }

  /**
   * Al iniciar una cita se crea su trabajo en Trabajos, ya "en progreso" (si ya existe, no se duplica). Precio: el
   * del servicio; vacío si es cortesía, precio variable o sin servicio (la app muestra "Precio a convenir"/cortesía).
   */
  async ensureJobForReservation(reservationId: number) {
    try {
      const existing = await this.findJobForReservation(reservationId);
      if (existing) {
        if (
          existing.status === 'accepted' ||
          existing.status === 'open' ||
          existing.status === 'active'
        ) {
          await this.prisma.job.update({
            where: { id: existing.id },
            data: { status: 'in_progress', updated_at: new Date() },
          });
        }
        return existing.id;
      }

      const reservation = await this.prisma.reservation.findUnique({
        where: { id: reservationId },
        include: {
          catalogItem: {
            select: {
              id: true,
              title: true,
              base_price: true,
              has_variable_price: true,
            },
          },
          issuer: {
            select: {
              id: true,
              location_address: true,
              location_city: true,
              location_state: true,
            },
          },
          receiver: {
            select: {
              id: true,
              location_address: true,
              location_city: true,
              location_state: true,
            },
          },
        },
      });
      if (!reservation) return null;

      const courtesy =
        ((reservation.payment_snapshot ?? {}) as Record<string, unknown>)
          .courtesy === true;
      const basePrice =
        Math.round(
          (Number(reservation.catalogItem?.base_price ?? 0) -
            reservationDiscountCents(reservation.payment_snapshot) / 100) *
            100,
        ) / 100;
      const hasPrice =
        !courtesy &&
        !reservation.catalogItem?.has_variable_price &&
        basePrice > 0;
      const title = reservation.catalogItem?.title || 'Cita';
      const snapshot = this.parseServiceLocationSnapshot(
        reservation.service_location_snapshot,
      );
      const isHome = reservation.service_delivery_mode === 'home';
      const place = isHome ? reservation.issuer : reservation.receiver;
      const address =
        (isHome && snapshot?.address) || place?.location_address || '';
      const date = reservation.date.toISOString().split('T')[0];

      const job = await this.prisma.job.create({
        data: {
          id_user: reservation.issuer_id,
          issuer_id: reservation.issuer_id,
          receiver_id: reservation.receiver_id,
          assigned_professional_id: reservation.receiver_id,
          is_private: true,
          title,
          description:
            reservation.notes?.trim() ||
            `Cita del ${date} de ${reservation.start_time} a ${reservation.end_time}`,
          category: title,
          professions: [title],
          budget: hasPrice ? { min: basePrice, max: basePrice } : {},
          price: hasPrice ? String(basePrice) : '',
          price_range: false,
          location: String(address).slice(0, 255),
          location_address: address || null,
          location_city: place?.location_city ?? null,
          location_state: place?.location_state ?? null,
          status: 'in_progress',
          workType: 'Cita',
          requirements: {
            source: 'reservation',
            reservation_id: reservationId,
            courtesy,
          },
        },
      });
      return job.id;
    } catch (error) {
      // Iniciar la cita no debe fallar por el trabajo
      console.error('⚠️ No se pudo crear el trabajo de la cita:', error);
      return null;
    }
  }

  /** Cita completada o pagada → su trabajo pasa a pagado (sale de Trabajos > Activos al Historial). */
  async markReservationJobPaid(reservationId: number) {
    try {
      const job = await this.findJobForReservation(reservationId);
      if (
        job &&
        ![
          'confirmed_payment',
          'payment_completed',
          'cancelled',
          'canceled',
        ].includes(String(job.status))
      ) {
        await this.prisma.job.update({
          where: { id: job.id },
          data: { status: 'confirmed_payment', updated_at: new Date() },
        });
      }
    } catch (error) {
      console.error('⚠️ No se pudo actualizar el trabajo de la cita:', error);
    }
  }

  async completeWork(reservationId: number, workerId: number) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        catalogItem: true,
        workExtraItems: true,
        issuer: {
          select: {
            id: true,
            first_name: true,
            email: true,
          },
        },
        receiver: {
          select: {
            id: true,
            first_name: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException(
        `Reservación con ID ${reservationId} no encontrada`,
      );
    }

    if (reservation.receiver_id !== workerId) {
      throw new BadRequestException(
        'Solo el worker asignado puede completar este trabajo',
      );
    }

    if (
      reservation.status === 'completed' ||
      reservation.status === 'finished_work'
    ) {
      throw new BadRequestException('Este trabajo ya fue completado');
    }

    // Cortesía (marcada por el worker en payment_snapshot.courtesy): se completa sin cargo; la venta queda en $0 y no
    // suma en Ingresos
    const isCourtesy =
      ((reservation.payment_snapshot ?? {}) as Record<string, unknown>)
        .courtesy === true;

    // Calcular total: precio del servicio (menos su promoción o cupón, si tiene) + materiales comprados por el cliente
    const listPrice =
      !isCourtesy && reservation.catalogItem?.base_price
        ? Number(reservation.catalogItem.base_price)
        : 0;
    const discountAmount = Math.min(
      listPrice,
      reservationDiscountCents(reservation.payment_snapshot) / 100,
    );
    const servicePrice = Math.round((listPrice - discountAmount) * 100) / 100;

    const materialsTotal = isCourtesy
      ? 0
      : reservation.workExtraItems
          .filter((item) => item.purchased_by === 'client')
          .reduce(
            (sum, item) =>
              sum + Number(item.unit_price) * Number(item.quantity),
            0,
          );

    const totalAmount = servicePrice + materialsTotal;

    // Generar folio único para la venta
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const publicCode = `VTA-${year}${month}${day}-${hours}${minutes}${seconds}-${reservationId}`;

    // Crear la venta en la tabla sales con sus líneas
    const sale = await this.prisma.sale.create({
      data: {
        public_code: publicCode,
        customer_user_id: reservation.issuer_id,
        seller_user_id: workerId,
        reservation_id: reservationId,
        status: 'paid',
        // Cortesía: la venta queda en $0 y marcada, para que Ingresos la muestre sin monto
        ...(isCourtesy ? { metadata: { courtesy: true } } : {}),
        currency: reservation.payment_currency || 'MXN',
        subtotal: totalAmount + discountAmount,
        discount_total: discountAmount,
        total: totalAmount,
        paid_at: now,
        created_at: now,
        updated_at: now,
        lines: {
          create: [
            // Línea del servicio
            {
              catalog_item_id: reservation.catalogItem?.id,
              item_type: 'service',
              title: isCourtesy
                ? `${reservation.catalogItem?.title || 'Servicio'} (cortesía)`
                : reservation.catalogItem?.title || 'Servicio',
              quantity: 1,
              // Precio de lista; el total de la línea ya lleva el descuento (promoción o cupón)
              unit_price: listPrice,
              line_subtotal: listPrice,
              line_total: servicePrice,
            },
            // Líneas de materiales comprados por el cliente
            ...reservation.workExtraItems
              .filter((item) => item.purchased_by === 'client')
              .map((item) => {
                // Cortesía: los materiales también van sin cargo
                const unitPrice = isCourtesy ? 0 : Number(item.unit_price);
                const lineTotal = unitPrice * Number(item.quantity);
                return {
                  item_type: 'article' as const,
                  title: item.title || item.description || 'Material',
                  quantity: Number(item.quantity),
                  unit_price: unitPrice,
                  line_subtotal: lineTotal,
                  line_total: lineTotal,
                };
              }),
          ],
        },
      },
    });

    // La venta de la cita es la única que cuenta en Ingresos: su trabajo ligado solo queda pagado (sin otra venta)
    await this.markReservationJobPaid(reservationId);

    // Actualizar estado a completed
    await this.prisma.reservation.update({
      where: { id: reservationId },
      data: {
        status: 'completed',
        updated_at: new Date(),
      },
    });

    // Crear registro de trabajo completado
    await this.prisma.completedWork.create({
      data: {
        reservation_id: reservationId,
        worker_id: workerId,
        client_id: reservation.issuer_id,
        service_id: reservation.catalogItem?.id,
        service_name: reservation.catalogItem?.title || 'Servicio',
        service_price: servicePrice,
        materials_cost: materialsTotal,
        total_amount: totalAmount,
        currency: reservation.payment_currency || 'MXN',
        completed_at: now,
      },
    });

    // Notificar al cliente
    await this.jobs.enqueue(NOTIFICATION_DELIVERY_JOB, {
      realtime: false,
      notification: {
        user_id: reservation.issuer_id,
        from_user_id: workerId,
        type: 'service_completed' as NotificationType,
        title: 'Servicio completado',
        message: `${reservation.receiver.first_name} ha completado tu servicio. Por favor califícalo.`,
        metadata: {
          reservation_id: reservationId,
          sale_id: sale.id,
          folio: sale.public_code,
          total_amount: totalAmount,
        },
      },
    });

    // Enviar notificación en tiempo real vía socket
    if (this.socketGateway.server) {
      this.socketGateway.server
        .to(`user_${reservation.issuer_id}`)
        .emit('notification', {
          type: 'service_completed',
          reservation_id: reservationId,
          sale_id: sale.id,
          folio: sale.public_code,
          worker_name: reservation.receiver.first_name,
          total_amount: totalAmount,
        });
    }

    // Cita completada: bonos del monedero (primer trabajo, cada 10 trabajos) y fidelidad del cliente
    const walletEarned = await this.walletService.evaluateRules(workerId);
    await this.loyaltyEngine.onReservationCompleted({
      reservationId,
      professionalId: workerId,
      clientId: reservation.issuer_id,
      paidCents: Math.round(totalAmount * 100),
    });

    return {
      status: 'success',
      wallet_earned: walletEarned,
      message: 'Trabajo completado y venta generada exitosamente.',
      data: {
        reservation_id: reservationId,
        sale_id: sale.id,
        folio: sale.public_code,
        service_price: servicePrice,
        materials_cost: materialsTotal,
        total_amount: totalAmount,
        status: 'completed',
      },
    };
  }

  /**
   * Cliente valora el servicio completado
   * Crea valoración, procesa pago, registra trabajo e ingreso
   */
  async reviewService(
    reservationId: number,
    clientId: number,
    rating: number,
    comment?: string,
  ) {
    if (rating < 1 || rating > 5) {
      throw new BadRequestException('La calificación debe estar entre 1 y 5');
    }

    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        catalogItem: true,
        workExtraItems: true,
        receiver: {
          select: {
            id: true,
            first_name: true,
            rating: true,
            reviewsCount: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException(
        `Reservación con ID ${reservationId} no encontrada`,
      );
    }

    if (reservation.issuer_id !== clientId) {
      throw new BadRequestException(
        'Solo el cliente puede valorar este servicio',
      );
    }

    if (reservation.status !== 'finished_work') {
      throw new BadRequestException(
        'El trabajo debe estar completado antes de valorarlo',
      );
    }

    // Verificar si ya fue valorado
    const existingReview = await this.prisma.serviceReview.findUnique({
      where: { reservation_id: reservationId },
    });

    if (existingReview) {
      throw new BadRequestException('Este servicio ya fue valorado');
    }

    // Calcular totales (una cortesía queda en $0: no genera ingreso)
    const isCourtesy =
      ((reservation.payment_snapshot ?? {}) as Record<string, unknown>)
        .courtesy === true;
    const servicePrice =
      !isCourtesy && reservation.catalogItem?.base_price
        ? Number(reservation.catalogItem.base_price)
        : 0;

    const materialsTotal = isCourtesy
      ? 0
      : reservation.workExtraItems
          .filter((item) => item.purchased_by === 'client')
          .reduce(
            (sum, item) =>
              sum + Number(item.unit_price) * Number(item.quantity),
            0,
          );

    const totalAmount = servicePrice + materialsTotal;
    const currency = reservation.catalogItem?.currency || 'MXN';

    // Transacción: crear valoración, trabajo completado y actualizar cita
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Crear valoración
      const review = await tx.serviceReview.create({
        data: {
          reservation_id: reservationId,
          worker_id: reservation.receiver_id,
          client_id: clientId,
          rating,
          comment: comment || null,
        },
      });

      // 2. Crear trabajo completado (solo si hay monto)
      let completedWork: any = null;
      if (totalAmount > 0) {
        completedWork = await tx.completedWork.create({
          data: {
            reservation_id: reservationId,
            worker_id: reservation.receiver_id,
            client_id: clientId,
            service_id: reservation.catalog_item_id,
            service_name: reservation.catalogItem?.title || 'Servicio',
            service_price: servicePrice,
            materials_cost: materialsTotal,
            total_amount: totalAmount,
            currency,
            completed_at: new Date(),
            rating,
          },
        });
      }

      // 3. Actualizar cita a completada
      await tx.reservation.update({
        where: { id: reservationId },
        data: {
          status: 'completed',
          updated_at: new Date(),
        },
      });

      // 4. Actualizar rating promedio del worker
      const newReviewsCount = reservation.receiver.reviewsCount + 1;
      const currentTotalRating =
        reservation.receiver.rating * reservation.receiver.reviewsCount;
      const newAverageRating = (currentTotalRating + rating) / newReviewsCount;

      await tx.user.update({
        where: { id: reservation.receiver_id },
        data: {
          rating: newAverageRating,
          reviewsCount: newReviewsCount,
          completed_works: { increment: 1 },
        },
      });

      return { review, completedWork };
    });

    // Notificar al worker
    await this.jobs.enqueue(NOTIFICATION_DELIVERY_JOB, {
      realtime: false,
      notification: {
        user_id: reservation.receiver_id,
        from_user_id: clientId,
        type: 'service_reviewed' as NotificationType,
        title: 'Servicio calificado',
        message: `Has recibido ${rating} estrellas${comment ? ': ' + comment : ''}`,
        metadata: {
          reservation_id: reservationId,
          rating,
          total_amount: totalAmount,
        },
      },
    });

    if (this.socketGateway.server) {
      this.socketGateway.server
        .to(`user_${reservation.receiver_id}`)
        .emit('notification', {
          type: 'service_reviewed',
          reservation_id: reservationId,
          rating,
          total_amount: totalAmount,
        });
    }

    return {
      status: 'success',
      message: 'Servicio valorado exitosamente',
      data: {
        review: result.review,
        completed_work: result.completedWork,
        total_amount: totalAmount,
        new_worker_rating: await this.prisma.user.findUnique({
          where: { id: reservation.receiver_id },
          select: { rating: true, reviewsCount: true },
        }),
      },
    };
  }

  /**
   * Worker reporta problema con la cita (cliente no llegó o servicio no se pudo realizar)
   */
  async reportProblem(
    reservationId: number,
    workerId: number,
    problemType: 'no_show' | 'service_failed',
    notes?: string,
  ) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        issuer: {
          select: {
            id: true,
            first_name: true,
            email: true,
          },
        },
        receiver: {
          select: {
            id: true,
            first_name: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new NotFoundException(
        `Reservación con ID ${reservationId} no encontrada`,
      );
    }

    if (reservation.receiver_id !== workerId) {
      throw new BadRequestException(
        'Solo el worker asignado puede reportar problemas',
      );
    }

    if (
      reservation.status === 'completed' ||
      reservation.status === 'no_show' ||
      reservation.status === 'service_failed'
    ) {
      throw new BadRequestException('Esta cita ya fue procesada');
    }

    const statusMap = {
      no_show: 'no_show' as const,
      service_failed: 'service_failed' as const,
    };

    const messageMap = {
      no_show: 'Cliente no se presentó',
      service_failed: 'Servicio no se pudo realizar',
    };

    // Actualizar estado de la reservación
    await this.prisma.reservation.update({
      where: { id: reservationId },
      data: {
        status: statusMap[problemType],
        notes: notes
          ? `${reservation.notes || ''}\n[Problema reportado]: ${notes}`.trim()
          : reservation.notes,
        updated_at: new Date(),
      },
    });

    // Notificar al cliente
    await this.jobs.enqueue(NOTIFICATION_DELIVERY_JOB, {
      realtime: false,
      notification: {
        user_id: reservation.issuer_id,
        from_user_id: workerId,
        type: 'reservation_problem' as NotificationType,
        title: 'Problema con tu cita',
        message: `${messageMap[problemType]}. ${notes || ''}`,
        metadata: {
          reservation_id: reservationId,
          problem_type: problemType,
        },
      },
    });

    if (this.socketGateway.server) {
      this.socketGateway.server
        .to(`user_${reservation.issuer_id}`)
        .emit('notification', {
          type: 'reservation_problem',
          reservation_id: reservationId,
          problem_type: problemType,
          message: messageMap[problemType],
        });
    }

    return {
      status: 'success',
      message: 'Problema reportado exitosamente',
      data: {
        reservation_id: reservationId,
        new_status: statusMap[problemType],
        problem_type: problemType,
      },
    };
  }
}
