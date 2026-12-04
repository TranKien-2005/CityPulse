import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

/* Tải dữ liệu bản đồ OpenFreeMap để ứng dụng chạy được không cần mạng ngoài:
   - maps/{z}/{x}/{y}.pbf        lớp chi tiết z12–14 cho vùng trung tâm (khớp CITY.bounds)
   - maps/context/{z}/{x}/{y}.pbf lớp bối cảnh z9–11 phủ ~35 km quanh thành phố, lấp đường chân trời khi nhìn nghiêng 3D
   - maps/fonts/{font}/{range}.pbf bộ chữ cho nhãn bản đồ, đủ dải ký tự tiếng Việt */
const tilejson = 'https://tiles.openfreemap.org/backup_planet';
const response = await fetch(tilejson);
if (!response.ok) throw new Error(`TileJSON: ${response.status}`);
const source = await response.json();
const jobs = [];

const tile = (lon, lat, zoom) => {
  const n = 2 ** zoom;
  return [Math.floor(n * (lon + 180) / 360), Math.floor(n * (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2)];
};

function addTiles(zooms, [west, south, east, north], folder) {
  for (const zoom of zooms) {
    const [x0, y0] = tile(west, north, zoom);
    const [x1, y1] = tile(east, south, zoom);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        jobs.push({ uri: source.tiles[0].replace('{z}', zoom).replace('{x}', x).replace('{y}', y), path: `${folder}${zoom}/${x}/${y}.pbf`, tile: true });
      }
    }
  }
}

addTiles([12, 13, 14], [106.645, 10.747, 106.759, 10.829], '');
addTiles([9, 10, 11], [106.38, 10.45, 107.02, 11.1], 'context/');

const fonts = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'];
const ranges = ['0-255', '256-511', '512-767', '768-1023', '7680-7935', '7936-8191', '8192-8447'];
for (const font of fonts) {
  for (const range of ranges) {
    jobs.push({ uri: `https://tiles.openfreemap.org/fonts/${encodeURIComponent(font)}/${range}.pbf`, path: `fonts/${font}/${range}.pbf`, tile: false });
  }
}

const target = new URL('../web/public/maps/', import.meta.url);
async function worker() {
  for (let job = jobs.pop(); job; job = jobs.pop()) {
    const result = await fetch(job.uri);
    if (!result.ok) throw new Error(`${job.uri}: ${result.status}`);
    const bytes = Buffer.from(await result.arrayBuffer());
    const data = job.tile && bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes;
    const path = fileURLToPath(new URL(encodeURI(job.path), target));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }
}

await Promise.all(Array.from({ length: 6 }, worker));
await writeFile(new URL('source.json', target), `${JSON.stringify({
  tiles: source.tiles, attribution: source.attribution, license: 'ODbL 1.0',
}, null, 2)}\n`);
console.log('OpenFreeMap tiles and glyphs saved.');
