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

// Low-power studio atmosphere shader: deep obsidian/alabaster studio horizon,
// subtle curved glass arc rail, and volumetric emerald caustic glow tracking focusOffset.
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

  float t = u_time * 0.35;
  vec2 focusPos = vec2(u_focus * aspect * 0.19 + u_ptr.x * 0.08, 0.08 + u_ptr.y * 0.03);

  // Subtle volumetric emerald caustic behind focused 3D folder
  float dFocus = length((p - focusPos) * vec2(0.88, 1.24));
  float causticCore = exp(-dFocus * dFocus * 7.2);
  float causticHalo = exp(-dFocus * dFocus * 2.1);
  float breath = 0.92 + 0.08 * sin(t * 1.4);

  // Lower studio bounce glow illuminating the center dossier deck
  vec2 deckPos = vec2(u_ptr.x * 0.05, -0.36);
  float dDeck = length((p - deckPos) * vec2(0.72, 1.55));
  float deckGlow = exp(-dDeck * dDeck * 3.4);

  // Curved glass arc rail above the fanned folders
  float arcCenterY = -0.78;
  float arcDist = length(vec2(p.x * 0.86, p.y - arcCenterY));
  float arcMask = smoothstep(0.66, 0.02, abs(p.x));
  float arcLine = exp(-pow((arcDist - 1.15) * 195.0, 2.0)) * arcMask;
  float arcGlow = exp(-pow((arcDist - 1.15) * 28.0, 2.0)) * arcMask;

  // Soft studio horizon sweep
  float horizon = exp(-pow((p.y + 0.06) * 4.2, 2.0)) * 0.18;

  if (u_dark > 0.5) {
    vec3 base = vec3(0.019, 0.027, 0.039); // #05070a obsidian studio
    vec3 emerald = vec3(0.063, 0.725, 0.506); // #10b981
    vec3 mint = vec3(0.204, 0.827, 0.600); // #34d399
    vec3 cool = vec3(0.11, 0.17, 0.22);

    vec3 col = base;
    col += cool * horizon * 0.42;
    col += emerald * causticHalo * 0.19 * breath;
    col += mint * causticCore * 0.26 * breath;
    col += emerald * deckGlow * 0.16;
    col += mix(vec3(0.72, 0.84, 0.80), mint, 0.45) * arcLine * 0.20;
    col += emerald * arcGlow * 0.045;

    // Gentle edge vignette for luxury product photography depth
    float vig = smoothstep(1.22, 0.24, length(p * vec2(0.76, 1.05)));
    col *= mix(0.66, 1.0, vig);

    gl_FragColor = vec4(col, 1.0);
  } else {
    vec3 base = vec3(0.933, 0.949, 0.965); // #eef2f6 alabaster
    vec3 emerald = vec3(0.039, 0.620, 0.440);
    vec3 mist = vec3(0.76, 0.91, 0.86);

    vec3 col = base;
    col = mix(col, vec3(0.985, 0.992, 0.996), horizon * 0.55);
    col = mix(col, mist, causticHalo * 0.42 * breath);
    col = mix(col, vec3(0.62, 0.90, 0.80), causticCore * 0.30 * breath);
    col = mix(col, mist, deckGlow * 0.32);
    col = mix(col, emerald, arcLine * 0.22);

    float vig = smoothstep(1.30, 0.28, length(p * vec2(0.74, 1.02)));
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
      if (ts - lastDraw < 33) return; // ~30fps cap for cool GPU profile
      const dt = Math.min((ts - prevTs) / 1000, 0.25);
      prevTs = ts;
      lastDraw = ts;
      simTime += dt;

      const s = stateRef.current;
      const lerpFactor = Math.min(1, dt * 6.5);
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

  const fallbackGlowPct = 50 + focusOffset * 16 + pointerX * 5;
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
                ? `radial-gradient(ellipse 38% 34% at ${fallbackGlowPct}% 38%, rgba(16, 185, 129, 0.24), transparent 72%), radial-gradient(ellipse 48% 28% at 50% 88%, rgba(16, 185, 129, 0.14), transparent 70%), #05070a`
                : `radial-gradient(ellipse 42% 36% at ${fallbackGlowPct}% 38%, rgba(16, 185, 129, 0.18), transparent 72%), radial-gradient(ellipse 50% 30% at 50% 88%, rgba(16, 185, 129, 0.10), transparent 70%), #eef2f6`,
          }}
        />
      )}

      {/* Subtle studio micro-dot matrix overlay */}
      <div className="ga-dot-matrix absolute inset-0" />
    </div>
  );
}
