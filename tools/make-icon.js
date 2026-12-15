// 生成托盘图标（纯 Node 手写 PNG 编码，不引入依赖）
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, painter) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const px = painter(x, y, size);
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = px[0]; raw[i + 1] = px[1]; raw[i + 2] = px[2]; raw[i + 3] = px[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// 绿色圆底 + 嫩芽（茎 + 两片叶子）
function paint(x, y, size) {
  const cx = size / 2, cy = size / 2;
  const dx = x - cx + 0.5, dy = y - cy + 0.5;
  if (Math.sqrt(dx * dx + dy * dy) > size / 2 - 0.5) return [0, 0, 0, 0];

  let col = [110, 182, 60];
  if (Math.sqrt((dx + size * 0.14) ** 2 + (dy + size * 0.16) ** 2) < size * 0.32) col = [150, 208, 100];

  // 茎
  if (Math.abs(dx) < size * 0.055 && dy > -size * 0.06 && dy < size * 0.28) col = [58, 128, 36];

  const leaf = (lx, ly, rx, ry, ang) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const px = dx - lx, py = dy - ly;
    const ex = px * ca + py * sa, ey = -px * sa + py * ca;
    return (ex * ex) / (rx * rx) + (ey * ey) / (ry * ry) <= 1;
  };
  if (leaf(-size * 0.15, -size * 0.10, size * 0.19, size * 0.10, -0.45)) col = [78, 160, 48];
  if (leaf(size * 0.15, -size * 0.10, size * 0.19, size * 0.10, 0.45)) col = [78, 160, 48];

  return [col[0], col[1], col[2], 255];
}

const out = path.join(__dirname, '..', 'assets');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'tray.png'), png(32, paint));
fs.writeFileSync(path.join(out, 'icon.png'), png(256, paint));
console.log('图标已生成：assets/tray.png (32px) / assets/icon.png (256px)');
