"use client";

import * as React from "react";

export type PaperBloomProps = {
  className?: string;
  /** Uniform scale of the 480 by 600 sheet. */
  scale?: number;
  /** Keeps the agent talking on its own. On by default. */
  loop?: boolean;
};

// Draws a painting blind-embossed into black paper and lit from above. Each
// painting is a height map in public/components/paper-bloom with two raised
// levels: its broad forms, and its brushwork on top. Between two paintings the
// old forms sink back into the sheet along their outlines while the new ones
// swell out of it, drifting across from the left in soft patches.

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  // y runs down the sheet, like the page.
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uT;
uniform vec2 uPx;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float ease(float t) {
  t = clamp(t, 0.0, 1.0);
  return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
}

// How far each spot has turned into the next painting, from 0 to 1. The change
// drifts across the sheet from the left in soft patches, like a slow breath.
float turned(vec2 uv) {
  float d = (noise(uv * vec2(3.2, 2.4)) * 0.75 + noise(uv * vec2(9.0, 7.0)) * 0.25) * 0.55 + uv.x * 0.45;
  return clamp((uT - d * 0.4) / 0.6, 0.0, 1.0);
}

// How many sheets are stacked at each spot. The painting sets it, and towards
// the edges of the relief sheets drop away one by one along wandering lines,
// so the stack rises out of the bare sheet like an island with no frame.
float height(vec2 uv) {
  // The old shapes shrink back into the paper along their own outlines, and the
  // new ones swell up out of it, with a little overlap between the two.
  float k = turned(uv);
  float fall = 1.0 - ease(k / 0.6);
  float rise = ease((k - 0.15) / 0.7);
  float level = max(texture2D(uFrom, uv).r * fall, texture2D(uTo, uv).r * rise) * 2.0;
  vec2 c = (uv - 0.5) * 2.0;
  float wander = noise(uv * vec2(4.0, 3.0)) * 0.7 + noise(uv * vec2(12.0, 9.0)) * 0.3;
  float reach = length(pow(abs(c), vec2(2.6))) + 0.25 * wander;
  level -= smoothstep(0.55, 1.15, reach) * 2.6;
  level = max(level, 0.0);
  // Pressed by a die: whole steps, each with a rounded shoulder a few pixels wide.
  float aa = clamp(fwidth(level) * 5.0, 0.08, 0.49);
  float step = (floor(level) + smoothstep(0.5 - aa, 0.5 + aa, fract(level))) / 2.0;
  // The paper's own fibres, so the light catches the grain on every surface.
  float fibre = noise(uv * vec2(260.0, 190.0)) * 0.6 + noise(uv * vec2(90.0, 520.0)) * 0.4;
  return step + fibre * 0.006;
}

void main() {
  vec2 uv = vUv;
  float h = height(uv);
  float hx = height(uv + vec2(uPx.x, 0.0)) - height(uv - vec2(uPx.x, 0.0));
  float hy = height(uv + vec2(0.0, uPx.y)) - height(uv - vec2(0.0, uPx.y));
  vec3 n = normalize(vec3(-hx * 8.0, -hy * 8.0, 1.0));
  // Light from above and a little to the left.
  vec3 L = normalize(vec3(-0.3, -0.8, 0.65));
  float lit = max(dot(n, L), 0.0) / L.z;

  // Each layer's cut edge throws a soft shadow down onto whatever lies below,
  // the bare sheet included: the higher the step, the longer the shadow.
  float shade = 0.0;
  vec2 toward = normalize(L.xy);
  for (int i = 1; i <= 12; i++) {
    float d = float(i);
    float s = height(uv + toward * uPx * d * 3.0);
    shade = max(shade, clamp((s - h - d * 0.03) * 3.0, 0.0, 1.0) * (1.0 - d / 13.0));
  }

  // Every layer is the same black paper as the sheet; only light tells them apart.
  vec3 sheet = vec3(0.1098, 0.1098, 0.1176);
  vec3 paper = sheet * (1.0 + 0.12 * h);
  vec3 col = paper * (0.4 + 0.6 * lit) + vec3(0.34) * max(lit - 1.0, 0.0);
  col *= 1.0 - 0.55 * shade;

  // Bare sheet shows through untouched: only the paper and its shadows are drawn.
  float raised = smoothstep(0.012, 0.05, h);
  float bevel = clamp(length(vec2(hx, hy)) * 40.0, 0.0, 1.0);
  float alpha = max(max(raised, bevel), shade * 0.85);
  vec3 outCol = raised > 0.0 || bevel > 0.0 ? col : vec3(0.0);
  gl_FragColor = vec4(mix(vec3(0.0), outCol, max(raised, bevel) / max(alpha, 0.001)), alpha);
}`;

type Relief = {
  /** Starts turning into a painting from whatever is showing now. */
  show: (index: number) => void;
  /** Draws a frame, and does nothing while the paper is still. */
  frame: (now: number) => void;
  /** Frees the GPU resources. The context stays with the canvas for reuse. */
  dispose: () => void;
};

// How long one painting takes to turn into the next. Keep it shorter than the
// time a painting stays up, so a turn never starts before the last one ends.
const TURN_S = 2.8;

function createRelief(canvas: HTMLCanvasElement, sources: string[], first: number, reduce: boolean): Relief | null {
  const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, alpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  gl.getExtension("OES_standard_derivatives");
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const program = gl.createProgram()!;
  const shaders = [compile(gl.VERTEX_SHADER, VERT), compile(gl.FRAGMENT_SHADER, FRAG)];
  for (const sh of shaders) gl.attachShader(program, sh);
  gl.linkProgram(program);
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const uT = gl.getUniformLocation(program, "uT");
  const uPx = gl.getUniformLocation(program, "uPx");
  gl.uniform1i(gl.getUniformLocation(program, "uFrom"), 0);
  gl.uniform1i(gl.getUniformLocation(program, "uTo"), 1);

  // Every painting's height map, loaded once.
  const textures: (WebGLTexture | null)[] = sources.map(() => null);
  let size = { w: 1, h: 1 };
  let dirty = true;
  let alive = true;
  sources.forEach((src, i) => {
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, img);
      textures[i] = tex;
      size = { w: img.width, h: img.height };
      dirty = true;
    };
    img.src = src;
  });

  const state = { from: first, to: first, at: -1 };
  return {
    show(index) {
      if (index === state.to) return;
      state.from = state.to;
      state.to = index;
      state.at = reduce ? -1 : performance.now();
      if (reduce) state.from = index;
      dirty = true;
    },
    frame(now) {
      const a = textures[state.from];
      const b = textures[state.to];
      if (!a || !b) return;
      const moving = state.at >= 0;
      if (!moving && !dirty) return;
      dirty = false;
      let t = moving ? (now - state.at) / 1000 : TURN_S;
      if (t >= TURN_S) {
        t = TURN_S;
        state.at = -1;
        state.from = state.to;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, a);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, b);
      gl.uniform1f(uT, t / TURN_S);
      gl.uniform2f(uPx, 1 / size.w, 1 / size.h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      alive = false;
      for (const tex of textures) if (tex) gl.deleteTexture(tex);
      for (const sh of shaders) gl.deleteShader(sh);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

// A museum guide agent that keeps talking you through Chinese landscape
// painting. Its words run line by line under the painting, and the painting
// itself turns from one work to the next as the talk moves on. Every painting
// is blind-embossed into black paper: its broad forms pressed up as one layer,
// its brushwork raised as fine lines on top, and between works the old forms
// sink back into the sheet while the new ones swell out of it.
type Work = {
  /** The work's title. */
  title: string;
  /** Who made it and when. */
  name: string;
  /** What the agent says while the painting is up, one line each. */
  says: string[];
  /** Where the public-domain painting is held, by accession number. */
  credit: string;
  /** Its height map in public/components/paper-bloom. */
  plate: string;
};

const W = 480;
const H = 600;

// A pressed close button in the top right corner. It is decorative only.
const CLOSE = { x: W - 46, y: 46, r: 21 };

// Where the paper relief sits on the sheet.
const ART = { left: 36, top: 116, width: 408, height: 298 };

// The talk, two lines per painting. Every painting is a real public-domain
// work from The Metropolitan Museum of Art's open access collection.
const WORKS: Work[] = [
  {
    title: "Summer Mountains",
    says: ["Let's start in the Northern Song, around 1050", "Qu Ding's summer mountains rise in towers out of the mist"],
    name: "Qu Ding, ca. 1050",
    credit: "The Metropolitan Museum of Art 1973.120.1",
    plate: "summer-mountains",
  },
  {
    title: "Old Trees, Level Distance",
    says: ["Guo Xi painted this handscroll around 1080", "Gnarled old trees stand by a pavilion above the river"],
    name: "Guo Xi, ca. 1080",
    credit: "The Metropolitan Museum of Art 1981.276",
    plate: "old-trees",
  },
  {
    title: "Snow-covered Mountains",
    says: ["Then winter, on a small album leaf of silk", "Snow lies along the ridges in the manner of Xu Daoning"],
    name: "Xu Daoning",
    credit: "The Metropolitan Museum of Art 49.6.12",
    plate: "snow-mountains",
  },
  {
    title: "Twin Pines, Level Distance",
    says: ["Into the Yuan dynasty, around 1310", "Zhao Mengfu drew two pines in ink alone, with the river running out behind them"],
    name: "Zhao Mengfu, ca. 1310",
    credit: "The Metropolitan Museum of Art 1973.120.5",
    plate: "twin-pines",
  },
  {
    title: "Red Cliffs and Green Valleys",
    says: ["And Wang Meng, near the end of the Yuan", "Tall trees lean out over the water in his scroll from around 1367"],
    name: "Wang Meng, ca. 1367",
    credit: "The Metropolitan Museum of Art 1973.121.7",
    plate: "red-cliffs",
  },
];

// Everything the agent says, in order, and which painting each line belongs to.
const LINES = WORKS.flatMap((work, painting) => work.says.map(text => ({ text, painting })));
// How long each line holds before the next one comes in.
const lineMs = (text: string) => Math.max(1300, 400 + text.split(" ").length * 115);
// The band under the painting where the words run.
const TALK = { top: 440, bottom: 540 };

export function PaperBloom({ className, scale = 1, loop = true }: PaperBloomProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (name: string) => `pb${uid}-${name}`;
  const url = (name: string) => `url(#${id(name)})`;

  // How many lines the agent has said; the painting follows the line.
  const [step, setStep] = React.useState(0);
  const line = LINES[step % LINES.length];
  const index = line.painting;
  const lineRefs = React.useRef(new Map<number, HTMLDivElement>());
  const linesRef = React.useRef<HTMLDivElement | null>(null);
  const shiftRef = React.useRef(0);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const reliefRef = React.useRef<ReturnType<typeof createRelief>>(null);

  // When the talk moves on to another work, the paper turns straight into it.
  const shownRef = React.useRef(index);
  React.useEffect(() => {
    shownRef.current = index;
    reliefRef.current?.show(index);
  }, [index]);

  // The paper relief: printed once, and redrawn only while it is turning.
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const density = Math.min(2.5, (window.devicePixelRatio || 1) * Math.max(1, scale));
    canvas.width = Math.round(ART.width * density);
    canvas.height = Math.round(ART.height * density);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const relief = createRelief(
      canvas,
      WORKS.map(work => `/components/paper-bloom/${work.plate}.png`),
      shownRef.current,
      reduce,
    );
    reliefRef.current = relief;
    let frame = 0;
    const tick = (now: number) => {
      relief?.frame(now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      relief?.dispose();
      reliefRef.current = null;
    };
  }, [scale]);

  // Each new line comes in at the bottom and nudges the earlier ones up.
  React.useLayoutEffect(() => {
    const fresh = lineRefs.current.get(step);
    if (step > 0 && fresh) shiftRef.current += fresh.offsetHeight + 6;
  }, [step]);

  // One loop moves the words.
  React.useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = performance.now();
    let shiftAt = NaN;
    const tick = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;

      // The column of words glides up to make room for the newest line.
      shiftRef.current = reduce ? 0 : shiftRef.current * Math.exp(-dt * 11);
      if (Math.abs(shiftRef.current) < 0.05) shiftRef.current = 0;
      if (linesRef.current && shiftRef.current !== shiftAt) {
        shiftAt = shiftRef.current;
        linesRef.current.style.transform = `translateY(${shiftRef.current.toFixed(2)}px)`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // The agent keeps talking: each line holds a moment, then the next comes in.
  React.useEffect(() => {
    if (!loop || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setStep(s => s + 1), lineMs(line.text));
    return () => window.clearTimeout(timer);
  }, [loop, step, line.text]);

  const font = "var(--font-geist-sans), Helvetica, Arial, sans-serif";
  const ink = "#e4e6ea";
  const emboss = "0 -1px 0 rgba(0,0,0,0.85), 0 1px 0 rgba(255,255,255,0.12)";

  return (
    <div className={className} style={{ width: W * scale, height: H * scale }}>
      <div
        style={{
          position: "relative",
          width: W,
          height: H,
          overflow: "hidden",
          borderRadius: 18,
          background: "#1c1c1e",
          transform: `scale(${scale})`,
          transformOrigin: "0 0",
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ position: "absolute", inset: 0 }} aria-hidden>
          <defs>
            <filter id={id("goo")} x="0" y="0" width={W} height={H} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
              <feGaussianBlur stdDeviation="7" />
              <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10" />
            </filter>
            {/* The pressed well under the close button. */}
            <g id={id("bar")} filter={url("goo")}>
              <circle cx={CLOSE.x} cy={CLOSE.y} r={CLOSE.r} fill="#0e0e10" />
            </g>
          </defs>
          {/* The paper under the close button, pressed a shade deeper. */}
          <use href={`#${id("bar")}`} />
        </svg>

        {/* The painting, blind-embossed into the black paper. */}
        <canvas
          ref={canvasRef}
          aria-hidden
          style={{ position: "absolute", left: ART.left, top: ART.top, width: ART.width, height: ART.height }}
        />

        {/* Light across thick paper: fibre tooth everywhere, and the close
            button pressed below the surface. Neutral is 50% grey. */}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          style={{ position: "absolute", inset: 0, mixBlendMode: "hard-light", pointerEvents: "none" }}
          aria-hidden
        >
          <defs>
            <filter
              id={id("paper")}
              x="0"
              y="0"
              width={W}
              height={H}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              {/* Pressed shapes become low ground. */}
              <feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="pb" />
              <feComponentTransfer in="pb" result="up">
                <feFuncA type="table" tableValues="1 0" />
              </feComponentTransfer>
              {/* Paper tooth: a fine bumpy height field. */}
              <feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves="4" seed="11" result="coarse" />
              <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="5" result="fineTooth" />
              <feComposite in="coarse" in2="fineTooth" operator="arithmetic" k2="0.7" k3="0.3" result="tooth" />
              <feComposite in="up" in2="tooth" operator="arithmetic" k2="0.8" k3="0.2" result="height" />
              <feDiffuseLighting in="height" surfaceScale="4" diffuseConstant="1" lightingColor="#fff" result="lit">
                <feDistantLight azimuth="270" elevation="52" />
              </feDiffuseLighting>
              <feComponentTransfer in="lit" result="lit0">
                <feFuncR type="linear" slope="0.68" intercept="-0.03" />
                <feFuncG type="linear" slope="0.68" intercept="-0.03" />
                <feFuncB type="linear" slope="0.68" intercept="-0.03" />
              </feComponentTransfer>
              <feComponentTransfer in="lit0" result="light">
                <feFuncR type="table" tableValues="0.3 0.5 0.78" />
                <feFuncG type="table" tableValues="0.3 0.5 0.78" />
                <feFuncB type="table" tableValues="0.3 0.5 0.78" />
                <feFuncA type="linear" slope="0" intercept="1" />
              </feComponentTransfer>
              {/* The upper wall of every recess throws a shadow down into it. */}
              <feOffset in="SourceAlpha" dy="6" result="low" />
              <feGaussianBlur in="low" stdDeviation="2.4" result="lowb" />
              <feComposite in="SourceAlpha" in2="lowb" operator="out" result="lip" />
              <feGaussianBlur in="lip" stdDeviation="1.2" result="lipb" />
              <feColorMatrix in="lipb" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.55 0" result="lipShadow" />
              <feComposite in="lipShadow" in2="light" operator="over" />
            </filter>
          </defs>
          <g filter={url("paper")}>
            <use href={`#${id("bar")}`} />
          </g>
        </svg>

        <style>{`@keyframes pb-line-in { from { opacity: 0; transform: translateY(10px); filter: blur(3px) } to { opacity: 1; transform: none; filter: none } }`}</style>
        {/* A still title in the top left. */}
        <div
          style={{
            position: "absolute",
            left: 34,
            top: 35,
            maxWidth: CLOSE.x - CLOSE.r - 50,
            color: ink,
            fontFamily: font,
            fontSize: 17,
            fontWeight: 600,
            letterSpacing: "-0.01em",
            textShadow: emboss,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            pointerEvents: "none",
          }}
        >
          Shan shui
        </div>

        {/* What the agent says, line by line under the painting. The newest line
            sits at the bottom; earlier ones step back and fade out at the top. */}
        <div
          aria-live="polite"
          style={{
            position: "absolute",
            left: 36,
            top: TALK.top,
            width: ART.width,
            height: TALK.bottom - TALK.top,
            overflow: "hidden",
            display: "flex",
            alignItems: "flex-end",
            color: ink,
            fontFamily: font,
            fontSize: 18,
            fontWeight: 500,
            lineHeight: 1.3,
            letterSpacing: "-0.01em",
            textShadow: emboss,
            pointerEvents: "none",
            maskImage: "linear-gradient(to bottom, transparent 0%, #000 45%)",
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, #000 45%)",
          }}
        >
          <div ref={linesRef} style={{ width: "100%" }}>
            {[step - 2, step - 1, step]
              .filter(k => k >= 0)
              .map(k => {
                const age = step - k;
                return (
                  <div
                    key={k}
                    ref={el => {
                      if (el) lineRefs.current.set(k, el);
                      else lineRefs.current.delete(k);
                    }}
                    aria-hidden={age > 0}
                    style={{
                      marginTop: 6,
                      opacity: age === 0 ? 1 : age === 1 ? 0.38 : 0,
                      transition: "opacity 400ms ease",
                      animation: age === 0 ? "pb-line-in 420ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards" : undefined,
                    }}
                  >
                    {LINES[k % LINES.length].text}
                  </div>
                );
              })}
          </div>
        </div>

        {/* Decorative, like the rest of the sheet's chrome. */}
        <button
          type="button"
          aria-label="Close"
          tabIndex={-1}
          style={{
            position: "absolute",
            left: CLOSE.x - CLOSE.r,
            top: CLOSE.y - CLOSE.r,
            width: CLOSE.r * 2,
            height: CLOSE.r * 2,
            borderRadius: 999,
            background: "transparent",
            border: 0,
            color: ink,
            display: "grid",
            placeItems: "center",
            cursor: "pointer",
            filter: "drop-shadow(0 -1px 0 rgba(0,0,0,0.75)) drop-shadow(0 1px 0 rgba(255,255,255,0.16))",
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>

        {/* Fine fibres and a faint mottle printed over everything, neutral at 50% grey. */}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          style={{ position: "absolute", inset: 0, mixBlendMode: "hard-light", pointerEvents: "none" }}
          aria-hidden
        >
          <defs>
            <filter id={id("grain")} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="fine" />
              <feColorMatrix in="fine" type="saturate" values="0" result="fineg" />
              <feComponentTransfer in="fineg" result="fine2">
                <feFuncR type="linear" slope="0.2" intercept="0.41" />
                <feFuncG type="linear" slope="0.2" intercept="0.41" />
                <feFuncB type="linear" slope="0.2" intercept="0.41" />
                <feFuncA type="linear" slope="0" intercept="1" />
              </feComponentTransfer>
              <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="3" result="mottle" />
              <feColorMatrix in="mottle" type="saturate" values="0" result="mottleg" />
              <feComponentTransfer in="mottleg" result="mottle2">
                <feFuncR type="linear" slope="0.04" intercept="0.48" />
                <feFuncG type="linear" slope="0.04" intercept="0.48" />
                <feFuncB type="linear" slope="0.04" intercept="0.48" />
                <feFuncA type="linear" slope="0" intercept="1" />
              </feComponentTransfer>
              <feComposite in="fine2" in2="mottle2" operator="arithmetic" k2="1" k3="1" k4="-0.5" />
            </filter>
          </defs>
          <rect width={W} height={H} filter={url("grain")} />
        </svg>
      </div>
    </div>
  );
}

/** The sheet shrunk to fit whatever space its parent gives it, centred. */
export function PaperBloomFit({ loop = true }: { loop?: boolean }) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState<number | null>(null);
  React.useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setFit(Math.min(1, el.clientWidth / W, el.clientHeight / H));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={boxRef} style={{ position: "relative", width: "100%", height: "100%", minHeight: 0 }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          visibility: fit === null ? "hidden" : "visible",
        }}
      >
        <PaperBloom loop={loop} scale={fit ?? 1} />
      </div>
    </div>
  );
}
