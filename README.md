# Leaflet Wrapfit · Leaflet bounds across the antimeridian

**Fit markers and entire routes across the antimeridian.** Two points at 179°E and 179°W are only 2° apart. Using their ordinary minimum and maximum longitudes makes the map zoom out to show 358°. Moving the camera alone can leave a marker in the wrong world copy.

[**Try the browser example ↗**](https://abdallah-mosulhy.github.io/kitfold-html/examples.html#leaflet-wrapfit) · [Downloads](https://github.com/abdallah-mosulhy/leaflet-wrapfit/releases/latest) · No sign-in

[![179° E to 179° W → Wrap longitudes → 2° span](walkthrough.gif)](https://abdallah-mosulhy.github.io/kitfold-html/examples.html#leaflet-wrapfit)

Wrapfit returns **both** the bounds and the matching Leaflet coordinates. It keeps each route continuous, then places all routes and markers in the narrowest shared longitude window.

[Try the offline demo](https://github.com/abdallah-mosulhy/leaflet-wrapfit/releases/download/v1.0.0/wrapfit.html) · [ES module](https://github.com/abdallah-mosulhy/leaflet-wrapfit/releases/download/v1.0.0/wrapfit.mjs) · [Types](wrapfit.d.mts) · [العربية](README.ar.md)

![Two Leaflet maps. Two routes and two markers occupy 359.3 degrees in the first map and 9 degrees in the second.](preview.png)

Open the downloaded HTML directly. Compare the examples, move the camera to another world copy or paste a small GeoJSON sample. The demo uses Leaflet 1.9.4 with an offline coordinate grid. No map tiles or API key needed.

## Drop it into a map

Save [wrapfit.mjs](wrapfit.mjs) next to your code. The module has no runtime dependencies. For TypeScript, place [wrapfit.d.mts](wrapfit.d.mts) alongside it. See the [typed integration](example.mts).

```js
import { wrapfit } from './wrapfit.mjs';

const input = {
  type: 'MultiPoint',
  coordinates: [[179, 10], [-179, 11]]
};
const frame = wrapfit(input, { near: 180 });

console.log(frame.bounds); // [[10, 179], [11, 181]]
console.log(frame.span);   // 2
```

With a Leaflet map named `map` and the Leaflet namespace `L`, render the returned layers.

```js
map.fitBounds(frame.bounds, { padding: [24, 24], maxZoom: 15 });
for (const layer of frame.layers) {
  if (layer.kind === 'point') {
    L.circleMarker(layer.latlngs[0], { radius: 5 }).addTo(map);
  } else {
    L.polyline(layer.latlngs, { weight: 3 }).addTo(map);
  }
}
```

**Render the shifted positions.** Calling `L.geoJSON(input)` again would put the original longitudes back. Keep the source GeoJSON for storage. If the user moves to a different world copy, pass `near: map.getCenter().lng` on the next fit and replace the previous display layers.

## Whole routes matter

```js
const loop = {
  type: 'LineString',
  coordinates: [[0, -20], [120, 10], [-120, 30], [0, 15]]
};
wrapfit(loop).span;                                 // 360
wrapfit({ ...loop, type: 'MultiPoint' }).span;        // 240
```

The loop makes a full turn. Fitting just its vertices would cut across a segment. Once each route is unrolled, it moves as one unit. Multiple turns and spans above 360° are preserved. A pre-split MultiLineString supplies separate units.

## API

`wrapfit(geojson, options?)` accepts Point, MultiPoint, LineString, MultiLineString, Feature, FeatureCollection and GeometryCollection objects. The function reads longitude first and returns Leaflet arrays with latitude first. It preserves optional numeric altitude and input order within each component. It never modifies the input.

| Option | Default | Behavior |
| --- | --- | --- |
| `near` | `0` | Prefer a midpoint closest to this longitude among equally narrow fits. Use another world copy such as `-540` if desired. |
| `segments` | `'shortest'` | Interpret each step as the shortest change in longitude. Supply `'as-given'` to preserve explicit long edges and already unrolled coordinates. |
| `halfTurn` | `'reject'` | Exactly 180° is ambiguous in shortest mode. Choose `'east'` or `'west'` deliberately. |

- `bounds` contains southwest and northeast `[lat, lng]` corners. `span` and `centerLng` are in degrees.
- `layers` contains a `kind` of `point` or `line`, a `latlngs` array and a JSON pointer `path` to the source coordinates. Each point has one position. Properties stay in your input.
- Invalid positions, unsupported geometry such as polygons, missing geometry, empty results and nesting beyond 64 levels raise `RangeError`. The library accepts latitudes within ±90°, shortest-mode longitudes within ±180°, and reference or literal longitudes within ±1,000,000°. Check the latitude limits of your projection. Numeric comparisons use JavaScript floating point.
- Use a cylindrical map that supports repeated worlds. A restrictive `maxBounds`, `noWrap` tile layer or high minimum zoom can limit the result. This helper computes a longitude window. It does not densify great circles, repeat markers during panning, split polygons or produce replacement GeoJSON. For deliberate long edges use `segments: 'as-given'`. Review [RFC 7946 §3.1.9](https://www.rfc-editor.org/rfc/rfc7946#section-3.1.9) before exporting data.

## Why the fit is minimal

For a chosen interpretation of the lines, each component covers a closed longitude interval. A whole component can shift by any multiple of 360°. The west edge of a minimum window must touch one component's start. At that edge, place all other starts in the first compatible world to its east. Moving any component farther east can only maintain or increase the width.

Sort the normalized starts. For each distinct candidate west edge, take the maximum of the unshifted suffix ends and the earlier prefix ends plus 360°. Prefix and suffix maxima make each candidate constant time. With V positions and C components, this takes **O(V + C log C)** time and **O(V + C)** space including output.

## Development

```sh
npm ci --ignore-scripts
npm test
npm run types
npm run build
```

Node 20+ recommended. Tests include 800 comparisons with exhaustive placement and a 150,000-position track. The build produces `dist/wrapfit.html` with embedded Leaflet scripts, styles and licenses. For optional browser checks, install Playwright and run the commands below after the build.

```sh
npm install --no-save --ignore-scripts playwright
npx playwright install chromium
npm run browser
```

The browser checks cover both maps, narrow screens and 100 generated frames projected by Leaflet. Set `LEAFLET_BROWSER=chrome` to use Chrome or `LEAFLET_PREVIEW=1` to refresh the screenshot.

[Leaflet bounds guidance](https://leafletjs.com/reference.html#latlngbounds) · [Marker placement discussion](https://github.com/Leaflet/Leaflet/issues/1945) · [MIT](LICENSE)

## Related tools

- [Overflow Witness](https://github.com/abdallah-mosulhy/overflow-witness) — Find the source of horizontal scrolling in a live layout.
- [Screenshot Lanes](https://github.com/abdallah-mosulhy/screenshot-lanes) — Find the tiny visual change hidden by a large layout shift.
