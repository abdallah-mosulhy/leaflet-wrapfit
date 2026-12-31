const $ = (id) => document.getElementById(id);
const samples = {
  tracks: {
    type: 'GeometryCollection',
    geometries: [
      {
        type: 'LineString',
        coordinates: [
          [175, -17],
          [177.8, -17.4],
          [179.8, -16.5],
          [-178, -17.1],
          [-176, -18],
        ],
      },
      {
        type: 'LineString',
        coordinates: [
          [-177, -19],
          [-179.5, -18.1],
          [178.3, -19.2],
          [176.5, -18.6],
        ],
      },
      {
        type: 'MultiPoint',
        coordinates: [
          [178.5, -16],
          [-178.8, -19.7],
        ],
      },
    ],
  },
  markers: {
    type: 'MultiPoint',
    coordinates: [
      [179, 1],
      [-179, 1.5],
    ],
  },
  loop: {
    type: 'LineString',
    coordinates: [
      [0, -20],
      [120, 10],
      [-120, 30],
      [0, 15],
    ],
  },
};
const degree = (x) => Number(x.toFixed(6)) + '°';
const fmt = (x) => Number(x.toFixed(6));
function mapPanel(id, color) {
  const map = L.map(id + 'Map', {
    zoomSnap: 0.1,
    zoomAnimation: false,
    fadeAnimation: false,
    attributionControl: true,
    minZoom: -9,
    maxZoom: 18,
    scrollWheelZoom: false,
  });
  const guides = L.layerGroup().addTo(map);
  const marks = L.layerGroup().addTo(map);
  function grid() {
    guides.clearLayers();
    const b = map.getBounds(),
      west = b.getWest(),
      east = b.getEast(),
      north = b.getNorth(),
      south = b.getSouth();
    const unit = (east - west) / 6;
    const step =
      [
        0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30,
        60, 90, 180, 360, 720, 1440, 2880, 5760, 11520, 23040, 46080,
      ].find((x) => x >= unit) || 92160;
    const guide = { weight: 1, interactive: false, color: '#345360', opacity: 0.75 };
    for (let y = Math.ceil(south / step) * step; y < north; y += step) {
      L.polyline(
        [
          [y, west],
          [y, east],
        ],
        guide,
      ).addTo(guides);
    }
    for (let x = Math.ceil(west / step) * step; x < east; x += step) {
      const seam = Math.abs(Math.abs(x % 360) - 180) < 1e-7;
      const lng = seam ? 180 : ((((x + 180) % 360) + 360) % 360) - 180;
      L.polyline(
        [
          [south, x],
          [north, x],
        ],
        seam ? { ...guide, weight: 2, color: '#ffcb75', dashArray: '5 6' } : guide,
      ).addTo(guides);
      const top = map.containerPointToLatLng([0, 22]).lat;
      L.marker([top, x], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: seam ? 'coord seam' : 'coord',
          html: degree(lng),
          iconSize: [90, 20],
        }),
      }).addTo(guides);
    }
    marks.eachLayer((l) => l.bringToFront());
  }
  map.on('moveend', grid);
  let active;
  function fit() {
    map.invalidateSize({ pan: false });
    map.fitBounds(active, { padding: [42, 48], maxZoom: 15, animate: false });
    grid();
  }
  function display(layers, bounds) {
    marks.clearLayers();
    active = bounds;
    fit();
    for (const l of layers) {
      if (l.kind === 'line')
        L.polyline(l.latlngs, { color, weight: 4, opacity: 1, smoothFactor: 0 }).addTo(marks);
      for (const p of l.latlngs)
        L.circleMarker(p, {
          radius: l.kind === 'point' ? 6 : 4,
          weight: 2,
          color: '#102c37',
          fillColor: l.kind === 'point' ? '#fff' : color,
          fillOpacity: 1,
        }).addTo(marks);
    }
    $(id + 'Span').textContent = degree(bounds[1][1] - bounds[0][1]) + ' wide';
    $(id + 'Bounds').textContent = 'fitBounds(' + JSON.stringify(bounds.map((r) => r.map(fmt))) + ')';
  }
  return { display, fit };
}
const raw = mapPanel('raw', '#ff967c'),
  fit = mapPanel('fit', '#5bf0ca');
function draw(input, key) {
  const result = wrapfit(input, { near: Number($('near').value) });
  const layers = result.layers.map((l) => {
    const coords = l.path
      .slice(1)
      .split('/')
      .reduce((g, p) => g[p], input);
    return { kind: l.kind, latlngs: (l.kind === 'point' ? [coords] : coords).map(([x, y]) => [y, x]) };
  });
  const positions = layers.flatMap((l) => l.latlngs);
  if (positions.length > 2000 || positions.some((p) => Math.abs(p[0]) > 85) || result.span > 720)
    throw new Error('Demo limit exceeded. Use up to 2,000 vertices within ±85° latitude and a 720° span.');
  const rawBounds = L.latLngBounds(positions);
  raw.display(layers, [
    [rawBounds.getSouth(), rawBounds.getWest()],
    [rawBounds.getNorth(), rawBounds.getEast()],
  ]);
  fit.display(result.layers, result.bounds);
  $('output').textContent = JSON.stringify(result, null, 2);
  $('note').textContent =
    key === 'loop'
      ? 'One full turn needs 360° of longitude.'
      : positions.length +
        ' positions · ' +
        layers.length +
        ' components · midpoint ' +
        degree(result.centerLng);
  $('warning').textContent = '';
  for (const k of Object.keys(samples)) $(k).setAttribute('aria-pressed', String(key === k));
  current = { input, key };
}
let current;
for (const [key, data] of Object.entries(samples)) {
  $(key).onclick = () => {
    $('source').value = JSON.stringify(data, null, 2);
    draw(data, key);
  };
}
$('apply').onclick = () => {
  try {
    if ($('source').value.length > 500000) throw new Error('Demo input limited to 500,000 characters.');
    draw(JSON.parse($('source').value), 'custom');
  } catch (e) {
    $('warning').textContent = e instanceof SyntaxError ? 'Invalid JSON.' : e.message;
  }
};
$('near').onchange = () => draw(current.input, current.key);
$('reset').onclick = () => {
  raw.fit();
  fit.fit();
};
$('tracks').click();
