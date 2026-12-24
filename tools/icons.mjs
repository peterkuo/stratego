// Custom Stratego shield & flag emblem icon generator (zero external dependencies)
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const nx = (x + 0.5) / n - 0.5;
      const ny = (y + 0.5) / n - 0.5;
      // Shield silhouette
      const inTop = ny >= -0.34 && ny <= 0.05 && Math.abs(nx) <= 0.28;
      const inBottom = ny > 0.05 && ny <= 0.36 && Math.abs(nx) <= 0.28 * (1 - (ny - 0.05) / 0.34);
      const inShield = inTop || inBottom;
      const borderTop = ny >= -0.30 && ny <= 0.05 && Math.abs(nx) <= 0.24;
      const borderBottom = ny > 0.05 && ny <= 0.31 && Math.abs(nx) <= 0.24 * (1 - (ny - 0.05) / 0.29);
      const innerShield = borderTop || borderBottom;
      // Flag pole + pennant inside shield
      const pole = Math.abs(nx + 0.09) < 0.022 && ny >= -0.20 && ny <= 0.20;
      const pennant = nx >= -0.07 && nx <= 0.14 && ny >= -0.20 && ny <= -0.02 && (ny + 0.20) <= 0.18 * (1 - (nx + 0.07) / 0.26) + 0.06;
      const ink = (inShield && !innerShield) || pole || pennant;
      const color = ink ? 0xf4f1e8 : 0x38574a;
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
