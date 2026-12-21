import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppTheme,
  type BackgroundPresetId,
  type BackgroundType,
} from '../../../shared/types';
import { BACKGROUND_PRESETS } from '../../styles/tokens';

export interface AuroraBackgroundProps {
  theme: AppTheme;
  backgroundType?: BackgroundType;
  preset?: BackgroundPresetId;
  solidColor?: string;
  auroraColors?: [string, string, string];
  auroraSpeed?: number;
  brightness?: number;
  saturation?: number;
  quietMode: boolean;
  focusDimmed: boolean;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Calm, slow, deep organic fluid aurora shader driven by user-selectable 3-color palette
const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_dark;
uniform vec3 u_base;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform float u_brightness;
uniform float u_saturation;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float t = u_time * 0.11;
  float n1 = snoise(p * 0.92 + vec2(t * 0.55, -t * 0.32));
  float n2 = snoise(p * 1.38 + vec2(-t * 0.42, t * 0.46) + n1 * 0.48);
  float n3 = snoise(p * 0.72 + vec2(t * 0.28, t * 0.20) - n2 * 0.40);

  float flow1 = smoothstep(-0.28, 0.82, sin(p.x * 1.9 + n1 * 1.85 + t * 0.8) * 0.5 + n2 * 0.5);
  float flow2 = smoothstep(-0.20, 0.88, cos(p.y * 1.75 - n2 * 1.65 - t * 0.65) * 0.5 + n3 * 0.5);
  float bloom = smoothstep(1.25, 0.06, length(p - vec2(sin(t * 0.85) * 0.32, cos(t * 0.6) * 0.22)));

  vec3 col = u_base;
  if (u_dark > 0.5) {
    col = mix(col, u_c1, flow1 * 0.44);
    col = mix(col, u_c2, flow2 * 0.36);
    col = mix(col, u_c3, bloom * 0.32);
  } else {
    col = mix(col, u_c1, flow1 * 0.38);
    col = mix(col, u_c2, flow2 * 0.32);
    col = mix(col, u_c3, bloom * 0.28);
  }

  // Apply saturation & brightness controls cleanly inside shader
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, u_saturation);
  col = clamp(col * u_brightness, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

function hexToRgb01(hex: string, fallback: [number, number, number]): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  } else if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return fallback;
}

export function AuroraBackground({
  theme,
  backgroundType = DEFAULT_SETTINGS.backgroundType,
  preset,
  solidColor,
  auroraColors,
  auroraSpeed = DEFAULT_SETTINGS.auroraSpeed,
  brightness = DEFAULT_SETTINGS.backgroundBrightness,
  saturation = DEFAULT_SETTINGS.backgroundSaturation,
  quietMode,
  focusDimmed,
}: AuroraBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedPresetId: BackgroundPresetId =
    preset && BACKGROUND_PRESETS[preset] ? preset : theme === 'light' ? 'arctic' : 'obsidian';
  const presetData = BACKGROUND_PRESETS[resolvedPresetId];

  const resolvedSolid = solidColor || presetData.solid;
  const resolvedColors: [string, string, string] = auroraColors ?? presetData.aurora;
  const shouldRunWebGL = backgroundType === 'aurora' && !quietMode && !reducedMotion;

  // Live uniform refs so slider changes update at 60fps without recreating the WebGL context
  const uniformsRef = useRef({
    theme,
    base: hexToRgb01(presetData.solid, theme === 'dark' ? [0.04, 0.05, 0.08] : [0.94, 0.95, 0.97]),
    c1: hexToRgb01(resolvedColors[0], [0.12, 0.23, 0.37]),
    c2: hexToRgb01(resolvedColors[1], [0.18, 0.15, 0.33]),
    c3: hexToRgb01(resolvedColors[2], [0.09, 0.26, 0.29]),
    speed: auroraSpeed,
    brightness,
    saturation,
    focusDimmed,
  });

  uniformsRef.current = {
    theme,
    base: hexToRgb01(presetData.solid, theme === 'dark' ? [0.04, 0.05, 0.08] : [0.94, 0.95, 0.97]),
    c1: hexToRgb01(resolvedColors[0], [0.12, 0.23, 0.37]),
    c2: hexToRgb01(resolvedColors[1], [0.18, 0.15, 0.33]),
    c3: hexToRgb01(resolvedColors[2], [0.09, 0.26, 0.29]),
    speed: auroraSpeed,
    brightness,
    saturation,
    focusDimmed,
  };

  useEffect(() => {
    if (!shouldRunWebGL) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      powerPreference: 'low-power',
    });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uDark = gl.getUniformLocation(prog, 'u_dark');
    const uBase = gl.getUniformLocation(prog, 'u_base');
    const uC1 = gl.getUniformLocation(prog, 'u_c1');
    const uC2 = gl.getUniformLocation(prog, 'u_c2');
    const uC3 = gl.getUniformLocation(prog, 'u_c3');
    const uBrightness = gl.getUniformLocation(prog, 'u_brightness');
    const uSaturation = gl.getUniformLocation(prog, 'u_saturation');

    const resize = () => {
      const scale = 0.5;
      canvas.width = Math.max(2, Math.floor(window.innerWidth * scale));
      canvas.height = Math.max(2, Math.floor(window.innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let lastDraw = 0;
    let simTime = 0;
    let prevTs = performance.now();

    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      const u = uniformsRef.current;
      const minInterval = u.focusDimmed ? 85 : 33; // ~12fps in focus/zen, ~30fps normally
      if (ts - lastDraw < minInterval) return;

      const dt = Math.min((ts - prevTs) / 1000, 0.25);
      prevTs = ts;
      lastDraw = ts;
      const clampedSpeed = Math.min(2.0, Math.max(0.1, u.speed));
      simTime += dt * clampedSpeed * (u.focusDimmed ? 0.35 : 1.0);

      gl.uniform1f(uTime, simTime);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uDark, u.theme === 'dark' ? 1.0 : 0.0);
      gl.uniform3f(uBase, u.base[0], u.base[1], u.base[2]);
      gl.uniform3f(uC1, u.c1[0], u.c1[1], u.c1[2]);
      gl.uniform3f(uC2, u.c2[0], u.c2[1], u.c2[2]);
      gl.uniform3f(uC3, u.c3[0], u.c3[1], u.c3[2]);
      gl.uniform1f(uBrightness, u.brightness);
      gl.uniform1f(uSaturation, u.saturation);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [shouldRunWebGL]);

  const staticFilter = useMemo(
    () => `brightness(${brightness}) saturate(${saturation})`,
    [brightness, saturation]
  );

  // Subtle edge vignette ensures glass rims and depth stay crisp even on solid backgrounds
  const vignette =
    theme === 'dark'
      ? backgroundType === 'solid'
        ? 'radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.025) 0%, transparent 55%, rgba(0, 0, 0, 0.34) 100%)'
        : 'radial-gradient(circle at 50% 45%, transparent 38%, rgba(4, 6, 12, 0.44) 100%)'
      : backgroundType === 'solid'
        ? 'radial-gradient(circle at 50% 38%, rgba(255, 255, 255, 0.24) 0%, transparent 58%, rgba(15, 23, 42, 0.06) 100%)'
        : 'radial-gradient(circle at 50% 45%, transparent 45%, rgba(148, 163, 184, 0.16) 100%)';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-500"
      style={{ opacity: focusDimmed ? 0.56 : 1 }}
    >
      {backgroundType === 'solid' ? (
        <div
          className="absolute inset-0 transition-colors duration-300"
          style={{
            backgroundColor: resolvedSolid,
            filter: staticFilter,
          }}
        />
      ) : (
        <>
          <div
            className="absolute inset-0 transition-all duration-300"
            style={{
              background: presetData.gradient,
              filter: staticFilter,
            }}
          />
          {shouldRunWebGL && (
            <canvas
              ref={canvasRef}
              className="absolute inset-0 h-full w-full"
              style={{ filter: 'blur(2px)' }}
            />
          )}
        </>
      )}

      {/* Subtle crystalline micro-vignette to elevate Layer 3 glass rim contrast */}
      <div className="absolute inset-0" style={{ background: vignette }} />
    </div>
  );
}
