/** Leaflet order. Optional third ordinate is altitude. */
export type LatLng = [number, number] | [number, number, number];
export interface Options {
  /** Prefer a window whose center is near this longitude. Defaults to zero. */
  near?: number;
  segments?: 'shortest' | 'as-given';
  halfTurn?: 'reject' | 'east' | 'west';
}
export type Layer =
  | { kind: 'point'; path: string; latlngs: [LatLng] }
  | { kind: 'line'; path: string; latlngs: [LatLng, LatLng, ...LatLng[]] };
export interface Frame {
  bounds: [[number, number], [number, number]];
  span: number;
  centerLng: number;
  layers: Layer[];
}
/** Accepts GeoJSON points, lines, features and collections. Throws RangeError on unsupported geometry. */
export function wrapfit(input: unknown, options?: Options): Frame;
