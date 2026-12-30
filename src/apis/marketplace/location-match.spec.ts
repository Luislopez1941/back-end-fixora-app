import {
  distanceKm,
  itemDistance,
  storeDistance,
  storePoints,
} from './location-match';

// Cancún centro y un punto a ~1.5 km
const ME = { lat: 21.1619, lng: -86.8515 };
const NEAR = { lat: 21.175, lng: -86.8515 };
const TULUM = { lat: 20.2114, lng: -87.4654 };

describe('ubicación de la tienda', () => {
  it('usa la ubicación propia de la tienda si la tiene', () => {
    const pts = storePoints({
      location_lat: NEAR.lat,
      location_lng: NEAR.lng,
      branches: [],
      ownerPoint: TULUM,
    });
    expect(pts.own).toEqual(NEAR);
  });

  it('sin ubicación propia ni sucursales: el punto público del dueño', () => {
    const pts = storePoints({ branches: [], ownerPoint: NEAR });
    expect(pts.own).toEqual(NEAR);
    const d = storeDistance(pts, ME.lat, ME.lng);
    expect(d.nearestKm).toBeGreaterThan(1);
    expect(d.nearestKm).toBeLessThan(2);
  });

  it('sin nada (dueño sin punto público): no se puede medir', () => {
    const d = storeDistance(storePoints({ ownerPoint: null }), ME.lat, ME.lng);
    expect(d.nearestKm).toBeNull();
  });

  it('cuenta empresa: la sucursal más cercana manda; no se usa el punto del dueño', () => {
    const pts = storePoints({
      branches: [
        { id: 1, location_lat: TULUM.lat, location_lng: TULUM.lng },
        { id: 2, location_lat: NEAR.lat, location_lng: NEAR.lng },
        { id: 3, location_lat: null, location_lng: null },
      ],
      ownerPoint: ME,
    });
    expect(pts.own).toBeNull();
    expect(pts.branches.map((b) => b.id)).toEqual([1, 2]);
    const d = storeDistance(pts, ME.lat, ME.lng);
    expect(d.nearestKm).toBeCloseTo(
      distanceKm(ME.lat, ME.lng, NEAR.lat, NEAR.lng),
    );
    // Artículo "solo en sucursal Tulum": su distancia es la de Tulum
    expect(itemDistance(d, 1)).toBeGreaterThan(100);
    // Artículo en todas las sucursales: la más cercana
    expect(itemDistance(d, null)).toBeLessThan(2);
  });

  it('radio: 2 km incluye la tienda a 1.5 km y excluye Tulum', () => {
    const near = storeDistance(
      storePoints({ ownerPoint: NEAR }),
      ME.lat,
      ME.lng,
    );
    const far = storeDistance(
      storePoints({ ownerPoint: TULUM }),
      ME.lat,
      ME.lng,
    );
    expect(near.nearestKm! <= 2).toBe(true);
    expect(far.nearestKm! <= 2).toBe(false);
  });
});
