import { Prisma } from '@prisma/client';

/** One named window (same shape as calendar v2 slots; used for labor hours). */
export interface WorkScheduleStoredSlot {
  name?: string;
  days: string[];
  startTime: string;
  endTime: string;
  duration: number;
}

/** Persisted `User.work_schedule` JSON. Frontend typically sends `version: 2`. */
export interface WorkScheduleStored {
  version: number;
  schedules: WorkScheduleStoredSlot[];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function coerceNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && !Number.isNaN(value) && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (!Number.isNaN(n) && Number.isFinite(n)) {
      return n;
    }
  }
  return undefined;
}

function normalizeSlot(raw: unknown): WorkScheduleStoredSlot | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  const days = raw['days'];
  if (!Array.isArray(days) || !days.every((d) => typeof d === 'string')) {
    return null;
  }
  const startTime = raw['startTime'];
  const endTime = raw['endTime'];
  if (typeof startTime !== 'string' || typeof endTime !== 'string') {
    return null;
  }
  const duration = coerceNumber(raw['duration']);
  if (duration === undefined || duration < 0) {
    return null;
  }
  const name = raw['name'];
  const out: WorkScheduleStoredSlot = {
    days,
    startTime,
    endTime,
    duration: Math.round(duration),
  };
  if (typeof name === 'string' && name.length > 0) {
    out.name = name;
  }
  return out;
}

/**
 * Normalizes `work_schedule` from a JSON object or a JSON string (some clients stringify)
 * for Prisma `Json`. Invalid payloads return `undefined` so the field is not overwritten.
 *
 * @returns `undefined` — skip; `null` — clear DB column; object — persist.
 */
export function toWorkSchedulePrismaJson(
  raw: unknown,
): Prisma.InputJsonValue | null | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null) {
    return null;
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

  if (!isPlainObject(parsed)) {
    return undefined;
  }

  const schedulesRaw = parsed['schedules'];
  if (!Array.isArray(schedulesRaw)) {
    return undefined;
  }

  const schedules: WorkScheduleStoredSlot[] = [];
  for (const item of schedulesRaw) {
    const slot = normalizeSlot(item);
    if (slot === null) {
      return undefined;
    }
    schedules.push(slot);
  }

  const version = coerceNumber(parsed['version']);
  const out: WorkScheduleStored = {
    version: version !== undefined ? Math.round(version) : 2,
    schedules,
  };

  return out as unknown as Prisma.InputJsonValue;
}
