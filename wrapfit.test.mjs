import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrapfit } from './wrapfit.mjs';

const line = (...longitudes) => ({ type: 'LineString', coordinates: longitudes.map((x) => [x, 0]) });
const points = (...longitudes) => ({ type: 'MultiPoint', coordinates: longitudes.map((x) => [x, 0]) });
const group = (...geometries) => ({ type: 'GeometryCollection', geometries });
const xs = (layer) => layer.latlngs.map((x) => x[1]);

test('two markers at the date line share the camera window', () => {
  const out = wrapfit({
    type: 'MultiPoint',
    coordinates: [
      [179, 15],
      [-179, 10],
    ],
  });
  assert.deepEqual(out.bounds, [
    [10, 179],
    [15, 181],
  ]);
  assert.deepEqual(out.layers.map(xs), [[179], [181]]);
  assert.equal(out.span, 2);
});
test('choose the compact window nearest the current world copy', () => {
  const x = wrapfit(points(179, -179), { near: -535 });
  assert.deepEqual(x.layers.map(xs), [[-541], [-539]]);
  assert.equal(x.centerLng, -540);
});
test('ordinary routes remain in the same world', () => {
  const x = wrapfit(line(-12, 15, 22));
  assert.deepEqual(xs(x.layers[0]), [-12, 15, 22]);
});
test('repeated east and west crossings preserve original vertex order', () => {
  const x = wrapfit(line(179, -179, 177, -177, 179), { near: 180 });
  assert.deepEqual(xs(x.layers[0]), [179, 181, 177, 183, 179]);
});
test('a completed world loop cannot be collapsed into a point envelope', () => {
  const x = wrapfit(line(0, 120, -120, 0));
  assert.equal(x.span, 360);
  assert.equal(wrapfit(points(0, 120, -120, 0)).span, 240);
});
test('a long route has an interior even where it has no vertices', () => {
  const x = wrapfit(group(line(-160, 0, 160), points(-150, 130)));
  assert.equal(x.span, 320);
  assert.ok(wrapfit(points(-160, 0, 160, -150, 130)).span < 320);
});
test('preserves accumulated turns of a moving route', () => {
  const x = wrapfit(group(line(0, -120, 120, 0, -120, 120, 0), points(179)));
  assert.equal(x.span, 720);
  const v = xs(x.layers[0]);
  assert.equal(v.at(-1) - v[0], -720);
});
test('alternate 180-degree representations coincide', () => {
  assert.equal(wrapfit(line(-180, 180, -180)).span, 0);
});
test('exact half-turns need an explicit decision', () => {
  const g = line(20, -160, 20);
  assert.throws(() => wrapfit(g), /180-degree/);
  for (const [h, step] of [
    ['east', 180],
    ['west', -180],
  ]) {
    const result = xs(wrapfit(g, { halfTurn: h }).layers[0]);
    assert.equal(result[1] - result[0], step);
    assert.equal(result[2] - result[1], step);
  }
});
test('literal mode preserves deliberately long edges', () => {
  assert.equal(wrapfit(line(179, -179), { segments: 'as-given' }).span, 358);
  assert.equal(wrapfit(line(12, 372, 732), { segments: 'as-given' }).span, 720);
});
test('supports split antimeridian lines with duplicated end positions', () => {
  const g = {
    type: 'MultiLineString',
    coordinates: [
      [
        [179, 2],
        [180, 3],
      ],
      [
        [-180, 3],
        [-179, 4],
      ],
    ],
  };
  const x = wrapfit(g);
  assert.deepEqual(x.layers[0].latlngs.at(-1), x.layers[1].latlngs[0]);
  assert.equal(x.span, 2);
});
test('nested features preserve paths, altitudes and input', () => {
  const g = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { private: 1 },
        geometry: group({ type: 'Point', coordinates: [29, 31, 42] }, line(20, 21)),
      },
    ],
  };
  const original = structuredClone(g);
  const result = wrapfit(g);
  assert.deepEqual(result.layers[0], {
    kind: 'point',
    path: '/features/0/geometry/geometries/0/coordinates',
    latlngs: [[31, 29, 42]],
  });
  result.layers[0].latlngs[0][1] = 0;
  assert.deepEqual(g, original);
  assert.ok(!JSON.stringify(result).includes('private'));
});
test('equal interval starts are evaluated as a group', () => {
  assert.equal(wrapfit(group(line(170, -120), line(170, 179), points(170, -145))).span, 70);
});
test('tie in marker span is resolved near requested longitude', () => {
  assert.equal(wrapfit(points(0, 180), { near: 100 }).centerLng, 90);
  assert.equal(wrapfit(points(0, 180), { near: -70 }).centerLng, -90);
});
test('already wrapped input must be explicitly requested', () => {
  assert.throws(() => wrapfit(line(175, 190)), /longitude/);
  assert.equal(wrapfit(line(175, 190), { segments: 'as-given' }).span, 15);
});
test('rejects empty, malformed and unsupported geometry', () => {
  for (const g of [
    null,
    group(),
    points(),
    line(3),
    { type: 'Polygon', coordinates: [] },
    { type: 'Feature', geometry: null },
    { type: 'Point', coordinates: [1, 95] },
    { type: 'Point', coordinates: [2, 1, Infinity] },
    line(1, '2'),
    { type: 'FeatureCollection', features: [line(1, 2)] },
  ])
    assert.throws(() => wrapfit(g), RangeError);
});
test('fails explicitly on invalid options and cyclic collections', () => {
  for (const opt of [{ near: Infinity }, { halfTurn: true }, { segments: 'auto' }, { neer: 180 }, null])
    assert.throws(() => wrapfit(line(1, 2), opt));
  const a = group();
  a.geometries.push(a);
  assert.throws(() => wrapfit(a), /nested/);
});
test('large line avoids spreading input into function arguments', () => {
  const coordinates = Array.from({ length: 150000 }, (_, i) => [i % 2 === 0 ? 179 : -179, 2]);
  assert.equal(wrapfit({ type: 'LineString', coordinates }).span, 2);
});

function reference(routes, near) {
  // Independent exhaustive placement. For our generated inputs each span is
  // <= 270 degrees and starts in [-180,180]. Fix the first world and search
  // the others within two copies, then move each full solution near the map.
  let width = Infinity,
    distance = Infinity;
  function visit(i, lo, hi) {
    if (i === routes.length) {
      const d = hi - lo,
        center = (hi + lo) / 2;
      const away = Math.min(...[-3, -2, -1, 0, 1, 2, 3].map((n) => Math.abs(center + 360 * n - near)));
      if (d < width || (d === width && away < distance)) {
        width = d;
        distance = away;
      }
      return;
    }
    const [x, y] = routes[i];
    for (const s of i === 0 ? [0] : [-720, -360, 0, 360, 720])
      visit(i + 1, Math.min(lo, x + s), Math.max(hi, y + s));
  }
  visit(0, Infinity, -Infinity);
  return { width, distance };
}

test('800 generated line sets agree with exhaustive world placement', () => {
  let seed = 1223;
  const pick = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  const canonical = (x) => ((((x + 180) % 360) + 360) % 360) - 180;
  for (let i = 0; i < 800; i++) {
    const near = pick(721) - 360;
    const intervals = Array.from({ length: 1 + pick(4) }, () => {
      const x = pick(360) - 180;
      return [x, x + pick(271)];
    });
    const layers = intervals.map(([x, y]) => line(x, canonical((x + y) / 2), canonical(y)));
    const out = wrapfit(group(...layers), { near });
    assert.deepEqual(
      { width: out.span, distance: Math.abs(out.centerLng - near) },
      reference(intervals, near),
    );
    for (const [idx, l] of out.layers.entries()) {
      const [x, y] = intervals[idx];
      const coords = xs(l);
      assert.equal(coords[2] - coords[0], y - x);
      assert.ok(coords.every((v) => v >= out.bounds[0][1] && v <= out.bounds[1][1]));
      assert.equal(Math.abs(coords[0] - x) % 360, 0);
    }
  }
});
