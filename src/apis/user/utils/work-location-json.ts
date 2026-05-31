import { Prisma } from '@prisma/client';

/** Forma persistida en `User.work_location` (JSON). Todos los campos son opcionales. */
export interface WorkLocationStored {
  note?: string;
  latitude?: number;
  longitude?: number;
}

function coerceNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && !Number.isNaN(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (!Number.isNaN(n)) {
      return n;
    }
  }
  return undefined;
}

/**
 * Normaliza el payload de `work_location` (cuerpo raíz del DTO) desde objeto o string JSON para Prisma (`Json`).
 */
export function toWorkLocationPrismaJson(
  raw: unknown,
): Prisma.InputJsonValue | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null) {
    return undefined;
  }

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (t === '') {
      return undefined;
    }
    try {
      parsed = JSON.parse(t) as unknown;
    } catch {
      return undefined;
    }
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }

  const o = parsed as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  if (typeof o.note === 'string') {
    out.note = o.note;
  }

  const lat = coerceNumber(o.latitude);
  const lng = coerceNumber(o.longitude);
  if (lat !== undefined) {
    out.latitude = lat;
  }
  if (lng !== undefined) {
    out.longitude = lng;
  }

  if (Object.keys(out).length === 0) {
    return undefined;
  }

  return out as Prisma.InputJsonValue;
}
