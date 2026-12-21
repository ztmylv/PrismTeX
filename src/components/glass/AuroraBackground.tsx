import { useEffect, useRef } from 'react';
import type { AppTheme } from '../../../shared/types';

interface AuroraBackgroundProps {
  theme: AppTheme;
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

// Smooth organic fluid aurora shader inspired by React Bits Aurora / Liquid Chrome shaders
const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_dark;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x*34.0)+1.0)*x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v -   i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m*m;
  m = m*m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float t = u_time * 0.14;
  float n1 = snoise(p * 1.15 + vec2(t * 0.7, -t * 0.4));
  float n2 = snoise(p * 1.65 + vec2(-t * 0.5, t * 0.6) + n1 * 0.55);
  float n3 = snoise(p * 0.85 + vec2(t * 0.35, t * 0.25) - n2 * 0.45);

  float ribbon1 = smoothstep(-0.2, 0.75, sin(p.x * 2.4 + n1 * 2.1 + t) * 0.5 + n2 * 0.5);
  float ribbon2 = smoothstep(-0.1, 0.85, cos(p.y * 2.1 - n2 * 1.8 - t * 0.8) * 0.5 + n3 * 0.5);
  float glow = smoothstep(1.15, 0.05, length(p - vec2(sin(t) * 0.35, cos(t * 0.7) * 0.2)));

  // Dark palette: Deep obsidian space + sapphire cyan + electric violet + soft teal
  vec3 dBase = vec3(0.025, 0.036, 0.082);
  vec3 dCyan = vec3(0.07, 0.45, 0.68);
  vec3 dViolet = vec3(0.32, 0.18, 0.68);
  vec3 dTeal = vec3(0.05, 0.52, 0.56);
  vec3 darkCol = dBase;
  darkCol += dCyan * ribbon1 * 0.38;
  darkCol += dViolet * ribbon2 * 0.34;
  darkCol += dTeal * glow * 0.22;

  // Light palette: Glacier pearl + sky blue + lavender mist + aqua shimmer
  vec3 lBase = vec3(0.925, 0.948, 0.985);
  vec3 lSky = vec3(0.62, 0.83, 0.99);
  vec3 lLav = vec3(0.80, 0.72, 0.98);
  vec3 lAqua = vec3(0.60, 0.91, 0.92);
  vec3 lightCol = lBase;
  lightCol = mix(lightCol, lSky, ribbon1 * 0.36);
  lightCol = mix(lightCol, lLav, ribbon2 * 0.30);
  lightCol = mix(lightCol, lAqua, glow * 0.22);

  vec3 col = mix(lightCol, darkCol, u_dark);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function AuroraBackground({ theme, quietMode, focusDimmed }: AuroraBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef(theme);
  const focusRef = useRef(focusDimmed);
  themeRef.current = theme;
  focusRef.current = focusDimmed;

  useEffect(() => {
    if (quietMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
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

    const resize = () => {
      // Render at 0.5x scale for silky fluid blur and ultra-low GPU overhead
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
      const minInterval = focusRef.current ? 85 : 33; // ~12fps in focus mode, ~30fps normally
      if (ts - lastDraw < minInterval) return;
      const dt = Math.min((ts - prevTs) / 1000, 0.25);
      prevTs = ts;
      lastDraw = ts;
      simTime += dt * (focusRef.current ? 0.35 : 1.0);

      gl.uniform1f(uTime, simTime);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uDark, themeRef.current === 'dark' ? 1.0 : 0.0);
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
  }, [quietMode]);

  const staticGradient =
    theme === 'dark'
      ? 'radial-gradient(ellipse 80% 60% at 15% 15%, rgba(14,116,144,0.28), transparent 60%), radial-gradient(ellipse 70% 65% at 85% 20%, rgba(109,40,217,0.25), transparent 62%), radial-gradient(ellipse 65% 55% at 50% 90%, rgba(6,95,120,0.22), transparent 60%), #060913'
      : 'radial-gradient(ellipse 80% 60% at 15% 15%, rgba(125,211,252,0.42), transparent 60%), radial-gradient(ellipse 70% 65% at 85% 25%, rgba(196,181,253,0.38), transparent 62%), radial-gradient(ellipse 65% 55% at 50% 90%, rgba(153,246,228,0.32), transparent 60%), #edf2fb';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-700"
      style={{ opacity: focusDimmed ? 0.48 : 1 }}
    >
      <div className="absolute inset-0" style={{ background: staticGradient }} />
      {!quietMode && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          style={{ filter: 'blur(2px)' }}
        />
      )}
      {/* Subtle crystalline vignette to elevate glass contrast */}
      <div
        className="absolute inset-0"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(circle at 50% 45%, transparent 35%, rgba(4, 6, 15, 0.55) 100%)'
              : 'radial-gradient(circle at 50% 45%, transparent 45%, rgba(203, 213, 235, 0.35) 100%)',
        }}
      />
    </div>
  );
}
