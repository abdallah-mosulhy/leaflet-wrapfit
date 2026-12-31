const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const { readFileSync } = require('node:fs');
let browser, page;
const errors = [];
before(async () => {
  browser = await chromium.launch({ headless: true, channel: process.env.LEAFLET_BROWSER || undefined });
  page = await browser.newPage({ viewport: { width: 1300, height: 875 } });
  page.setDefaultTimeout(4000);
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url());
  });
  await page.goto(pathToFileURL(resolve('dist/wrapfit.html')).href);
});
after(async () => {
  await browser?.close();
  assert.deepEqual(errors, []);
});
test('both real Leaflet maps show the same synthetic vertices with different framing', async () => {
  await page.waitForSelector('#fitMap .leaflet-overlay-pane path[fill-opacity="1"]');
  assert.equal(await page.evaluate(() => L.version), '1.9.4');
  assert.equal(await page.innerText('#rawSpan'), '359.3° wide');
  assert.equal(await page.innerText('#fitSpan'), '9° wide');
  for (const id of ['rawMap', 'fitMap'])
    assert.equal(await page.locator('#' + id + ' path[fill-opacity="1"]').count(), 11);
  if (process.env.LEAFLET_PREVIEW === '1') await page.screenshot({ path: 'preview.png' });
});
test('world copy choice moves both marker coordinates and bounds', async () => {
  await page.click('#markers');
  await page.selectOption('#near', '-180');
  const out = JSON.parse(await page.textContent('#output'));
  assert.equal(out.centerLng, -180);
  assert.deepEqual(out.bounds, [
    [1, -181],
    [1.5, -179],
  ]);
  assert.deepEqual(
    out.layers.map((l) => l.latlngs[0][1]),
    [-181, -179],
  );
});
test('literal input loop stays a full world wide', async () => {
  await page.click('#loop');
  assert.equal(await page.innerText('#fitSpan'), '360° wide');
  await page.click('#reset');
});
test('custom geometry, unsupported polygon and broken JSON', async () => {
  await page.getByText('Try your own GeoJSON').click();
  for (const [value, message] of [
    ['{}', 'Expected'],
    ['{', 'Invalid JSON'],
    ['{"type":"Polygon","coordinates":[]}', 'Expected'],
  ]) {
    await page.fill('#source', value);
    await page.click('#apply');
    assert.ok((await page.innerText('#warning')).includes(message));
  }
  await page.fill('#source', '{"type":"LineString","coordinates":[[178,1],[-179,3]]}');
  await page.click('#apply');
  assert.equal(await page.innerText('#fitSpan'), '3° wide');
  assert.equal(await page.innerText('#warning'), '');
});
test('mobile refit keeps all round markers visible within both maps', async () => {
  await page.click('#tracks');
  for (const width of [320, 390, 820, 1270]) {
    await page.setViewportSize({ width, height: 900 });
    await page.click('#reset');
    const state = await page.evaluate(() => {
      const markers = [...document.querySelectorAll('.map path[fill-opacity="1"]')];
      return {
        width: document.documentElement.scrollWidth,
        count: markers.length,
        inside: markers.every((m) => {
          const p = m.getBoundingClientRect(),
            box = m.closest('.map').getBoundingClientRect();
          return p.left >= box.left && p.right <= box.right && p.top >= box.top && p.bottom <= box.bottom;
        }),
      };
    });
    assert.equal(state.count, 22);
    assert.equal(state.width, width);
    assert.ok(state.inside, 'markers escaped at width ' + width);
  }
});
test('Leaflet fitBounds contains all vertices over 100 generated frames', async () => {
  const { wrapfit } = await import('./wrapfit.mjs');
  const frames = Array.from({ length: 100 }, (_, i) => {
    const start = ((i * 7) % 360) - 180;
    const coords = Array.from({ length: 6 }, (_, j) => [
      ((start + j * 43 + 180) % 360) - 180,
      ((i * 31 + j * 19) % 140) - 70,
    ]);
    return wrapfit(
      {
        type: 'GeometryCollection',
        geometries: [
          { type: 'LineString', coordinates: coords },
          {
            type: 'MultiPoint',
            coordinates: [
              [177, -1],
              [-178, 2],
            ],
          },
        ],
      },
      { near: i * 10 - 500 },
    );
  });
  const outside = await page.evaluate((items) => {
    const div = document.createElement('div');
    div.style.cssText = 'height:400px;width:720px';
    document.body.append(div);
    const map = L.map(div, { minZoom: -3, maxZoom: 17, zoomAnimation: false, zoomSnap: 0.1 });
    let count = 0;
    for (const frame of items) {
      map.fitBounds(frame.bounds, { padding: [30, 30], animate: false });
      for (const layer of frame.layers)
        for (const pt of layer.latlngs) {
          const p = map.latLngToContainerPoint(pt);
          if (p.x < 0 || p.x > 720 || p.y < 0 || p.y > 400) count++;
        }
    }
    map.remove();
    div.remove();
    return count;
  }, frames);
  assert.equal(outside, 0);
});
test('bundle retains runtime license notice', () => {
  const doc = readFileSync('dist/wrapfit.html', 'utf8');
  assert.ok(
    doc.includes('BSD 2-Clause License') &&
      doc.includes('Volodymyr Agafonkin') &&
      doc.includes('MIT License'),
  );
});
