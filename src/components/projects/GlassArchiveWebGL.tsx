import { useEffect, useRef, useState } from 'react';
import type { AppTheme } from '../../../shared/types';

export interface GlassArchiveWebGLProps {
  theme: AppTheme;
  active: boolean;
  /** Normalized focused slab position in -1..1 */
  focusOffset: number;
  /** Normalized pointer horizontal parallax in -1..1 */
  pointerX: number;
  /** Normalized pointer vertical parallax in -1..1 */
  pointerY: number;
  /** Optional neutral studio mode (no green bounce) */
  neutral?: boolean;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Near-pure neutral black studio backdrop (#030406) behind the 25-slab acrylic fan.
// Green illumination is kept ultra-localized to the selected slab's contact bounce
// and a subtle whisper beneath the lower dossier deck.
const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_dark;
uniform float u_focus;
uniform vec2 u_ptr;
uniform float u_neutral;

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float breath = 0.94 + 0.06 * sin(u_time * 0.55);

  // Ultra-localized contact bounce directly under/behind the selected slab
  vec2 selPos = vec2(u_focus * aspect * 0.36 + u_ptr.x * 0.015, 0.065 + u_ptr.y * 0.01);
  float dSel = length((p - selPos) * vec2(1.9, 2.3));
  float selBounce = exp(-dSel * dSel * 8.5) * (1.0 - u_neutral);

  // Faint lower studio bounce solely behind the center dossier pocket
  vec2 deckPos = vec2(0.0, -0.44);
  float dDeck = length((p - deckPos) * vec2(0.95, 2.0));
  float deckBounce = exp(-dDeck * dDeck * 5.2) * (1.0 - u_neutral);

  if (u_dark > 0.5) {
    vec3 base = vec3(0.0118, 0.0157, 0.0235); // #030406 neutral obsidian black
    vec3 emerald = vec3(0.09, 0.72, 0.44);
    vec3 harmony = vec3(0.32, 0.88, 0.52);

    vec3 col = base;
    // Whisper-soft cool neutral sheen directly behind the center glass array edges
    float arraySheen = exp(-pow((p.y - 0.12) * 3.8, 2.0)) * exp(-pow(p.x * 0.92, 2.0));
    col += vec3(0.024, 0.026, 0.030) * arraySheen;

    // Strictly localized green contact bounce only on selected slab + deck bottom
    col += emerald * selBounce * 0.10 * breath;
    col += harmony * selBounce * 0.04 * breath;
    col += emerald * deckBounce * 0.06;

    gl_FragColor = vec4(col, 1.0);
  } else {
    vec3 base = vec3(0.941, 0.953, 0.965); // #f0f3f6 clean studio alabaster
    vec3 mist = vec3(0.76, 0.93, 0.83);
    vec3 col = base;
    float arraySheen = exp(-pow((p.y - 0.12) * 3.6, 2.0)) * exp(-pow(p.x * 0.95, 2.0));
    col = mix(col, vec3(0.985, 0.990, 0.995), arraySheen * 0.55);
    col = mix(col, mist, selBounce * 0.24 * breath);
    col = mix(col, mist, deckBounce * 0.18);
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
  neutral = false,
}: GlassArchiveWebGLProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  const stateRef = useRef({
    theme,
    focusOffset,
    pointerX,
    pointerY,
    neutral,
    smoothFocus: focusOffset,
    smoothPx: pointerX,
    smoothPy: pointerY,
  });

  stateRef.current.theme = theme;
  stateRef.current.focusOffset = focusOffset;
  stateRef.current.pointerX = pointerX;
  stateRef.current.pointerY = pointerY;
  stateRef.current.neutral = neutral;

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
    const uNeutral = gl.getUniformLocation(prog, 'u_neutral');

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
      const lerpFactor = Math.min(1, dt * 7.0);
      s.smoothFocus += (s.focusOffset - s.smoothFocus) * lerpFactor;
      s.smoothPx += (s.pointerX - s.smoothPx) * lerpFactor;
      s.smoothPy += (s.pointerY - s.smoothPy) * lerpFactor;

      gl.uniform1f(uTime, simTime);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uDark, s.theme === 'dark' ? 1.0 : 0.0);
      gl.uniform1f(uFocus, s.smoothFocus);
      gl.uniform2f(uPtr, s.smoothPx, s.smoothPy);
      gl.uniform1f(uNeutral, s.neutral ? 1.0 : 0.0);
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

  const fallbackGlowPct = 50 + focusOffset * 18;
  const useFallback = !webglReady || reducedMotion || !active;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {!useFallback ? (
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      ) : (
        <div
          className="absolute inset-0 transition-[background] duration-500"
          style={{
            background:
              theme === 'dark'
                ? neutral
                  ? '#030406'
                  : `radial-gradient(ellipse 18% 18% at ${fallbackGlowPct}% 42%, rgba(16, 185, 129, 0.11), transparent 72%), #030406`
                : neutral
                  ? '#f0f3f6'
                  : `radial-gradient(ellipse 20% 20% at ${fallbackGlowPct}% 42%, rgba(16, 185, 129, 0.14), transparent 72%), #f0f3f6`,
          }}
        />
      )}

      {/* Subtle studio micro-dot matrix overlay (kept ultra-quiet behind the fan) */}
      <div className="ga-dot-matrix absolute inset-0" />
    </div>
  );
}
