import { useEffect, useRef, useState } from 'react';
import type { AppTheme } from '../../../shared/types';

export interface GlassArchiveWebGLProps {
  theme: AppTheme;
  active: boolean;
  /** Normalized focused folder offset in -1..1 */
  focusOffset: number;
  /** Normalized pointer horizontal parallax in -1..1 */
  pointerX: number;
  /** Normalized pointer vertical parallax in -1..1 */
  pointerY: number;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// ClauseOS-inspired low-power studio atmosphere shader:
// Deep Blue Charcoal (#02060e) canvas, volumetric Harmony-Green (#68e78e) caustic glow
// behind focused folder and lower dossier deck, plus subtle vertical studio light sweep.
const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_dark;
uniform float u_focus;
uniform vec2 u_ptr;

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float t = u_time * 0.36;
  vec2 focusPos = vec2(u_focus * aspect * 0.16 + u_ptr.x * 0.07, 0.08 + u_ptr.y * 0.025);

  // Volumetric Harmony-Green caustic core + soft studio halo behind active folder
  float dFocus = length((p - focusPos) * vec2(0.86, 1.28));
  float causticCore = exp(-dFocus * dFocus * 6.8);
  float causticHalo = exp(-dFocus * dFocus * 1.9);
  float breath = 0.90 + 0.10 * sin(t * 1.35);

  // Subtle slow vertical studio light sweep across the emerald zone
  float sweepX = focusPos.x + sin(t * 0.55) * 0.16;
  float sweepBeam = exp(-pow((p.x - sweepX) * 5.2, 2.0)) * exp(-pow((p.y - 0.02) * 2.1, 2.0));

  // Lower deck bounce glow illuminating the center emerald dossier pocket
  vec2 deckPos = vec2(u_ptr.x * 0.04, -0.35);
  float dDeck = length((p - deckPos) * vec2(0.68, 1.50));
  float deckGlow = exp(-dDeck * dDeck * 3.1);

  // Subtle studio horizon band
  float horizon = exp(-pow((p.y + 0.04) * 3.8, 2.0)) * 0.14;

  // Faint floor-glow under the right column action pill
  vec2 rightGlowPos = vec2(aspect * 0.31, -0.44);
  float rightGlow = exp(-pow(length((p - rightGlowPos) * vec2(1.4, 2.2)), 2.0) * 6.5);

  if (u_dark > 0.5) {
    vec3 base = vec3(0.0078, 0.0235, 0.0549); // #02060e blue charcoal
    vec3 harmony = vec3(0.408, 0.906, 0.557); // #68e78e
    vec3 emerald = vec3(0.063, 0.725, 0.506); // #10b981
    vec3 deepForest = vec3(0.020, 0.180, 0.133); // #052e22
    vec3 coolSlate = vec3(0.06, 0.10, 0.16);

    vec3 col = base;
    col += coolSlate * horizon * 0.50;
    col += deepForest * causticHalo * 0.55;
    col += emerald * causticHalo * 0.22 * breath;
    col += harmony * causticCore * 0.28 * breath;
    col += harmony * sweepBeam * 0.075;
    col += emerald * deckGlow * 0.18;
    col += harmony * rightGlow * 0.11;

    float vig = smoothstep(1.24, 0.22, length(p * vec2(0.74, 1.06)));
    col *= mix(0.62, 1.0, vig);

    gl_FragColor = vec4(col, 1.0);
  } else {
    vec3 base = vec3(0.933, 0.953, 0.969); // #eef3f7 alabaster
    vec3 mist = vec3(0.72, 0.94, 0.80);
    vec3 harmony = vec3(0.408, 0.906, 0.557);

    vec3 col = base;
    col = mix(col, vec3(0.988, 0.994, 0.998), horizon * 0.6);
    col = mix(col, mist, causticHalo * 0.42 * breath);
    col = mix(col, harmony, causticCore * 0.20 * breath);
    col = mix(col, mist, sweepBeam * 0.22);
    col = mix(col, mist, deckGlow * 0.34);

    float vig = smoothstep(1.30, 0.26, length(p * vec2(0.72, 1.02)));
    col *= mix(0.93, 1.0, vig);

    gl_FragColor = vec4(col, 1.0);
  }
}
`;

export function GlassArchiveWebGL({
  theme,
  active,
  focusOffset,
  pointerX,
  pointerY,
}: GlassArchiveWebGLProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  const stateRef = useRef({
    theme,
    focusOffset,
    pointerX,
    pointerY,
    smoothFocus: focusOffset,
    smoothPx: pointerX,
    smoothPy: pointerY,
  });

  stateRef.current.theme = theme;
  stateRef.current.focusOffset = focusOffset;
  stateRef.current.pointerX = pointerX;
  stateRef.current.pointerY = pointerY;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!active || reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      powerPreference: 'low-power',
    });
    if (!gl) {
      setWebglReady(false);
      return;
    }
    setWebglReady(true);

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
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglReady(false);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglReady(false);
      return;
    }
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
    const uFocus = gl.getUniformLocation(prog, 'u_focus');
    const uPtr = gl.getUniformLocation(prog, 'u_ptr');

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
      if (ts - lastDraw < 33) return;
      const dt = Math.min((ts - prevTs) / 1000, 0.25);
      prevTs = ts;
      lastDraw = ts;
      simTime += dt;

      const s = stateRef.current;
      const lerpFactor = Math.min(1, dt * 6.0);
      s.smoothFocus += (s.focusOffset - s.smoothFocus) * lerpFactor;
      s.smoothPx += (s.pointerX - s.smoothPx) * lerpFactor;
      s.smoothPy += (s.pointerY - s.smoothPy) * lerpFactor;

      gl.uniform1f(uTime, simTime);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uDark, s.theme === 'dark' ? 1.0 : 0.0);
      gl.uniform1f(uFocus, s.smoothFocus);
      gl.uniform2f(uPtr, s.smoothPx, s.smoothPy);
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
  }, [active, reducedMotion]);

  const fallbackGlowPct = 50 + focusOffset * 15 + pointerX * 4;
  const useFallback = !webglReady || reducedMotion || !active;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {!useFallback ? (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          style={{ filter: 'blur(0.5px)' }}
        />
      ) : (
        <div
          className="absolute inset-0 transition-[background] duration-500"
          style={{
            background:
              theme === 'dark'
                ? `radial-gradient(ellipse 36% 32% at ${fallbackGlowPct}% 38%, rgba(104, 231, 142, 0.24), transparent 72%), radial-gradient(ellipse 52% 28% at 50% 88%, rgba(16, 185, 129, 0.16), transparent 72%), #02060e`
                : `radial-gradient(ellipse 40% 34% at ${fallbackGlowPct}% 38%, rgba(104, 231, 142, 0.22), transparent 72%), radial-gradient(ellipse 52% 30% at 50% 88%, rgba(16, 185, 129, 0.12), transparent 70%), #eef3f7`,
          }}
        />
      )}

      {/* ClauseOS 22px micro-dot matrix overlay */}
      <div className="ga-dot-matrix absolute inset-0" />
    </div>
  );
}
