import { normalizeText, searchScore, searchWords } from './search-text';

describe('búsqueda del Marketplace', () => {
  const playera = {
    title: 'Playera básica negra',
    description: 'Algodón 100%',
    category: 'Ropa',
    variants: ['M / Negro', 'G / Blanco'],
    store: 'Blessman',
  };
  const camisa = {
    title: 'Camisa de vestir',
    description: 'Combina con tu playera favorita',
    category: 'Ropa',
    variants: ['M / Azul'],
    store: 'Blessman',
  };
  const gorra = {
    title: 'Gorra',
    description: null,
    category: 'Accesorios',
    variants: [],
    store: 'Blessman',
  };

  it('normaliza mayúsculas, acentos y signos', () => {
    expect(normalizeText('  Playéra  NEGRA! ')).toBe('playera negra');
    expect(searchWords('camisa  camisa M')).toEqual(['camisa', 'm']);
  });

  it('sin acentos ni mayúsculas', () => {
    expect(searchScore(playera, 'Playéra')).toBeGreaterThan(0);
    expect(searchScore(playera, 'PLAYERA')).toBeGreaterThan(0);
  });

  it('todas las palabras deben aparecer', () => {
    expect(searchScore(playera, 'playera negra')).toBeGreaterThan(0);
    expect(searchScore(playera, 'playera roja')).toBe(0);
    expect(searchScore(gorra, 'playera')).toBe(0);
  });

  it('talla de una letra solo como palabra completa', () => {
    expect(searchScore(camisa, 'camisa M')).toBeGreaterThan(0);
    expect(searchScore(gorra, 'm')).toBe(0);
  });

  it('el nombre pesa más que la descripción', () => {
    expect(searchScore(playera, 'playera')).toBeGreaterThan(
      searchScore(camisa, 'playera'),
    );
    expect(searchScore(camisa, 'playera')).toBeGreaterThan(0);
  });

  it('busca también por tienda y categoría', () => {
    expect(searchScore(gorra, 'blessman')).toBeGreaterThan(0);
    expect(searchScore(gorra, 'accesorios')).toBeGreaterThan(0);
  });
});
