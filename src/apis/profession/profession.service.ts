import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProfessionDto } from './dto/create-profession.dto';
import { UpdateProfessionDto } from './dto/update-profession.dto';

/** Minúsculas y sin acentos: "Plomería" y "plomeria" coinciden. */
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Las profesiones casi no cambian: se guardan en memoria 10 minutos (cada copia del servidor tiene la suya). */
const CACHE_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class ProfessionService {
  private cache: { at: number; rows: { id: number; name: string }[] } | null = null;
  private loading: Promise<{ id: number; name: string }[]> | null = null;

  constructor(private prisma: PrismaService) {}

  /** Todas las profesiones ordenadas, desde la caché (una sola consulta aunque lleguen muchas peticiones juntas). */
  private async getAllCached() {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.rows;
    if (!this.loading) {
      this.loading = this.prisma.profession
        .findMany({ orderBy: { name: 'asc' } })
        .then((rows) => {
          this.cache = { at: Date.now(), rows };
          return rows;
        })
        .finally(() => {
          this.loading = null;
        });
    }
    return this.loading;
  }

  private invalidateCache() {
    this.cache = null;
  }

  async create(createProfessionDto: CreateProfessionDto) {
    try {
      // Verificar si la profesión ya existe
      const existingProfession = await this.prisma.profession.findUnique({
        where: { name: createProfessionDto.name },
      });

      if (existingProfession) {
        return {
          status: 'warning',
          message: 'La profesión ya existe',
        };
      }

      const profession = await this.prisma.profession.create({
        data: createProfessionDto,
      });
      this.invalidateCache();

      return {
        status: 'success',
        message: 'Profesión creada exitosamente',
        data: profession,
      };
    } catch (error) {
      console.error('Error en create profession:', error);
      return {
        status: 'error',
        message: 'Error al crear la profesión',
      };
    }
  }

  async findAll() {
    try {
      const professions = await this.getAllCached();

      return {
        status: 'success',
        message: 'Profesiones obtenidas exitosamente',
        data: professions,
      };
    } catch (error) {
      console.error('Error en findAll professions:', error);
      return {
        status: 'error',
        message: 'Error al obtener las profesiones',
      };
    }
  }

  async findOne(id: number) {
    try {
      const profession = await this.prisma.profession.findUnique({
        where: { id },
      });

      if (!profession) {
        return {
          status: 'warning',
          message: 'Profesión no encontrada',
        };
      }

      return {
        status: 'success',
        message: 'Profesión encontrada',
        data: profession,
      };
    } catch (error) {
      console.error('Error en findOne profession:', error);
      return {
        status: 'error',
        message: 'Error al obtener la profesión',
      };
    }
  }

  async update(id: number, updateProfessionDto: UpdateProfessionDto) {
    try {
      const existingProfession = await this.prisma.profession.findUnique({
        where: { id },
      });

      if (!existingProfession) {
        return {
          status: 'warning',
          message: 'Profesión no encontrada',
        };
      }

      // Si se está actualizando el nombre, verificar que no exista otra con el mismo nombre
      if (updateProfessionDto.name) {
        const duplicateProfession = await this.prisma.profession.findFirst({
          where: {
            name: updateProfessionDto.name,
            id: { not: id },
          },
        });

        if (duplicateProfession) {
          return {
            status: 'warning',
            message: 'Ya existe una profesión con ese nombre',
          };
        }
      }

      const profession = await this.prisma.profession.update({
        where: { id },
        data: updateProfessionDto,
      });
      this.invalidateCache();

      return {
        status: 'success',
        message: 'Profesión actualizada exitosamente',
        data: profession,
      };
    } catch (error) {
      console.error('Error en update profession:', error);
      return {
        status: 'error',
        message: 'Error al actualizar la profesión',
      };
    }
  }

  async remove(id: number) {
    try {
      const existingProfession = await this.prisma.profession.findUnique({
        where: { id },
      });

      if (!existingProfession) {
        return {
          status: 'warning',
          message: 'Profesión no encontrada',
        };
      }

      await this.prisma.profession.delete({
        where: { id },
      });
      this.invalidateCache();

      return {
        status: 'success',
        message: 'Profesión eliminada exitosamente',
      };
    } catch (error) {
      console.error('Error en remove profession:', error);
      return {
        status: 'error',
        message: 'Error al eliminar la profesión',
      };
    }
  }

  async searchProfessions(searchTerm: string) {
    try {
      const term = searchTerm?.trim() || '';

      const all = await this.getAllCached();

      // Si está vacío, devolver los primeros 20
      if (term === '') {
        return {
          status: 'success',
          message: 'Primeras 20 profesiones',
          data: all.slice(0, 20),
        };
      }

      // Buscar en memoria, sin importar acentos ni mayúsculas
      const needle = normalize(term);
      const professions = all.filter((p) => normalize(p.name).includes(needle));

      return {
        status: 'success',
        message: 'Búsqueda realizada exitosamente',
        data: professions,
      };
    } catch (error) {
      console.error('Error en searchProfessions:', error);
      return {
        status: 'error',
        message: 'Error en la búsqueda de profesiones',
        data: [],
      };
    }
  }
}
