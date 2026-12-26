import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const out = path.join(process.cwd(), "public", "icons");
await mkdir(out, { recursive: true });

function svg(size, maskable) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size * (maskable ? 0.28 : 0.32);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${maskable ? 0 : size * 0.22}" fill="#101614"/>
  <circle cx="${cx}" cy="${cy + size * 0.02}" r="${r}" fill="#3dba8b"/>
  <circle cx="${cx - r * 0.32}" cy="${cy - r * 0.08}" r="${r * 0.11}" fill="#101614"/>
  <circle cx="${cx + r * 0.32}" cy="${cy - r * 0.08}" r="${r * 0.11}" fill="#101614"/>
  <circle cx="${cx - r * 0.28}" cy="${cy - r * 0.12}" r="${r * 0.04}" fill="#f4efe4"/>
  <circle cx="${cx + r * 0.36}" cy="${cy - r * 0.12}" r="${r * 0.04}" fill="#f4efe4"/>
  <path d="M${cx - r * 0.28} ${cy + r * 0.22} Q${cx} ${cy + r * 0.42} ${cx + r * 0.28} ${cy + r * 0.22}" fill="none" stroke="#101614" stroke-width="${Math.max(3, size * 0.025)}" stroke-linecap="round"/>
  <circle cx="${cx}" cy="${cy - r * 0.92}" r="${r * 0.16}" fill="#d4a054"/>
</svg>`;
}

async function writePng(name, size, maskable = false) {
  const buffer = await sharp(Buffer.from(svg(size, maskable))).png().toBuffer();
  await writeFile(path.join(out, name), buffer);
}

await writePng("icon-192.png", 192);
await writePng("icon-512.png", 512);
await writePng("icon-192-maskable.png", 192, true);
await writePng("icon-512-maskable.png", 512, true);
await writePng("apple-touch-icon.png", 180);
console.log("icons written");
