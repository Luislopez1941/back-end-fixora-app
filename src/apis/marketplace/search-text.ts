/**
 * Búsqueda de texto del Marketplace, sin depender de extensiones de la base (unaccent): se normaliza en código.
 * - Sin mayúsculas ni acentos: "Playéra" = "playera".
 * - Varias palabras: TODAS deben aparecer (en el nombre, la categoría, la talla/color, la tienda o la descripción).
 * - Relevancia: nombre que empieza con lo buscado > nombre que lo contiene > categoría/talla/tienda > descripción.
 */
export const normalizeText = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Palabras de la búsqueda (sin repetir, máximo 6). */
export const searchWords = (q: string) =>
  [...new Set(normalizeText(q).split(' ').filter(Boolean))].slice(0, 6);

export interface SearchableItem {
  title: string;
  description?: string | null;
  category?: string | null;
  variants?: string[];
  store?: string | null;
}

/** Puntaje de un artículo para la búsqueda; 0 = no coincide (falta alguna palabra). */
export function searchScore(item: SearchableItem, q: string) {
  const words = searchWords(q);
  if (words.length === 0) return 0;
  const phrase = words.join(' ');
  const title = normalizeText(item.title);
  const titleWords = title.split(' ');
  const strong = normalizeText(
    [item.category, ...(item.variants ?? []), item.store]
      .filter(Boolean)
      .join(' '),
  );
  const strongWords = strong.split(' ');
  const desc = normalizeText(item.description);

  // Palabra completa o inicio de palabra ("play" encuentra "playera"; "m" solo la talla "m", no "camisa")
  const inWords = (list: string[], w: string) =>
    list.some((t) => (w.length <= 2 ? t === w : t.startsWith(w)));
  const inText = (text: string, w: string) =>
    w.length <= 2 ? false : text.includes(w);

  let score = 0;
  for (const w of words) {
    if (inWords(titleWords, w)) score += 20;
    else if (inText(title, w)) score += 12;
    else if (inWords(strongWords, w)) score += 10;
    else if (inText(strong, w)) score += 6;
    else if (desc && (inWords(desc.split(' '), w) || inText(desc, w)))
      score += 2;
    else return 0; // falta una palabra: no coincide
  }
  if (title.startsWith(phrase)) score += 100;
  else if (title.includes(phrase)) score += 50;
  return score;
}
