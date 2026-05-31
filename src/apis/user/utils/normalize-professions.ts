/**
 * El front a veces envía profesiones como array anidado (p. ej. estado de formulario o FormData): `[[{ id, name }]]`.
 * La búsqueda y el perfil esperan un array plano `[{ id, name }, ...]`.
 */
export function normalizeProfessionsForStorage(
  professions: unknown,
): any[] | undefined {
  if (professions === undefined || professions === null) {
    return undefined;
  }

  let source: unknown = professions;

  // Soporta payloads enviados como string JSON (común con FormData).
  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (trimmed === '') {
      return [];
    }
    try {
      source = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }

  const results: any[] = [];

  const pushObjectFromArrayExtraProps = (arr: unknown[]) => {
    const nonIndexKeys = Object.keys(arr).filter((k) => !/^\d+$/.test(k));
    if (nonIndexKeys.length === 0) return false;

    const obj: Record<string, unknown> = {};
    for (const key of nonIndexKeys) {
      obj[key] = (arr as any)[key];
    }
    results.push(obj);
    return true;
  };

  const collect = (value: unknown) => {
    if (Array.isArray(value)) {
      // Soporta caso extraño de FormData: [] con props id/name.
      const consumedAsObject = pushObjectFromArrayExtraProps(value);

      // Si también tiene elementos indexados, los procesamos.
      if (value.length > 0) {
        for (const item of value) {
          collect(item);
        }
      } else if (!consumedAsObject) {
        // Array vacío "normal" no agrega nada.
      }
      return;
    }

    if (value && typeof value === 'object') {
      results.push(value);
    }
  };

  // Soporta objeto único y arrays (anidados o mixtos).
  collect(source);

  if (results.length === 0) {
    return Array.isArray(source) ? [] : undefined;
  }

  return results;
}
