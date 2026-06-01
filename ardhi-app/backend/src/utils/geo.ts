import { GeoPoint } from '../models/types';

/**
 * Convert an array of {lat, lng} points into a PostGIS WKT POLYGON string.
 * PostGIS expects coordinates as (longitude latitude), and the ring must close.
 */
export const pointsToWKT = (points: GeoPoint[]): string => {
  if (points.length < 3) throw new Error('A polygon requires at least 3 points');

  const coords = points.map((p) => `${p.lng} ${p.lat}`);
  // Close the ring if not already closed
  if (coords[0] !== coords[coords.length - 1]) {
    coords.push(coords[0]);
  }
  return `POLYGON((${coords.join(', ')}))`;
};

/**
 * Build the PostGIS ST_GeomFromText call string for use in a parameterised query.
 * Usage: INSERT INTO listings (boundary) VALUES (${wktToGeometry(wkt)})
 * But we pass it as: ST_GeomFromText($1, 4326)  with wkt as the param.
 */
export const buildPolygonSQL = (): string => `ST_GeomFromText($1, 4326)`;

/**
 * Validate that a coordinate pair is within Kenya's approximate bounding box.
 * Kenya: lat -4.7 to 5.0, lng 33.9 to 41.9
 */
export const isInKenya = (lat: number, lng: number): boolean =>
  lat >= -4.7 && lat <= 5.0 && lng >= 33.9 && lng <= 41.9;

/**
 * Validate all polygon points are within Kenya
 */
export const validateKenyaPolygon = (points: GeoPoint[]): boolean =>
  points.every((p) => isInKenya(p.lat, p.lng));

/**
 * Convert square meters to acres and hectares
 */
export const sqmToAcres = (sqm: number): number =>
  parseFloat((sqm / 4046.8564224).toFixed(4));

export const sqmToHectares = (sqm: number): number =>
  parseFloat((sqm / 10000).toFixed(4));
