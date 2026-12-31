// MIT · Leaflet Wrapfit. Display coordinates only, never write the result as GeoJSON.
function check(test, message) {
  if (!test) throw new RangeError(message);
}

function readGeometry(input, options) {
  const layers = [];
  let south = 90,
    north = -90;
  function layer(positions, kind, path) {
    check(
      Array.isArray(positions) && positions.length >= (kind === 'point' ? 1 : 2),
      'Too few positions at ' + path,
    );
    const latlngs = [];
    let turns = 0,
      previous,
      west = Infinity,
      east = -Infinity;
    for (const point of positions) {
      const here = kind === 'point' ? path : path + '/' + latlngs.length;
      check(
        Array.isArray(point) && (point.length === 2 || point.length === 3),
        'Expected a position at ' + here,
      );
      const [lng, lat, alt] = point;
      check(
        Number.isFinite(lng) && Math.abs(lng) <= (options.segments === 'shortest' ? 180 : 1e6),
        'Invalid longitude at ' + here,
      );
      check(Number.isFinite(lat) && Math.abs(lat) <= 90, 'Invalid latitude at ' + here);
      check(point.length === 2 || Number.isFinite(alt), 'Invalid altitude at ' + here);
      if (previous !== undefined && options.segments === 'shortest') {
        const d = lng - previous;
        if (Math.abs(d) === 180) {
          check(
            options.halfTurn !== 'reject',
            'Ambiguous 180-degree step at ' + here + '. Choose halfTurn east or west.',
          );
          if (d > 0 && options.halfTurn === 'west') turns--;
          if (d < 0 && options.halfTurn === 'east') turns++;
        } else if (d > 180) turns--;
        else if (d < -180) turns++;
      }
      previous = lng;
      const x = lng + turns * 360;
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      latlngs.push(point.length === 2 ? [lat, x] : [lat, x, alt]);
    }
    // Move each interval into the same reference world by its left edge.
    const shift = -360 * Math.floor((west + 180) / 360);
    layers.push({ kind, path, latlngs, shift, start: west + shift, end: east + shift });
  }

  function visit(g, path, depth, role) {
    check(depth <= 64, 'Too many nested collections.');
    check(g && typeof g === 'object' && !Array.isArray(g), 'Missing geometry at ' + (path || '/'));
    const walk = (array, name, child) => {
      check(Array.isArray(array), 'Expected an array at ' + path + '/' + name);
      for (let i = 0; i < array.length; i++) child(array[i], path + '/' + name + '/' + i);
    };
    if (role === 'feature') check(g.type === 'Feature', 'Expected Feature at ' + path);
    if (g.type === 'FeatureCollection' && role === 'root') {
      walk(g.features, 'features', (feature, p) => visit(feature, p, depth + 1, 'feature'));
    } else if (g.type === 'Feature' && role !== 'geometry') {
      visit(g.geometry, path + '/geometry', depth + 1, 'geometry');
    } else if (g.type === 'GeometryCollection') {
      walk(g.geometries, 'geometries', (geom, p) => visit(geom, p, depth + 1, 'geometry'));
    } else if (g.type === 'Point') layer([g.coordinates], 'point', path + '/coordinates');
    else if (g.type === 'LineString') layer(g.coordinates, 'line', path + '/coordinates');
    else if (g.type === 'MultiPoint')
      walk(g.coordinates, 'coordinates', (pos, p) => layer([pos], 'point', p));
    else if (g.type === 'MultiLineString')
      walk(g.coordinates, 'coordinates', (line, p) => layer(line, 'line', p));
    else throw new RangeError('Expected points, lines or a collection at ' + (path || '/'));
  }
  visit(input, '', 0, 'root');
  check(layers.length, 'No point or line components.');
  return { layers, south, north };
}

// An optimal west edge is a component start. Once fixed, shift all other
// starts to the first congruent value >= west. Any further shift cannot
// lower the eastern edge. Prefix and suffix maxima handle all starts.
function bestWindow(layers, near) {
  const sorted = [...layers].sort((a, b) => a.start - b.start);
  const suffix = new Float64Array(sorted.length);
  let max = -Infinity;
  for (let i = sorted.length - 1; i >= 0; i--) {
    max = Math.max(max, sorted[i].end);
    suffix[i] = max;
  }
  let best,
    prefix = -Infinity;
  for (let i = 0; i < sorted.length; i++) {
    const { start, end } = sorted[i];
    if (i === 0 || start !== sorted[i - 1].start) {
      const right = Math.max(suffix[i], prefix + 360);
      const width = right - start;
      const center = (start + right) / 2;
      const shift = 360 * Math.round((near - center) / 360);
      const distance = Math.abs(center + shift - near);
      if (!best || width < best.width || (width === best.width && distance < best.distance)) {
        best = { start, shift, width, distance };
      }
    }
    prefix = Math.max(prefix, end);
  }
  return best;
}

/** Fit all independent markers and continuous lines into one longitude window. */
export function wrapfit(input, opts = {}) {
  check(
    opts &&
      typeof opts === 'object' &&
      !Array.isArray(opts) &&
      Object.keys(opts).every((k) => ['near', 'segments', 'halfTurn'].includes(k)),
    'Unknown options.',
  );
  const { near = 0, segments = 'shortest', halfTurn = 'reject' } = opts;
  check(
    Number.isFinite(near) && Math.abs(near) <= 1e6,
    'Expected a reference longitude within ±1000000 degrees.',
  );
  check(['shortest', 'as-given'].includes(segments), 'Expected segments shortest or as-given.');
  check(['reject', 'east', 'west'].includes(halfTurn), 'Expected halfTurn reject, east or west.');
  const { layers, south, north } = readGeometry(input, { segments, halfTurn });
  const window = bestWindow(layers, near);
  let west = Infinity,
    east = -Infinity;
  const placed = layers.map(({ kind, path, latlngs, shift, start }) => {
    const offset = shift + window.shift + (start < window.start ? 360 : 0);
    for (const p of latlngs) {
      p[1] += offset;
      west = Math.min(west, p[1]);
      east = Math.max(east, p[1]);
    }
    return { kind, path, latlngs };
  });
  return {
    bounds: [
      [south, west],
      [north, east],
    ],
    span: east - west,
    centerLng: (west + east) / 2,
    layers: placed,
  };
}
