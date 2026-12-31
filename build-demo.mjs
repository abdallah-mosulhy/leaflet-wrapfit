import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const leaflet = 'node_modules/leaflet/';
const text = read('demo.template.html')
  .replace('/*LICENSES*/', () =>
    [read('LICENSE'), read(leaflet + 'LICENSE')]
      .join('\n')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;'),
  )
  .replace('/*LEAFCSS*/', () =>
    read(leaflet + 'dist/leaflet.css').replace(/background-image:\s*url\(images\/.*?\);/g, ''),
  )
  .replace('/*LEAFJS*/', () => read(leaflet + 'dist/leaflet.js').replace(/\/\/# sourceMappingURL=.*/g, ''))
  .replace('/*WRAPFIT*/', () => read('wrapfit.mjs'))
  .replace('/*DEMO*/', () => read('demo.js'));
mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('dist/wrapfit.html', import.meta.url), text);
