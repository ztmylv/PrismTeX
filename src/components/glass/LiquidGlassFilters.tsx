import { useEffect, useState } from 'react';

/**
 * Generates a procedural dome/bevel RG displacement map on an offscreen canvas.
 * Center stays neutral (128,128) while curved borders bend incoming light vectors
 * radially inward/outward to create authentic Apple-style Liquid Glass refraction.
 */
function buildDisplacementMapUrl(width = 256, height = 96, bevel = 0.28): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(width, height);
  const data = img.data;
  const rCorner = Math.min(width, height) * 0.48;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Signed distance inside a rounded rectangle
      const halfW = width / 2;
      const halfH = height / 2;
      const px = x + 0.5 - halfW;
      const py = y + 0.5 - halfH;
      const qx = Math.abs(px) - (halfW - rCorner);
      const qy = Math.abs(py) - (halfH - rCorner);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const distOut = Math.hypot(ox, oy);
      const distIn = Math.min(Math.max(qx, qy), 0);
      const sdf = distOut + distIn - rCorner; // negative inside

      const bevelPx = Math.min(width, height) * bevel;
      let nx = 0;
      let ny = 0;

      if (sdf < 0 && sdf > -bevelPx) {
        // Normalized position along bevel curve (0 at center, 1 at rim)
        const t = 1 + sdf / bevelPx;
        const slope = Math.sin(t * Math.PI * 0.5) * Math.pow(t, 1.35);

        // Outward normal direction
        let gx = 0;
        let gy = 0;
        if (qx > 0 && qy > 0) {
          const len = Math.max(distOut, 0.001);
          gx = (ox / len) * Math.sign(px);
          gy = (oy / len) * Math.sign(py);
        } else if (qx > qy) {
          gx = Math.sign(px);
        } else {
          gy = Math.sign(py);
        }
        nx = gx * slope;
        ny = gy * slope;
      }

      const idx = (y * width + x) * 4;
      data[idx] = Math.round(128 + nx * 120);
      data[idx + 1] = Math.round(128 + ny * 120);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export function LiquidGlassFilters() {
  const [mapUrl, setMapUrl] = useState('');

  useEffect(() => {
    setMapUrl(buildDisplacementMapUrl(256, 80, 0.34));
  }, []);

  if (!mapUrl) return null;

  // NEVER use display: none — Chromium disables SVG filters inside display: none subtrees
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
    >
      <defs>
        <filter
          id="liquid-glass-refract"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
          colorInterpolationFilters="sRGB"
        >
          <feImage href={mapUrl} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="dispMap" />
          {/* Primary optical refraction */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispR"
          />
          <feColorMatrix
            in="dispR"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="onlyR"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="13"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispG"
          />
          <feColorMatrix
            in="dispG"
            type="matrix"
            values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="onlyG"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="10"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispB"
          />
          <feColorMatrix
            in="dispB"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
            result="onlyB"
          />
          <feBlend in="onlyR" in2="onlyG" mode="screen" result="rg" />
          <feBlend in="rg" in2="onlyB" mode="screen" result="refracted" />
        </filter>
      </defs>
    </svg>
  );
}
