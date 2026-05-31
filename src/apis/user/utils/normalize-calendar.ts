function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Calendario v2: `{ version, schedules: [{ id?, name, days, ... }] }`.
 * Si un horario no trae `id`, se asigna uno estable para esta petición.
 */
export function normalizeCalendarPayload(calendar: unknown): unknown {
  if (!isPlainObject(calendar)) {
    return calendar;
  }

  const schedules = calendar['schedules'];
  if (!Array.isArray(schedules)) {
    return calendar;
  }

  const stamp = Date.now();
  const normalizedSchedules = schedules.map((entry, index) => {
    if (!isPlainObject(entry)) {
      return entry;
    }
    const rawId = entry['id'];
    const hasId = typeof rawId === 'string' && rawId.trim() !== '';
    if (hasId) {
      return entry;
    }
    return {
      ...entry,
      id: `calendar-${stamp}-${index}-${Math.random().toString(36).slice(2, 11)}`,
    };
  });

  return { ...calendar, schedules: normalizedSchedules };
}
