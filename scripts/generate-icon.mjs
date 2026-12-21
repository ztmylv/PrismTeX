/**
 * Generates multi-resolution PrismTeX desktop icons:
 * - build/icon.png (512x512 RGBA PNG)
 * - build/icon.ico (Windows ICO with 256px PNG + 128/64/48/32/16px 32-bit BGRA BMP DIBs)
 *
 * Pure Node.js (zero external native dependencies) using 4x4 supersampled
 * analytical signed-distance-field rendering matching PrismLogo.tsx.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const buildDir = path.join(rootDir, 'build');

fs.mkdirSync(buildDir, { recursive: true });

// ---------------------------------------------------------------------------
// Analytical 2D SDF Helpers
// ---------------------------------------------------------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Signed distance to a rounded rectangle centered at (0,0) with half-extents (bx, by) and radius r. */
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

/** Unsigned distance from point (px,py) to line segment (ax,ay)-(bx,by). */
function distToSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/** Signed distance to triangle (ax,ay), (bx,by), (cx,cy) — negative inside. */
function sdTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const e0x = bx - ax, e0y = by - ay;
  const e1x = cx - bx, e1y = cy - by;
  const e2x = ax - cx, e2y = ay - cy;

  const v0x = px - ax, v0y = py - ay;
  const v1x = px - bx, v1y = py - by;
  const v2x = px - cx, v2y = py - cy;

  const pq0x = v0x - e0x * clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const pq0y = v0y - e0y * clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);

  const pq1x = v1x - e1x * clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const pq1y = v1y - e1y * clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);

  const pq2x = v2x - e2x * clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);
  const pq2y = v2y - e2y * clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);

  const s = Math.sign(e0x * e2y - e0y * e2x);

  const d0 = pq0x * pq0x + pq0y * pq0y;
  const d1 = pq1x * pq1x + pq1y * pq1y;
  const d2 = pq2x * pq2x + pq2y * pq2y;
  const minD = Math.min(d0, d1, d2);

  const s0 = s * (v0x * e0y - v0y * e0x);
  const s1 = s * (v1x * e1y - v1y * e1x);
  const s2 = s * (v2x * e2y - v2y * e2x);
  const minS = Math.min(s0, s1, s2);

  return -Math.sqrt(minD) * Math.sign(minS);
}

/** Premultiplied alpha-over compositing helper. */
function blendOver(dst, sr, sg, sb, sa) {
  if (sa <= 0) return;
  const inv = 1 - sa;
  dst[0] = sr * sa + dst[0] * inv;
  dst[1] = sg * sa + dst[1] * inv;
  dst[2] = sb * sa + dst[2] * inv;
  dst[3] = sa + dst[3] * inv;
}

/**
 * Renders the PrismTeX icon at `size x size` RGBA pixels (Uint8Array).
 * Matches PrismLogo.tsx geometry on a dark obsidian Liquid Glass rounded-squircle badge.
 */
function renderIconRGBA(size) {
  const buf = new Uint8Array(size * size * 4);
  const ss = size <= 32 ? 6 : 4; // Extra supersampling at small icon sizes
  const invSs = 1 / ss;
  const invSamples = 1 / (ss * ss);

  // Adaptive stroke boost for tiny taskbar/tray resolutions so lines stay crisp
  const strokeScale = size <= 16 ? 1.55 : size <= 32 ? 1.25 : size <= 48 ? 1.1 : 1.0;

  // Map PrismLogo.tsx 16x16 viewBox into normalized badge coordinates [-1, 1]
  // PrismLogo triangle: (8, 1.75) -> (14, 12.75) -> (2, 12.75)
  const mapX = (vx) => ((vx - 8) / 8) * 0.66;
  const mapY = (vy) => ((vy - 7.65) / 8) * 0.66;

  const topX = mapX(8), topY = mapY(1.75);
  const rightX = mapX(14), rightY = mapY(12.75);
  const leftX = mapX(2), leftY = mapY(12.75);
  const axisEndX = mapX(9.9), axisEndY = mapY(12.75);

  const r0x = mapX(1.1), r0y = mapY(8.55);
  const r1x = mapX(5.25), r1y = mapY(7.4);
  const r2x = mapX(9.2), r2y = mapY(8.75);
  const r3x = mapX(14.75), r3y = mapY(7.45);

  const aaWidth = 2.0 / size;
  const prismStroke = 0.044 * strokeScale;
  const axisStroke = 0.032 * strokeScale;
  const rayStroke = 0.034 * strokeScale;

  const sampleColor = [0, 0, 0, 0];

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let ar = 0, ag = 0, ab = 0, aa = 0;

      for (let sy = 0; sy < ss; sy++) {
        const ny = ((py + (sy + 0.5) * invSs) / size) * 2 - 1;
        for (let sx = 0; sx < ss; sx++) {
          const nx = ((px + (sx + 0.5) * invSs) / size) * 2 - 1;

          // 1. Rounded-squircle obsidian badge
          const dBadge = sdRoundedBox(nx, ny, 0.88, 0.88, 0.40);
          const badgeMask = 1 - smoothstep(-aaWidth, aaWidth, dBadge);
          if (badgeMask <= 0.0005) continue;

          // Obsidian glass base gradient (subtle cool slate top-left to deep obsidian bottom-right)
          const radial = Math.hypot(nx + 0.32, ny + 0.42);
          const grad = clamp(1 - radial * 0.68, 0, 1);
          const bgR = 11 + grad * 18;
          const bgG = 15 + grad * 24;
          const bgB = 26 + grad * 38;

          sampleColor[0] = bgR;
          sampleColor[1] = bgG;
          sampleColor[2] = bgB;
          sampleColor[3] = 1;

          // Subtle soft cool aurora highlight behind prism center
          const glowDist = Math.hypot(nx * 0.9, ny * 0.95);
          const centerGlow = Math.exp(-glowDist * glowDist * 4.2) * 0.22;
          blendOver(sampleColor, 118, 178, 255, centerGlow);

          // Top-left Fresnel glass bevel sheen inside badge
          const rimBand = smoothstep(-0.075, -0.012, dBadge) * (1 - smoothstep(-0.012, 0.008, dBadge));
          const dirLight = clamp((-nx * 0.65 - ny * 0.75 + 0.45) * 0.72, 0, 1);
          const bottomBounce = clamp((nx * 0.5 + ny * 0.6 - 0.35) * 0.35, 0, 1);
          const rimAlpha = rimBand * (0.09 + dirLight * 0.42 + bottomBounce * 0.14);
          blendOver(sampleColor, 228, 238, 255, rimAlpha);

          // Inner subtle top glass reflection arc
          const sheenArc = clamp(1 - Math.hypot(nx * 0.75 + 0.15, ny + 0.85) * 1.15, 0, 1);
          blendOver(sampleColor, 255, 255, 255, sheenArc * sheenArc * 0.08);

          // 2. Prism interior translucent frosted facet fill
          const dTri = sdTriangle(nx, ny, topX, topY, rightX, rightY, leftX, leftY);
          const triInside = 1 - smoothstep(-aaWidth, aaWidth, dTri);
          if (triInside > 0) {
            // Left facet slightly cooler/brighter, right facet slightly deeper glass
            const facetSplit = nx - (topX + ((ny - topY) / (axisEndY - topY)) * (axisEndX - topX));
            if (facetSplit < 0) {
              blendOver(sampleColor, 224, 236, 255, triInside * 0.14);
            } else {
              blendOver(sampleColor, 148, 192, 255, triInside * 0.08);
            }
          }

          // 3. Incident & refracted optical light ray
          const dRayIn = distToSegment(nx, ny, r0x, r0y, r1x, r1y);
          const dRayMid = distToSegment(nx, ny, r1x, r1y, r2x, r2y);
          const dRayOut = distToSegment(nx, ny, r2x, r2y, r3x, r3y);

          const rayInAlpha = (1 - smoothstep(rayStroke - aaWidth, rayStroke + aaWidth, dRayIn)) * 0.76;
          const rayMidAlpha = (1 - smoothstep(rayStroke * 0.92 - aaWidth, rayStroke * 0.92 + aaWidth, dRayMid)) * 0.62;
          const rayOutAlpha = (1 - smoothstep(rayStroke - aaWidth, rayStroke + aaWidth, dRayOut)) * 0.92;

          // Subtle optical glow around exiting ray
          const rayOutGlow = Math.exp(-(dRayOut * dRayOut) / (0.011)) * 0.22;
          blendOver(sampleColor, 125, 200, 255, rayOutGlow);
          blendOver(sampleColor, 226, 236, 248, rayInAlpha);
          blendOver(sampleColor, 210, 230, 255, rayMidAlpha);
          blendOver(sampleColor, 186, 224, 255, rayOutAlpha);

          // 4. Internal optical refraction axis
          const dAxis = distToSegment(nx, ny, topX, topY, axisEndX, axisEndY);
          const axisAlpha = (1 - smoothstep(axisStroke - aaWidth, axisStroke + aaWidth, dAxis)) * 0.54;
          blendOver(sampleColor, 232, 240, 252, axisAlpha);

          // 5. Outer geometric monochrome prism silhouette stroke
          const dTriEdge = Math.abs(dTri);
          const triStrokeAlpha = (1 - smoothstep(prismStroke - aaWidth, prismStroke + aaWidth, dTriEdge)) * 0.97;
          blendOver(sampleColor, 244, 247, 252, triStrokeAlpha);

          // Accumulate premultiplied sample with badge outer mask
          ar += sampleColor[0] * badgeMask;
          ag += sampleColor[1] * badgeMask;
          ab += sampleColor[2] * badgeMask;
          aa += badgeMask;
        }
      }

      const finalA = aa * invSamples;
      const idx = (py * size + px) * 4;
      if (finalA > 0.0005) {
        buf[idx] = clamp(Math.round((ar * invSamples) / finalA), 0, 255);
        buf[idx + 1] = clamp(Math.round((ag * invSamples) / finalA), 0, 255);
        buf[idx + 2] = clamp(Math.round((ab * invSamples) / finalA), 0, 255);
        buf[idx + 3] = clamp(Math.round(finalA * 255), 0, 255);
      }
    }
  }

  return buf;
}

// ---------------------------------------------------------------------------
// Minimal Zero-Dependency PNG Encoder (RGBA 8-bit)
// ---------------------------------------------------------------------------

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  // Prepend filter byte 0 (None) to each scanline
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Windows ICO Encoder (256px PNG + <=128px 32-bit BGRA BMP DIB + 1bpp AND mask)
// ---------------------------------------------------------------------------

function encodeIcoBmpDib(size, rgba) {
  const headerSize = 40;
  const xorSize = size * size * 4;
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andSize = andRowBytes * size;
  const dib = Buffer.alloc(headerSize + xorSize + andSize);

  // BITMAPINFOHEADER
  dib.writeUInt32LE(headerSize, 0); // biSize
  dib.writeInt32LE(size, 4); // biWidth
  dib.writeInt32LE(size * 2, 8); // biHeight (doubled for XOR + AND mask)
  dib.writeUInt16LE(1, 12); // biPlanes
  dib.writeUInt16LE(32, 14); // biBitCount
  dib.writeUInt32LE(0, 16); // biCompression = BI_RGB
  dib.writeUInt32LE(xorSize + andSize, 20); // biSizeImage

  // XOR bitmap: bottom-up BGRA
  let dstOff = headerSize;
  for (let y = size - 1; y >= 0; y--) {
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4;
      dib[dstOff++] = rgba[src + 2]; // B
      dib[dstOff++] = rgba[src + 1]; // G
      dib[dstOff++] = rgba[src]; // R
      dib[dstOff++] = rgba[src + 3]; // A
    }
  }

  // AND mask: bottom-up 1bpp (1 = transparent, 0 = opaque)
  const andBase = headerSize + xorSize;
  for (let y = size - 1; y >= 0; y--) {
    const rowOff = andBase + (size - 1 - y) * andRowBytes;
    for (let x = 0; x < size; x++) {
      const a = rgba[(y * size + x) * 4 + 3];
      if (a < 128) {
        dib[rowOff + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }

  return dib;
}

function encodeICO(entries) {
  const count = entries.length;
  const dirHeader = Buffer.alloc(6);
  dirHeader.writeUInt16LE(0, 0); // reserved
  dirHeader.writeUInt16LE(1, 2); // type = 1 (icon)
  dirHeader.writeUInt16LE(count, 4);

  const dirEntries = Buffer.alloc(count * 16);
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i++) {
    const { size, data } = entries[i];
    const base = i * 16;
    dirEntries[base] = size >= 256 ? 0 : size;
    dirEntries[base + 1] = size >= 256 ? 0 : size;
    dirEntries[base + 2] = 0; // color count
    dirEntries[base + 3] = 0; // reserved
    dirEntries.writeUInt16LE(1, base + 4); // planes
    dirEntries.writeUInt16LE(32, base + 6); // bit count
    dirEntries.writeUInt32LE(data.length, base + 8);
    dirEntries.writeUInt32LE(offset, base + 12);
    offset += data.length;
  }

  return Buffer.concat([dirHeader, dirEntries, ...entries.map((e) => e.data)]);
}

// ---------------------------------------------------------------------------
// Generate Artifacts
// ---------------------------------------------------------------------------

const t0 = Date.now();

const rgba512 = renderIconRGBA(512);
const png512 = encodePNG(512, 512, rgba512);
const pngPath = path.join(buildDir, 'icon.png');
fs.writeFileSync(pngPath, png512);

const icoSizes = [256, 128, 64, 48, 32, 16];
const icoEntries = icoSizes.map((sz) => {
  const rgba = renderIconRGBA(sz);
  // 256x256 uses PNG-in-ICO (standard Windows Vista+); <=128px uses 32-bit BMP DIB for maximum NSIS/Win32 compatibility
  const data = sz >= 256 ? encodePNG(sz, sz, rgba) : encodeIcoBmpDib(sz, rgba);
  return { size: sz, data };
});

const icoBuf = encodeICO(icoEntries);
const icoPath = path.join(buildDir, 'icon.ico');
fs.writeFileSync(icoPath, icoBuf);

console.log(
  `Generated PrismTeX icons in ${Date.now() - t0}ms:\n` +
    `  ${pngPath} (${png512.length} bytes, 512x512 PNG)\n` +
    `  ${icoPath} (${icoBuf.length} bytes, ${icoSizes.join('/')}px ICO)`
);
