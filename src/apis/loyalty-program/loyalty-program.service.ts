import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateLoyaltyProgramDto } from './dto/create-loyalty-program.dto';
import { UpdateLoyaltyProgramDto } from './dto/update-loyalty-program.dto';

@Injectable()
export class LoyaltyProgramService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertByProfessional(dto: CreateLoyaltyProgramDto) {
    try {
      const professional = await this.prisma.user.findUnique({
        where: { id: dto.professional_id },
      });
      if (!professional) {
        throw new NotFoundException(
          `Profesional con ID ${dto.professional_id} no encontrado`,
        );
      }

      const program = await this.prisma.loyaltyProgram.upsert({
        where: { professional_id: dto.professional_id },
        create: {
          professional_id: dto.professional_id,
          name: dto.name ?? 'Programa de fidelidad',
          required_visits: dto.required_visits ?? 3,
          reward_type: dto.reward_type ?? 'free_visit',
          reward_value: dto.reward_value ?? 0,
          is_active: dto.is_active ?? false,
        },
        update: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.required_visits !== undefined && {
            required_visits: dto.required_visits,
          }),
          ...(dto.reward_type !== undefined && { reward_type: dto.reward_type }),
          ...(dto.reward_value !== undefined && {
            reward_value: dto.reward_value,
          }),
          ...(dto.is_active !== undefined && { is_active: dto.is_active }),
          updated_at: new Date(),
        },
      });

      return {
        status: 'success',
        message: 'Programa de fidelidad guardado exitosamente',
        data: program,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException(
        `Error al guardar el programa de fidelidad: ${error.message}`,
      );
    }
  }

  async findByProfessional(professionalId: number) {
    try {
      const program = await this.prisma.loyaltyProgram.findUnique({
        where: { professional_id: professionalId },
      });

      return {
        status: 'success',
        message: 'Programa de fidelidad obtenido exitosamente',
        data: program ?? null,
      };
    } catch (error) {
      throw new BadRequestException(
        `Error al obtener el programa de fidelidad: ${error.message}`,
      );
    }
  }

  async update(id: number, dto: UpdateLoyaltyProgramDto) {
    try {
      const existing = await this.prisma.loyaltyProgram.findUnique({
        where: { id },
      });
      if (!existing) {
        throw new NotFoundException(
          `Programa de fidelidad con ID ${id} no encontrado`,
        );
      }

      const program = await this.prisma.loyaltyProgram.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.required_visits !== undefined && {
            required_visits: dto.required_visits,
          }),
          ...(dto.reward_type !== undefined && { reward_type: dto.reward_type }),
          ...(dto.reward_value !== undefined && {
            reward_value: dto.reward_value,
          }),
          ...(dto.is_active !== undefined && { is_active: dto.is_active }),
          updated_at: new Date(),
        },
      });

      return {
        status: 'success',
        message: 'Programa de fidelidad actualizado exitosamente',
        data: program,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException(
        `Error al actualizar el programa de fidelidad: ${error.message}`,
      );
    }
  }

  async getProgressByClient(clientId: number) {
    try {
      const progressList = await this.prisma.loyaltyProgress.findMany({
        where: { client_id: clientId },
        include: {
          program: {
            include: {
              professional: {
                select: {
                  id: true,
                  first_name: true,
                  first_surname: true,
                  profilePhoto: true,
                },
              },
            },
          },
        },
        orderBy: { updated_at: 'desc' },
      });

      const data = progressList
        .filter((p) => p.program?.is_active || p.rewards_available > 0)
        .map((p) => ({
          id: p.id,
          program_id: p.program_id,
          client_id: p.client_id,
          visits_count: p.visits_count,
          rewards_available: p.rewards_available,
          required_visits: p.program?.required_visits ?? 0,
          reward_type: p.program?.reward_type ?? null,
          reward_value:
            p.program?.reward_value != null
              ? Number(p.program.reward_value)
              : 0,
          program_name: p.program?.name ?? null,
          professional: p.program?.professional ?? null,
          visits_remaining: Math.max(
            (p.program?.required_visits ?? 0) -
              (p.visits_count % Math.max(p.program?.required_visits ?? 1, 1)),
            0,
          ),
        }));

      return {
        status: 'success',
        message: 'Progreso de fidelidad obtenido exitosamente',
        data,
      };
    } catch (error) {
      throw new BadRequestException(
        `Error al obtener el progreso de fidelidad: ${error.message}`,
      );
    }
  }

  async getProgressByClientAndProfessional(
    clientId: number,
    professionalId: number,
  ) {
    try {
      const program = await this.prisma.loyaltyProgram.findUnique({
        where: { professional_id: professionalId },
      });

      if (!program) {
        return {
          status: 'success',
          message: 'El profesional no tiene programa de fidelidad',
          data: null,
        };
      }

      const progress = await this.prisma.loyaltyProgress.findUnique({
        where: {
          program_id_client_id: {
            program_id: program.id,
            client_id: clientId,
          },
        },
      });

      const visitsCount = progress?.visits_count ?? 0;
      const required = Math.max(program.required_visits, 1);

      return {
        status: 'success',
        message: 'Progreso de fidelidad obtenido exitosamente',
        data: {
          program_id: program.id,
          program_name: program.name,
          is_active: program.is_active,
          required_visits: program.required_visits,
          reward_type: program.reward_type,
          reward_value: Number(program.reward_value),
          visits_count: visitsCount,
          rewards_available: progress?.rewards_available ?? 0,
          visits_remaining: Math.max(required - (visitsCount % required), 0),
        },
      };
    } catch (error) {
      throw new BadRequestException(
        `Error al obtener el progreso de fidelidad: ${error.message}`,
      );
    }
  }
}
