'use strict';
// Dessine l'icône (une dalle éclairée par la tranche) et produit icon.png + icon.ico, sans dépendance.
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

const FACES = [
  // polygones sur une grille de 100 x 100
  {
    pts: [
      [30, 14],
      [58, 8],
      [58, 92],
      [30, 86],
    ],
    color: [233, 230, 223],
  },
  {
    pts: [
      [58, 8],
      [72, 16],
      [72, 84],
      [58, 92],
    ],
    color: [240, 85, 58],
  },
];
const inside = (pts, x, y) => {
  let r = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
};
const inBase = (x, y) => {
  const r = 16,
    dx = Math.max(r - x, x - (100 - r), 0),
    dy = Math.max(r - y, y - (100 - r), 0);
  return dx * dx + dy * dy <= r * r;
};

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size),
    n = 4;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let c = [0, 0, 0],
        a = 0;
      for (let i = 0; i < n * n; i++) {
        const u = ((x + ((i % n) + 0.5) / n) / size) * 100,
          v = ((y + (Math.floor(i / n) + 0.5) / n) / size) * 100;
        if (!inBase(u, v)) continue;
        const col = FACES.find((f) => inside(f.pts, u, v))?.color || [29, 32, 34];
        c = c.map((k, j) => k + col[j]);
        a++;
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      if (a)
        c.forEach((k, j) => {
          raw[o + j] = Math.round(k / a);
        });
      raw[o + 3] = Math.round((a / (n * n)) * 255);
    }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]),
      len = Buffer.alloc(4),
      crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8;
  head[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const images = [16, 24, 32, 48, 64, 256].map((s) => [s, png(s)]);
const header = Buffer.alloc(6 + images.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(([s, b], i) => {
  const o = 6 + i * 16;
  header[o] = s % 256;
  header[o + 1] = s % 256;
  header.writeUInt16LE(1, o + 4);
  header.writeUInt16LE(32, o + 6);
  header.writeUInt32LE(b.length, o + 8);
  header.writeUInt32LE(offset, o + 12);
  offset += b.length;
});
const ui = path.join(__dirname, '..', 'src', 'ui');
fs.writeFileSync(path.join(ui, 'icon.png'), images.at(-1)[1]);
fs.writeFileSync(path.join(ui, 'icon.ico'), Buffer.concat([header, ...images.map((i) => i[1])]));
