import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreatePaymentMethodTypeDto } from './dto/create-payment-method-type.dto';
import { UpdatePaymentMethodTypeDto } from './dto/update-payment-method-type.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class PaymentMethodTypeService {
  constructor(private readonly prisma: PrismaService) {}

  private async validateScopeTarget(
    scopeType: 'user' | 'company' | 'company_branch',
    scopeId: number,
  ) {
    if (!Number.isInteger(scopeId) || scopeId <= 0) {
      throw new BadRequestException('scope_id inválido.');
    }

    if (scopeType === 'user') {
      const row = await this.prisma.user.findUnique({
        where: { id: scopeId },
        select: { id: true },
      });
      if (!row)
        throw new NotFoundException(`Usuario con ID ${scopeId} no encontrado`);
      return;
    }

    if (scopeType === 'company') {
      const row = await this.prisma.company.findUnique({
        where: { id: scopeId },
        select: { id: true },
      });
      if (!row)
        throw new NotFoundException(`Empresa con ID ${scopeId} no encontrada`);
      return;
    }

    const row = await this.prisma.companyBranch.findUnique({
      where: { id: scopeId },
      select: { id: true },
    });
    if (!row)
      throw new NotFoundException(`Sucursal con ID ${scopeId} no encontrada`);
  }

  private async validateScopeLinks(input: {
    user_id?: number | null;
    company_id?: number | null;
    branch_id?: number | null;
  }) {
    const { user_id, company_id, branch_id } = input;
    if (user_id != null) {
      const user = await this.prisma.user.findUnique({
        where: { id: user_id },
        select: { id: true },
      });
      if (!user)
        throw new NotFoundException(`Usuario con ID ${user_id} no encontrado`);
    }
    if (company_id != null) {
      const company = await this.prisma.company.findUnique({
        where: { id: company_id },
        select: { id: true },
      });
      if (!company)
        throw new NotFoundException(
          `Empresa con ID ${company_id} no encontrada`,
        );
    }
    if (branch_id != null) {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id: branch_id },
        select: { id: true, company_id: true },
      });
      if (!branch)
        throw new NotFoundException(
          `Sucursal con ID ${branch_id} no encontrada`,
        );
      if (company_id != null && branch.company_id !== company_id) {
        throw new BadRequestException(
          'La sucursal no pertenece a la empresa indicada',
        );
      }
    }
  }

  async create(createPaymentMethodTypeDto: CreatePaymentMethodTypeDto) {
    await this.validateScopeLinks(createPaymentMethodTypeDto);
    const exists = await this.prisma.paymentMethodType.findUnique({
      where: { code: createPaymentMethodTypeDto.code },
      select: { id: true },
    });
    if (exists) {
      throw new BadRequestException('Ya existe un tipo de pago con ese code');
    }
    const row = await this.prisma.paymentMethodType.create({
      data: {
        code: createPaymentMethodTypeDto.code.trim().toLowerCase(),
        name: createPaymentMethodTypeDto.name.trim(),
        description: createPaymentMethodTypeDto.description ?? null,
        is_active: createPaymentMethodTypeDto.is_active ?? true,
        is_global_visible:
          createPaymentMethodTypeDto.is_global_visible ?? false,
        user_id: createPaymentMethodTypeDto.user_id ?? null,
        company_id: createPaymentMethodTypeDto.company_id ?? null,
        branch_id: createPaymentMethodTypeDto.branch_id ?? null,
      },
    });
    return {
      status: 'success',
      message: 'Tipo de pago creado exitosamente',
      data: row,
    };
  }

  findAll() {
    return `This action returns all paymentMethodType`;
  }

  async findOne(id: number) {
    const row = await this.prisma.paymentMethodType.findUnique({
      where: { id },
    });
    if (!row)
      throw new NotFoundException(`Tipo de pago con ID ${id} no encontrado`);
    return {
      status: 'success',
      message: 'Tipo de pago obtenido exitosamente',
      data: row,
    };
  }

  async update(
    id: number,
    updatePaymentMethodTypeDto: UpdatePaymentMethodTypeDto,
    queryScopeType?: string,
    queryScopeId?: number,
  ) {
    const targetPaymentMethodTypeId =
      updatePaymentMethodTypeDto.payment_method_type_id ?? id;

    const current = await this.prisma.paymentMethodType.findUnique({
      where: { id: targetPaymentMethodTypeId },
      select: { id: true, user_id: true, company_id: true, branch_id: true },
    });
    if (!current) {
      throw new NotFoundException(
        `Tipo de pago con ID ${targetPaymentMethodTypeId} no encontrado`,
      );
    }

    const nextUserId =
      updatePaymentMethodTypeDto.user_id === undefined
        ? current.user_id
        : updatePaymentMethodTypeDto.user_id;
    const nextCompanyId =
      updatePaymentMethodTypeDto.company_id === undefined
        ? current.company_id
        : updatePaymentMethodTypeDto.company_id;
    const nextBranchId =
      updatePaymentMethodTypeDto.branch_id === undefined
        ? current.branch_id
        : updatePaymentMethodTypeDto.branch_id;

    await this.validateScopeLinks({
      user_id: nextUserId ?? null,
      company_id: nextCompanyId ?? null,
      branch_id: nextBranchId ?? null,
    });

    const {
      scope_status,
      is_available,
      payment_method_type_id,
      ...basePayload
    } = updatePaymentMethodTypeDto as UpdatePaymentMethodTypeDto & {
      scope_status?: {
        scope_type: 'user' | 'company' | 'company_branch';
        scope_id: number;
        is_enabled: boolean;
      } | null;
      is_available?: boolean;
      type?: 'user' | 'company' | 'company_branch';
      scope_id?: number;
      payment_method_type_id?: number;
    };

    let effectiveScopeStatus = scope_status ?? null;
    if (effectiveScopeStatus == null && typeof is_available === 'boolean') {
      const bodyScopeType = basePayload.type;
      const bodyScopeId = basePayload.scope_id;
      const normalizedQueryScopeType = queryScopeType?.trim().toLowerCase();
      const fallbackScopeType =
        basePayload.branch_id != null
          ? 'company_branch'
          : basePayload.company_id != null
            ? 'company'
            : basePayload.user_id != null
              ? 'user'
              : (bodyScopeType ?? normalizedQueryScopeType);
      const fallbackScopeIdRaw =
        basePayload.branch_id ??
        basePayload.company_id ??
        basePayload.user_id ??
        bodyScopeId ??
        queryScopeId;
      const fallbackScopeId =
        typeof fallbackScopeIdRaw === 'number'
          ? fallbackScopeIdRaw
          : Number(fallbackScopeIdRaw);

      if (fallbackScopeType && fallbackScopeId != null) {
        if (
          !['user', 'company', 'company_branch'].includes(fallbackScopeType)
        ) {
          throw new BadRequestException(
            'type inválido. Usa `user`, `company` o `company_branch`.',
          );
        }
        await this.validateScopeTarget(
          fallbackScopeType as 'user' | 'company' | 'company_branch',
          fallbackScopeId,
        );
        effectiveScopeStatus = {
          scope_type: fallbackScopeType as
            | 'user'
            | 'company'
            | 'company_branch',
          scope_id: fallbackScopeId,
          is_enabled: is_available,
        };
      } else if (current.branch_id != null) {
        effectiveScopeStatus = {
          scope_type: 'company_branch',
          scope_id: current.branch_id,
          is_enabled: is_available,
        };
      } else if (current.company_id != null) {
        effectiveScopeStatus = {
          scope_type: 'company',
          scope_id: current.company_id,
          is_enabled: is_available,
        };
      } else if (current.user_id != null) {
        effectiveScopeStatus = {
          scope_type: 'user',
          scope_id: current.user_id,
          is_enabled: is_available,
        };
      } else {
        // Fallback para tipos globales sin scope: usar visibilidad global directa.
        basePayload.is_global_visible = is_available;
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.paymentMethodType.update({
        where: { id: targetPaymentMethodTypeId },
        data: {
          code: basePayload.code?.trim().toLowerCase(),
          name: basePayload.name?.trim(),
          description: basePayload.description,
          is_active: basePayload.is_active,
          is_global_visible: basePayload.is_global_visible,
          user_id: basePayload.user_id,
          company_id: basePayload.company_id,
          branch_id: basePayload.branch_id,
        },
      });

      let appliedScopeStatus: {
        id: number;
        payment_method_type_id: number;
        scope_type: string;
        scope_id: number;
        is_enabled: boolean;
      } | null = null;

      if (effectiveScopeStatus != null) {
        const scopeOwnerData =
          effectiveScopeStatus.scope_type === 'user'
            ? {
                user_id: effectiveScopeStatus.scope_id,
                company_id: null,
                branch_id: null,
              }
            : effectiveScopeStatus.scope_type === 'company'
              ? {
                  user_id: null,
                  company_id: effectiveScopeStatus.scope_id,
                  branch_id: null,
                }
              : {
                  user_id: null,
                  company_id: null,
                  branch_id: effectiveScopeStatus.scope_id,
                };

        const existingScopeStatus =
          await tx.paymentMethodTypeScopeStatus.findUnique({
            where: {
              payment_method_type_id_scope_type_scope_id: {
                payment_method_type_id: targetPaymentMethodTypeId,
                scope_type: effectiveScopeStatus.scope_type,
                scope_id: effectiveScopeStatus.scope_id,
              },
            },
          });

        if (existingScopeStatus) {
          appliedScopeStatus = await tx.paymentMethodTypeScopeStatus.update({
            where: { id: existingScopeStatus.id },
            data: {
              is_enabled: effectiveScopeStatus.is_enabled,
              ...scopeOwnerData,
            },
          });
        } else if (effectiveScopeStatus.is_enabled === true) {
          appliedScopeStatus = await tx.paymentMethodTypeScopeStatus.create({
            data: {
              payment_method_type_id: targetPaymentMethodTypeId,
              scope_type: effectiveScopeStatus.scope_type,
              scope_id: effectiveScopeStatus.scope_id,
              is_enabled: true,
              ...scopeOwnerData,
            },
          });
        }
      }

      return { updated, appliedScopeStatus };
    });

    return {
      status: 'success',
      message: 'Tipo de pago actualizado exitosamente',
      data: {
        ...result.updated,
        scope_status: result.appliedScopeStatus,
      },
    };
  }

  remove(id: number) {
    return `This action removes a #${id} paymentMethodType`;
  }

  async getTypesByTypeAndId(type: string, id: number) {
    const normalizedType = (type || '').trim().toLowerCase();
    if (!['user', 'company', 'company_branch'].includes(normalizedType)) {
      throw new BadRequestException(
        'type inválido. Usa `user`, `company` o `company_branch`.',
      );
    }

    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException(
        'id inválido. Debe ser un entero mayor a 0.',
      );
    }

    if (normalizedType === 'user') {
      const user = await this.prisma.user.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!user) {
        throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
      }
    }

    if (normalizedType === 'company') {
      const company = await this.prisma.company.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!company) {
        throw new NotFoundException(`Empresa con ID ${id} no encontrada`);
      }
    }

    if (normalizedType === 'company_branch') {
      const branch = await this.prisma.companyBranch.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException(`Sucursal con ID ${id} no encontrada`);
      }
    }

    const scopedWhere: Prisma.PaymentMethodTypeWhereInput =
      normalizedType === 'user'
        ? { user_id: id }
        : normalizedType === 'company'
          ? { company_id: id }
          : { branch_id: id };

    const scopeOverrides =
      await this.prisma.paymentMethodTypeScopeStatus.findMany({
        where: {
          scope_type: normalizedType,
          scope_id: id,
        },
      });
    const overrideIds = scopeOverrides.map((row) => row.payment_method_type_id);

    const merged = await this.prisma.paymentMethodType.findMany({
      where: {
        is_active: true,
        OR: [
          { is_global_visible: true },
          scopedWhere,
          ...(overrideIds.length > 0 ? [{ id: { in: overrideIds } }] : []),
        ],
      },
      orderBy: [{ name: 'asc' }],
    });

    const overrides =
      merged.length === 0
        ? []
        : scopeOverrides.filter((item) =>
            merged.some((row) => row.id === item.payment_method_type_id),
          );

    const overrideMap = new Map<number, boolean>();
    for (const item of overrides) {
      overrideMap.set(item.payment_method_type_id, item.is_enabled);
    }

    const data = merged.map((row) => {
      const matchedOverride = overrides.find(
        (item) => item.payment_method_type_id === row.id,
      );
      const scopeEnabled = overrideMap.get(row.id);
      const isAvailable = scopeEnabled === true;
      return {
        ...row,
        is_available: isAvailable,
        scope_status: matchedOverride
          ? {
              id: matchedOverride.id,
              scope_type: matchedOverride.scope_type,
              scope_id: matchedOverride.scope_id,
              is_enabled: matchedOverride.is_enabled,
            }
          : null,
      };
    });

    return {
      status: 'success',
      message:
        data.length === 0
          ? 'No hay tipos de pago disponibles para este scope'
          : `Se encontraron ${data.length} tipo(s) de pago`,
      scope: {
        type: normalizedType,
        id,
      },
      data,
      count: data.length,
    };
  }
}
