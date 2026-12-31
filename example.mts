import * as L from 'leaflet';
import { wrapfit, type Options } from './wrapfit.mjs';

/** Render a group. Call group.remove() before replacing it with a new frame. */
export function showRoutes(map: L.Map, input: unknown, options: Options = {}) {
  const result = wrapfit(input, options);
  const group = L.layerGroup();
  for (const layer of result.layers) {
    if (layer.kind === 'point') L.circleMarker(layer.latlngs[0], { radius: 5 }).addTo(group);
    else L.polyline(layer.latlngs, { weight: 3 }).addTo(group);
  }
  map.fitBounds(result.bounds, { padding: [24, 24], maxZoom: 15 });
  return group.addTo(map);
}
