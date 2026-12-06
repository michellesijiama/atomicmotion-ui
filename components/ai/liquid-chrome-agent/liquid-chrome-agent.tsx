"use client";

import * as React from "react";

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Inlined so this folder is self-contained — copy it anywhere and it works.
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type LiquidChromeAgentProps = {
  className?: string;
  /** Gallery card flag. The card shows a poster instead, so this is accepted and ignored. */
  loop?: boolean;
  /** Out-of-focus amount for the chrome, in CSS pixels. The card frosts it further. */
  blur?: number;
};

// An autonomous morning agent as one floating widget panel. It wakes
// folded, a pill with the agent, what it is doing and a Speak button, and
// opens on a spring while the agent drops from the pill into its dial.
// Then it reads your Oura ring, sees you slept short, books a Lyft to the
// office and orders your Starbucks latte downstairs. The top tile is what it
// says; the black card below is what it did, laid out like a Live Activity
// for that app (sleep score, pickup time and plate, order
// progress). The round dial is the agent itself: black dots that fuse like
// ink, one soft dot at rest that splits into a circling cluster while it
// thinks, bobs while it talks and swells with your voice while it listens.
// Behind the frosted panel a liquid chrome object melts into a new
// geometric form for every beat. It ignores the pointer.
//
// One WebGL2 context, three passes, no three.js:
//
//   1. The chrome is ray-marched into a texture. Every form
//      is a signed distance field, so a morph is a straight mix of two
//      fields plus a wobble that peaks halfway, which is what makes it read
//      as liquid rather than as a cross-fade.
//   2. A smooth golden-angle disc blur, almost none over the page and heavy
//      under the panel: the panel's frosted glass.
//   3. Full resolution: the milky pane, its grain and edge, and the dial's
//      face, placed over slots measured from the DOM.

// The agent's beats. Each one is a chrome form and a decision.
const STAGES = 3;
const READ = 2.0; // seconds the replies wait for you before it picks one
const PICK = 0.5; // seconds a reply takes to be chosen before it thinks
const MORPH = 3.0; // seconds of thinking, which is the slow melt to the next form
const LISTEN = 2.8; // seconds it listens after Speak, before it thinks
const WORD = 0.11; // seconds per spoken word
// The chrome is ray-marched at this many pixels per CSS pixel. Outside the
// panel it is shown sharp, so it cannot drop to the half resolution a blur
// would hide.
const CHROME_RES = 2; // chrome pixels per CSS px, capped by the screen's own density
// The morning opens folded: the pill reads your Oura ring for UNFOLD more
// seconds before it opens, then the first line starts WAKE in.
const UNFOLD = 1.6;
const WAKE = UNFOLD + 1.6;

/** The apps it works in. Marks are simplified, single-colour stand-ins. */
type AppName = "oura" | "lyft" | "starbucks";

// A reply that is just the thumbs-up emoji, read out as "Thumbs up".
const THUMBS = "\u{1F44D}";

type Decision = {
  /** What you might say to it, shown word by word while it listens. */
  ask: string;
  /** What it does while it thinks: first it reads, then it acts. */
  thinking: [string, string];
  /** What it tells you, typed out word by word. */
  say: string;
  /** The app it worked in, whose card appears once it has said it. */
  app: AppName;
  /** Three quick replies once it has spoken, the suggested one first. Each
   *  is something its next line answers, so any of them moves the morning on. */
  replies: [string, string, string];
};

// One morning, in three beats. Index i matches chrome form i.
const DECISIONS: Decision[] = [
  {
    ask: "How did I sleep",
    thinking: ["Waking up with you", "Reading your Oura ring"],
    say: "You slept 5h 40m, about 2 hours short",
    app: "oura",
    replies: ["Get me to work", "I'm late", "Let me rest"],
  },
  {
    ask: "How do I get to work",
    thinking: ["Checking your 9:30 meeting", "Booking on Lyft"],
    say: "Lyft booked for 8:30, rest on the way",
    app: "lyft",
    replies: ["Get me coffee", "My usual", "Something warm"],
  },
  {
    ask: "Can I get a coffee",
    thinking: ["Finding your usual order", "Ordering on DoorDash"],
    say: "Your oat latte arrives downstairs at 8:25",
    app: "starbucks",
    replies: ["All set", "Remind me later", THUMBS],
  },
];

// The chrome sits behind the panel, centred this far above the stage's middle
// (in units of the stage's shorter side), at this focal length (larger is
// bigger). At 1.0 the widest form, spikes included, spans about three
// quarters of the shorter side, so it is never cropped.
const CHROME_OFFSET = 0;
const CHROME_FOCAL = 1.35;

// The panel's natural size in CSS px, and how much of the stage it may take.
const PANEL_W = 400;
const PANEL_H = 368;
// Folded, the panel is just its top row: a pill, like an island before it opens.
const FOLD_W = 336;
const FOLD_H = 86;
const PANEL_FIT = { w: 0.74, h: 0.44 };

const FONT_STACK = 'var(--font-poppins), Poppins, ui-sans-serif, system-ui, sans-serif';

const VERTEX = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Pass 1: the chrome object, ray-marched into a low-resolution texture.
const CHROME_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec3 uBg; // the page colour behind the scene
uniform float uTime;
uniform int uStageA;
uniform int uStageB;
uniform float uMix;
uniform vec2 uRot;
uniform float uFocal;
uniform vec2 uOffset;
uniform float uVoice;
out vec4 outColor;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
// 0. A flat ribbon bent into a ring that twists one and a half times.
float sdRibbon(vec3 p) {
  float ang = atan(p.z, p.x);
  vec2 q = vec2(length(p.xz) - 0.66, p.y);
  q = rot(ang * 1.5 + uTime * 0.35) * q;
  vec2 b = abs(q) - vec2(0.3, 0.07);
  return (length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.06) * 0.8;
}

// A cone with rounded ends from a (radius r1) to b (radius r2).
float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a;
  float l2 = dot(ba, ba);
  float rr = r1 - r2;
  float a2 = l2 - rr * rr;
  float il2 = 1.0 / l2;
  vec3 pa = p - a;
  float y = dot(pa, ba);
  float z = y - l2;
  vec3 xv = pa * l2 - ba * y;
  float x2 = dot(xv, xv);
  float y2 = y * y * l2;
  float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

// 2. A star: a core with fourteen tapered spikes along the axes and the
// cube diagonals, folded into one octant so it costs four cones.
float sdUrchin(vec3 p) {
  vec3 a = abs(p);
  float d = length(p) - 0.5;
  d = smin(d, sdRoundCone(a, vec3(0.0), vec3(0.95, 0.0, 0.0), 0.21, 0.065), 0.08);
  d = smin(d, sdRoundCone(a, vec3(0.0), vec3(0.0, 0.95, 0.0), 0.21, 0.065), 0.08);
  d = smin(d, sdRoundCone(a, vec3(0.0), vec3(0.0, 0.0, 0.95), 0.21, 0.065), 0.08);
  d = smin(d, sdRoundCone(a, vec3(0.0), vec3(0.5), 0.21, 0.065), 0.08);
  return d;
}

// 1. A gyroscope: three thin rings at right angles around a small core.
float sdTorus(vec2 q, float r) { return length(q) - r; }
float sdGyro(vec3 p) {
  float d = length(p) - 0.32;
  d = min(d, sdTorus(vec2(length(p.xz) - 0.82, p.y), 0.075));
  // The inner rings spin on their own axes, like a gimbal.
  vec3 q = p;
  q.xz = rot(uTime * 0.5) * q.xz;
  d = min(d, sdTorus(vec2(length(q.xy) - 0.66, q.z), 0.075));
  q.xy = rot(uTime * 0.7) * q.xy;
  d = min(d, sdTorus(vec2(length(q.yz) - 0.5, q.x), 0.075));
  return d;
}

float shape(int i, vec3 p) {
  if (i == 0) return sdRibbon(p);
  if (i == 1) return sdGyro(p);
  return sdUrchin(p);
}

float map(vec3 pw) {
  vec3 p = pw;
  p.xz = rot(uRot.x) * p.xz;
  p.yz = rot(uRot.y) * p.yz;
  float d = mix(shape(uStageA, p), shape(uStageB, p), uMix);
  // The wobble is what turns a mix into a melt: it swells halfway through
  // each change, then settles.
  float w = sin(3.14159 * uMix) * 0.035 + uVoice * 0.025;
  d += w * sin(pw.x * 4.0 + uTime * 1.2) * sin(pw.y * 4.3 - uTime * 1.0) * sin(pw.z * 3.9 + uTime * 0.8);
  // It swells a little with the voice it hears.
  d -= uVoice * 0.04;
  return d;
}

// A greyscale photo studio: dark ceiling with three bright windows, a hard
// dark horizon and a white floor. Chrome is nothing but this, reflected.
float env(vec3 r) {
  float y = r.y;
  float a = atan(r.x, r.z) + uTime * 0.08;
  float c = mix(0.72, 0.08, smoothstep(0.05, 0.7, y));
  c = mix(c, 0.98, smoothstep(0.0, -0.3, y));
  c -= 0.55 * exp(-pow((y - 0.02) * 9.0, 2.0));
  float win = smoothstep(0.34, 0.2, abs(sin(a * 1.5)));
  win *= smoothstep(0.08, 0.3, y) * smoothstep(0.95, 0.6, y);
  c = mix(c, 1.0, win * 0.95);
  c = mix(c, 1.0, smoothstep(0.85, 0.97, y) * 0.7);
  return clamp(c, 0.0, 1.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y) - uOffset;
  vec3 ro = vec3(0.0, 0.0, 3.2);
  vec3 rd = normalize(vec3(uv, -uFocal));
  // How wide one pixel is at distance t, for edge coverage.
  float pix = 1.0 / (min(uRes.x, uRes.y) * uFocal);
  float t = 1.6;
  float hit = -1.0;
  float near = 1e9; // closest approach, in pixels
  float nearT = t;
  for (int i = 0; i < 120; i++) {
    float d = map(ro + rd * t);
    float r = d / (pix * t);
    if (r < near) { near = r; nearT = t; }
    if (r < 0.2) { hit = t; break; }
    t += d * 0.8;
    if (t > 5.0) break;
  }
  // A ray that only grazes the object still covers part of its pixel, so
  // the silhouette fades over one pixel instead of stepping.
  float cover = hit > 0.0 ? 1.0 : clamp(1.0 - near, 0.0, 1.0);
  vec3 col = uBg;
  if (cover > 0.0) {
    float th = hit > 0.0 ? hit : nearT;
    vec3 p = ro + rd * th;
    // Normals sampled about a pixel wide, so thin tips don't shimmer.
    float ne = max(0.0015, pix * th * 0.8);
    vec2 e = vec2(ne, -ne);
    vec3 n = normalize(
      e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) +
      e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
    float c = env(reflect(rd, n));
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    c = c * (0.86 + 0.14 * fres) + 0.04 * fres;
    float ao = clamp(map(p + n * 0.12) / 0.12, 0.0, 1.0);
    col = mix(uBg, vec3(c * (0.65 + 0.35 * ao)), cover);
  }
  outColor = vec4(col, 1.0);
}
`;

// Pass 2: blur the chrome like a lens, only under the card. A smooth disc, with no per-pixel
// randomness: random sample angles turn the moving chrome into sparkling
// noise. The pane's grain comes later, and holds still.
const BLUR_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uUnit;
uniform float uBlur;
uniform vec4 uCard;
uniform float uCardR;
out vec4 outColor;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / uUnit;
  float inCard = 1.0 - smoothstep(-0.02, 0.02, sdRoundBox(p - uCard.xy, uCard.zw, uCardR));
  // Outside the panel the chrome stays sharp; under it, the frosted glass.
  float radius = uBlur * 1.7 * inCard;
  if (radius < 0.5) {
    // An explicit level: inside a branch the GPU can't guess one.
    outColor = vec4(textureLod(uTex, frag / uRes, 0.0).rgb, 1.0);
    return;
  }
  // Taps sit about 0.3 radius apart, so read a mip level that wide.
  float lod = log2(max(1.0, radius * 0.3));
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 36; i++) {
    float fi = float(i) + 0.5;
    float r = sqrt(fi / 36.0) * radius;
    float a = fi * 2.39996;
    acc += textureLod(uTex, (frag + vec2(cos(a), sin(a)) * r) / uRes, lod).rgb;
  }
  outColor = vec4(acc / 36.0, 1.0);
}
`;

// Pass 3: the frosted pane and the logo, full resolution.
const COMPOSITE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uUnit;
uniform vec4 uCard;
uniform float uCardR;
uniform vec3 uDisc; // the dial: centre and radius, in units
uniform float uDiscAlpha; // the dial's white face: 0 folded in the pill, 1 open
uniform vec3 uAgent; // the agent: centre and scale, in units
uniform vec4 uDots[6]; // its dots: offset and radius, in agent scale
out vec4 outColor;

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// The agent: a few black dots that fuse like drops of ink where they meet,
// so one dot can split into a cluster and pull back together.
float agent(vec2 p, vec2 c, float s) {
  vec2 q = (p - c) / s;
  if (length(q) > 2.2) return 1.0;
  float d = 1e5;
  for (int i = 0; i < 6; i++) {
    d = smin(d, length(q - uDots[i].xy) - uDots[i].z, 0.24);
  }
  return d * s;
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / uUnit;

  vec3 col = texture(uTex, frag / uRes).rgb;
  float px = 1.0 / uUnit;

  // The card: a milky pane with a fine static grain and a bright hairline.
  float card = sdRoundBox(p - uCard.xy, uCard.zw, uCardR);
  float inCard = 1.0 - smoothstep(-px, px, card);
  // Frosted enough that black text stays readable over the darkest chrome,
  // while the liquid still shows through.
  col = mix(col, vec3(0.97), 0.66 * inCard);
  col += (hash(floor(frag) * 1.37 + 3.1) - 0.5) * 0.03 * inCard;
  float edge = 1.0 - smoothstep(0.0, px * 1.3, abs(card + px * 0.5));
  col = mix(col, vec3(1.0), 0.7 * edge);

  // The dial: a flat near-white disc with the agent on it at full black.
  // Folded only the agent shows, straight on the glass; both stay inside
  // the panel as it moves.
  float show = inCard;
  float disc = length(p - uDisc.xy) - uDisc.z;
  float inDisc = 1.0 - smoothstep(-px, px, disc);
  col = mix(col, vec3(0.99), 0.95 * show * uDiscAlpha * inDisc);
  float g = agent(p, uAgent.xy, uAgent.z);
  // A fixed pixel-wide edge: fwidth would spike where agent() stops
  // early, and draw a dotted ring around the dial.
  col = mix(col, vec3(0.03), show * (1.0 - smoothstep(-px * 0.6, px * 0.6, g)));

  outColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(log ?? "shader compile failed");
  }
  return shader;
}

function link(gl: WebGL2RenderingContext, fragment: string) {
  const program = gl.createProgram();
  if (!program) throw new Error("program");
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, "aPos");
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "program link failed");
  }
  return program;
}

function uniforms(gl: WebGL2RenderingContext, program: WebGLProgram, names: string[]) {
  const out: Record<string, WebGLUniformLocation | null> = {};
  for (const name of names) out[name] = gl.getUniformLocation(program, name);
  return out;
}

const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

// Morph progress for a position inside one stage.
function morphAt(local: number, hold: number) {
  return easeInOutCubic(Math.min(1, Math.max(0, (local - hold) / MORPH)));
}

// The agent is six dots (x, y, radius, in its own scale) that spring toward
// a pose for each state. Resting it is one soft dot; talking, three dots
// bob like a typing indicator; thinking, a cluster circles and breathes;
// listening, a core swells with your voice while satellites drift. Dots
// with nothing to do hide inside the others.
type Dot = [number, number, number];
function agentPose(state: "rest" | "talk" | "think" | "listen" | "wait", t: number, voice: number): Dot[] {
  // Waiting on you: the dot breathes while one small dot circles it, so it
  // reads as attentive rather than finished.
  if (state === "wait") {
    const a = t * 1.4;
    const core = 0.5 + 0.03 * Math.sin(t * 1.6);
    return [[0, 0, core], [Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.12], [0, 0, 0.28], [0, 0, 0.28], [0, 0, 0.28], [0, 0, 0.28]];
  }
  if (state === "talk") {
    const row = [-0.62, 0, 0.62].map((x, i): Dot => [x, 0.16 * Math.sin(t * 6.5 - i * 0.9), 0.27]);
    return [...row, [row[0][0], row[0][1], 0.15], [row[1][0], row[1][1], 0.15], [row[2][0], row[2][1], 0.15]];
  }
  if (state === "think") {
    const ring = 0.52 + 0.1 * Math.sin(t * 2.1);
    const dots = Array.from({ length: 5 }, (_, i): Dot => {
      const a = t * 1.5 + (i / 5) * Math.PI * 2;
      return [Math.cos(a) * ring, Math.sin(a) * ring, 0.2 + 0.05 * Math.sin(t * 3 + i * 1.3)];
    });
    return [...dots, [0, 0, 0.12]];
  }
  if (state === "listen") {
    const sats = Array.from({ length: 4 }, (_, i): Dot => {
      const a = t * 0.5 + (i / 4) * Math.PI * 2;
      const r = 0.8 + 0.12 * voice;
      return [Math.cos(a) * r, Math.sin(a) * r, 0.09 + 0.08 * voice];
    });
    return [[0, 0, 0.36 + 0.22 * voice], ...sats, [0, 0, 0.2]];
  }
  const breathe = 0.6 + 0.03 * Math.sin(t * 1.6);
  return [[0, 0, breathe], [0, 0, 0.3], [0, 0, 0.3], [0, 0, 0.3], [0, 0, 0.3], [0, 0, 0.3]];
}


type View = {
  item: number;
  /** Folded to its top row, like an island before it opens. */
  folded: boolean;
  thinking: boolean;
  line: number;
  listening: boolean;
  /** Words of your question heard so far. */
  words: number;
  /** Words of its answer said so far. */
  said: number;
  /** Whether what it did has appeared. */
  confirmed: boolean;
  /** The reply being chosen, tapped or picked for you, or -1. */
  picked: number;
  /** Whether it picked for you, so a fingertip shows the press. */
  auto: boolean;
};

const VIEW_START: View = { item: 0, folded: true, thinking: false, line: 0, listening: false, words: 0, said: 0, confirmed: false, picked: -1, auto: false };

// Line pictures for what it did, on a 28 pt grid.
const APP_LABEL: Record<AppName, string> = { oura: "Oura", lyft: "Lyft", starbucks: "Starbucks" };

// Single-colour marks for the apps it works in: simplified stand-ins drawn
// for this concept, not the brands' official artwork.
function AppMark({ name, size = 24 }: { name: AppName; size?: number }) {
  const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const marks: Record<AppName, React.ReactNode> = {
    // A ring with a bar above it.
    oura: (
      <g {...stroke} strokeWidth={2}>
        <circle cx="12" cy="14" r="6.2" />
        <path d="M8.6 4.6h6.8" />
      </g>
    ),
    lyft: (
      <text x="12" y="15" fontSize="9" fill="currentColor" fontFamily="inherit" fontWeight={700} textAnchor="middle">
        lyft
      </text>
    ),
    // A takeaway cup with its lid.
    starbucks: (
      <g {...stroke}>
        <path d="M6 8h12M7 8l1.3 12.2a1.6 1.6 0 001.6 1.4h4.2a1.6 1.6 0 001.6-1.4L17 8" />
        <path d="M7.5 8V6.4A1.4 1.4 0 018.9 5h6.2a1.4 1.4 0 011.4 1.4V8M7.6 12.5h8.8" />
      </g>
    ),
  };
  return (
    <svg aria-label={APP_LABEL[name]} role="img" width={size} height={size} viewBox="0 0 24 24">
      {marks[name]}
    </svg>
  );
}

// Real photos for each card, from the apps themselves. Drop licensed images
// into public/components/liquid-chrome-agent/ and list them here; until
// then each card shows a quiet empty frame where the photo goes.
const PHOTOS: Record<AppName, string | undefined> = {
  oura: undefined,
  lyft: undefined,
  starbucks: "/components/liquid-chrome-agent/starbucks-latte.jpg",
};
// The person on the other end: the driver.
const FACES: Partial<Record<AppName, string>> = {
  lyft: "/components/liquid-chrome-agent/driver-sam.jpg",
};

function Photo({ app, src = PHOTOS[app], className }: { app: AppName; src?: string; className?: string }) {
  return (
    <span className={cn("lca-pop relative size-12 shrink-0 overflow-hidden rounded-[14px] bg-white/12", className)}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- plain img keeps the component framework-free
        <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
      )}
    </span>
  );
}

// A person on the other end: their headshot, or their initial until one is
// supplied.
function Avatar({ src, name, size }: { src?: string; name: string; size: number }) {
  return (
    <span className="lca-pop relative shrink-0" style={{ width: size, height: size }}>
      <span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-full bg-white/15 text-[12px] font-medium">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- plain img keeps the component framework-free
          <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          name[0]
        )}
      </span>
    </span>
  );
}

// Every card opens with its app's icon, iOS style and always the same size
// in the same corner, so you can tell at a glance which app is talking.
// The marks are simplified stand-ins, not the brands' official artwork.
const APP_ICON = 24;

function AppIcon({ app }: { app: AppName }) {
  const look: Record<AppName, { background: string; mark: React.ReactNode }> = {
    oura: {
      background: "#0b0b0c",
      mark: (
        <span className="text-white">
          <AppMark name="oura" size={16} />
        </span>
      ),
    },
    lyft: {
      background: LYFT,
      mark: <span className="text-[9px] font-bold tracking-[-0.03em] text-white">lyft</span>,
    },
    starbucks: {
      background: DASH,
      mark: (
        <svg viewBox="0 0 24 24" width={APP_ICON * 0.78} height={APP_ICON * 0.78} aria-hidden>
          <path transform="translate(0.4 -0.7)" d="M4.2 8.3h10.3a4.4 4.4 0 010 8.8H9.3l-1.7-2.5h6.9a1.9 1.9 0 000-3.8H6z" fill="white" />
        </svg>
      ),
    },
  };
  return (
    <span
      role="img"
      aria-label={app === "starbucks" ? "DoorDash" : APP_LABEL[app]}
      className="lca-pop flex shrink-0 items-center justify-center ring-1 ring-inset ring-white/15"
      style={{ width: APP_ICON, height: APP_ICON, borderRadius: APP_ICON * 0.28, background: look[app].background }}
    >
      {look[app].mark}
    </span>
  );
}

// The head every card shares, in two clear levels: a quiet row with the app
// icon, what this is and a secondary detail, then the one value that matters
// set large on its own line.
function CardHead({
  app,
  label,
  value,
  children,
}: {
  app: AppName;
  label: string;
  value: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div>
      {/* Where it comes from: the app and what this is, quiet. */}
      <div className="flex h-6 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <AppIcon app={app} />
          <span className="lca-fade truncate text-[12px] text-white/60" style={{ animationDelay: "80ms" }}>
            {label}
          </span>
        </div>
        {children && (
          <div className="lca-fade shrink-0" style={{ animationDelay: "160ms" }}>
            {children}
          </div>
        )}
      </div>
      {/* The one thing to know, loud. */}
      <div
        className="lca-fade mt-2 truncate text-[26px] font-medium leading-none tracking-[-0.03em]"
        style={{ animationDelay: "120ms" }}
      >
        {value}
      </div>
    </div>
  );
}

// One night as Oura charts it: stages in minutes from 1:04 am to 7:02 am.
// 0 awake, 1 REM, 2 light, 3 deep. 5h 40m asleep, 18m awake.
const NIGHT: [number, number][] = [
  [0, 6], [2, 22], [3, 38], [2, 30], [1, 14], [2, 26], [3, 24], [2, 20], [0, 4],
  [2, 28], [1, 22], [2, 30], [3, 12], [2, 24], [1, 26], [2, 24], [0, 8],
];
// Oura's palette: cream for awake, three blues from REM down to deep.
const STAGE_COLOR = ["#f2ebe6", "#a8d8f2", "#48b0e6", "#2b6a8f"];
const NIGHT_LENGTH = NIGHT.reduce((sum, [, minutes]) => sum + minutes, 0);
const NIGHT_BARS = NIGHT.map(([stage, minutes], i) => ({
  stage,
  minutes,
  at: NIGHT.slice(0, i).reduce((sum, [, m]) => sum + m, 0),
}));
const ROW = 14; // vertical step between stage rows, in chart units

function Hypnogram() {
  return (
    <svg viewBox={`0 0 ${NIGHT_LENGTH} 54`} preserveAspectRatio="none" className="lca-sweep block h-[30px] w-full" aria-label="Sleep stages from 1:04 am to 7:02 am" role="img">
      {NIGHT_BARS.map(({ stage, minutes, at }, i) => {
        const next = NIGHT_BARS[i + 1];
        return (
          <React.Fragment key={at}>
            <rect x={at} y={stage * ROW} width={minutes} height={12} fill={STAGE_COLOR[stage]} />
            {next && (
              <line
                x1={at + minutes}
                x2={at + minutes}
                y1={Math.min(stage, next.stage) * ROW + 6}
                y2={Math.max(stage, next.stage) * ROW + 6}
                stroke="white"
                strokeOpacity={0.35}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </React.Fragment>
        );
      })}
    </svg>
  );
}

// Oura's Time Asleep card: the total and score, then the night itself.
function OuraCard() {
  return (
    <div className="flex h-full flex-col justify-between">
      <CardHead app="oura" label="Time asleep" value="5h 40m">
        <span className="rounded-full bg-white/12 px-2 py-[3px] text-[11px] text-white/70">
          Score <span className="font-medium text-white">62</span>
        </span>
      </CardHead>
      <div>
        <Hypnogram />
        <div className="lca-fade mt-1 flex justify-between text-[11px] text-white/60" style={{ animationDelay: "380ms" }}>
          <span>1:04 am</span>
          <span>7:02 am</span>
        </div>
      </div>
    </div>
  );
}

// Lyft's Live Activity: when the car arrives, who is driving it and in what,
// and the route on a small map to the side.
const LYFT = "#ff00bf";

function LyftCard() {
  return (
    <div className="flex h-full gap-2.5">
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <CardHead app="lyft" label="Arrives in" value="4 min" />
        <div className="lca-fade flex items-center gap-2" style={{ animationDelay: "240ms" }}>
          <Avatar src={FACES.lyft} name="Sam" size={28} />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[12px] font-medium">Sam, 4.9 ★</div>
            <div className="truncate text-[11px] text-white/65">Grey Camry</div>
            <div className="truncate text-[11px] tracking-[0.04em] text-white/65">7XJK284</div>
          </div>
        </div>
      </div>
      {/* The route: a few streets, the line it will drive, and the car on it. */}
      <div className="lca-pop relative w-[68px] shrink-0 overflow-hidden rounded-[18px] bg-[#1c1d22]" style={{ animationDelay: "160ms" }}>
        <svg viewBox="0 0 74 100" className="absolute inset-0 size-full" aria-hidden>
          <g stroke="white" strokeOpacity={0.09} strokeWidth={1.2}>
            {[14, 30, 46, 62].map((x) => (
              <path key={`v${x}`} d={`M${x} 0v100`} />
            ))}
            {[16, 34, 52, 70, 88].map((y) => (
              <path key={`h${y}`} d={`M0 ${y}h74`} />
            ))}
          </g>
          <path
            className="lca-route"
            d="M14 70V34h44V16"
            fill="none"
            stroke={LYFT}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
          />
          <circle cx="14" cy="70" r="4" fill="black" stroke={LYFT} strokeWidth={2} />
          <rect x="52" y="10" width="12" height="12" rx="4" fill="white" />
        </svg>
      </div>
    </div>
  );
}

// DoorDash's delivery Live Activity: when it reaches you on top, then the
// order and how far along the road it is.
const DASH = "#ff3008";

function StarbucksCard() {
  return (
    <div className="flex h-full flex-col justify-between">
      <CardHead
        app="starbucks"
        label="At your door"
        value={
          <>
            in <span style={{ color: DASH }}>8m</span>
          </>
        }
      />
      <div className="flex items-center gap-2.5">
        <Photo app="starbucks" className="size-9 rounded-[10px]" />
        <div className="lca-fade min-w-0 flex-1" style={{ animationDelay: "220ms" }}>
          <div className="truncate text-[12px] font-medium leading-tight">Starbucks oat latte</div>
          {/* The road from the store to you, with the bag riding along it. */}
          <div className="relative mt-2 h-[5px] rounded-full bg-white/15">
            <span className="lca-grow absolute inset-y-0 left-0 rounded-full" style={{ background: DASH }}>
              <span
                className="absolute -right-[7px] top-1/2 flex size-[14px] -translate-y-1/2 items-center justify-center rounded-[4px]"
                style={{ background: DASH }}
              >
                <svg viewBox="0 0 10 10" className="size-2" aria-hidden>
                  <path d="M2 3.5h6l-.6 5H2.6zM3.6 3.5V2.6a1.4 1.4 0 012.8 0v.9" fill="none" stroke="white" strokeWidth={1.1} strokeLinejoin="round" />
                </svg>
              </span>
            </span>
            <span className="absolute right-1 top-1/2 size-[5px] -translate-y-1/2 rounded-full bg-white/50" />
          </div>
        </div>
      </div>
      <div className="lca-fade flex justify-between text-[11px] font-medium" style={{ animationDelay: "320ms" }}>
        <span>Picked up</span>
        <span className="text-white/65">Delivered</span>
      </div>
    </div>
  );
}

const CARD: Record<AppName, () => React.ReactNode> = { oura: OuraCard, lyft: LyftCard, starbucks: StarbucksCard };

// An Apple-style spring with a slight overshoot: damping 0.72, about 0.8 s.
const SPRING =
  "linear(0, 0.0497, 0.1674, 0.3157, 0.4691, 0.6115, 0.7341, 0.8333, 0.9092, 0.9639, 1.0006, 1.0229, 1.0344, 1.0383, 1.0372, 1.033, 1.0275, 1.0216, 1.016, 1.0111, 1.0071, 1.004, 1.0018, 1.0002, 0.9993, 0.9987, 0.9985, 0.9986, 1)";

// A softer spring for the panel opening: damping 0.86 over 1.2 s, so it
// grows in one calm motion and settles with the faintest overshoot.
const SOFT =
  "linear(0, 0.0138, 0.0498, 0.1014, 0.1632, 0.2309, 0.3013, 0.3717, 0.4403, 0.5059, 0.5673, 0.6242, 0.6762, 0.7233, 0.7653, 0.8027, 0.8355, 0.8641, 0.8889, 0.9102, 0.9283, 0.9436, 0.9564, 0.967, 0.9758, 0.9829, 0.9886, 0.9931, 0.9967, 0.9994, 1.0014, 1.0029, 1.0039, 1.0045, 1.0049, 1.005, 1.005, 1.0048, 1.0046, 1.0043, 1)";

const SAY_WORDS = DECISIONS.map((d) => d.say.split(" ").length);
// How long a decision rests before it thinks: it says its line, the replies
// wait READ for you, then one is chosen over PICK.
const holdOf = (beat: number) => (beat === 0 ? WAKE : 0) + SAY_WORDS[beat] * WORD + 0.45 + READ + PICK;

// The scene: chrome behind, the panel in front.
function ChromeScreen({ blur }: { blur: number }) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const dialRef = React.useRef<HTMLDivElement>(null);
  const seatRef = React.useRef<HTMLSpanElement>(null);
  const sayRef = React.useRef<HTMLParagraphElement>(null);
  const skipRef = React.useRef<(i: number) => void>(() => {});
  const speakRef = React.useRef<() => void>(() => {});
  const [view, setView] = React.useState<View>(VIEW_START);
  // The frame loop reads blur through a ref so changing it never rebuilds the scene.
  const blurRef = React.useRef(blur);
  React.useEffect(() => {
    blurRef.current = blur;
  }, [blur]);

  React.useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const panel = panelRef.current;
    const dial = dialRef.current;
    const seatEl = seatRef.current;
    if (!root || !stage || !panel || !dial || !seatEl) return;

    // A fresh canvas per mount: the cleanup below releases its context, and a
    // canvas whose context was lost cannot hand out a new one.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "absolute inset-0 block h-full w-full";
    // Without WebGL2 the canvas never mounts and the soft CSS ball behind it
    // stays in view.
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) return;

    let chrome: WebGLProgram;
    let blurPass: WebGLProgram;
    let composite: WebGLProgram;
    try {
      chrome = link(gl, CHROME_FRAGMENT);
      blurPass = link(gl, BLUR_FRAGMENT);
      composite = link(gl, COMPOSITE_FRAGMENT);
    } catch (error) {
      console.error("[LiquidChromeAgent]", error);
      return;
    }
    stage.appendChild(canvas);

    const uc = uniforms(gl, chrome, [
      "uRes", "uTime", "uStageA", "uStageB", "uMix", "uRot",
      "uFocal", "uOffset", "uVoice", "uBg",
    ]);
    const ub = uniforms(gl, blurPass, ["uTex", "uRes", "uUnit", "uBlur", "uCard", "uCardR"]);
    const up = uniforms(gl, composite, [
      "uTex", "uRes", "uUnit", "uCard", "uCardR", "uDisc",
      "uAgent", "uDots[0]", "uDiscAlpha",
    ]);

    // One oversized triangle covers the viewport for every pass.
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Two low-resolution targets: the sharp chrome, then the blurred chrome.
    const makeTarget = () => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return { texture, framebuffer: gl.createFramebuffer() };
    };
    const sharp = makeTarget();
    const soft = makeTarget();
    // The blur reads the chrome through its mipmaps, so each of its few taps
    // is already an average of the area around it: no ghost copies or rings.
    gl.bindTexture(gl.TEXTURE_2D, sharp.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Everything is measured from getBoundingClientRect, which includes the
    // panel's CSS scale, so canvas pixels, pointer and DOM slots all agree.
    let rootRect = root.getBoundingClientRect();
    let dpr = 1;
    let lowW = 1;
    let lowH = 1;
    let chromeRes = 1;
    let unit = 1; // on-screen CSS px per shader unit: the screen's shorter side
    // The scene sits on whatever colour the page behind it has, so it blends
    // into a white page or a gray card alike. Read a few times a second.
    const bg = [1, 1, 1];
    let bgReadAt = -1;
    const readBackground = () => {
      for (let el: HTMLElement | null = root.parentElement; el; el = el.parentElement) {
        const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
        if (m && (m.length < 4 || Number(m[3]) > 0)) {
          for (let k = 0; k < 3; k++) bg[k] = Number(m[k]) / 255;
          return;
        }
      }
      bg.fill(1);
    };

    const resize = () => {
      rootRect = root.getBoundingClientRect();
      const width = Math.max(1, rootRect.width);
      const height = Math.max(1, rootRect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      unit = Math.min(width, height);
      // Scale the panel to the stage, from about a phone's width up.
      const panelScale = Math.min(
        1.1,
        (width * PANEL_FIT.w) / PANEL_W,
        (height * PANEL_FIT.h) / PANEL_H,
      );
      panel.style.transform = `translate(-50%, -50%) scale(${panelScale.toFixed(4)})`;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      chromeRes = Math.min(dpr, CHROME_RES);
      lowW = Math.max(1, Math.round(width * chromeRes));
      lowH = Math.max(1, Math.round(height * chromeRes));
      for (const target of [sharp, soft]) {
        gl.bindTexture(gl.TEXTURE_2D, target.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lowW, lowH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (reduceMotion) draw(0);
    };

    // A DOM element's centre and half-size, in shader units (centre origin, y up).
    const measure = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return {
        x: (r.left + r.width / 2 - rootRect.left - rootRect.width / 2) / unit,
        y: -(r.top + r.height / 2 - rootRect.top - rootRect.height / 2) / unit,
        hw: r.width / 2 / unit,
        hh: r.height / 2 / unit,
      };
    };

    // Timeline: a decision rests for its hold, then the agent thinks for
    // MORPH while everything melts into the next one. After the last beat
    // the panel folds away while it thinks, and unfolds into the next morning.
    let beat = STAGES - 1;
    let hold = holdOf(beat);
    let local = hold + MORPH - 1.1; // open folded, a moment before it wakes
    // Where the agent sits: 0 in the pill, 1 in the dial, on a spring.
    let seat = 0;
    let seatVel = 0;
    // The agent's dots and their velocities, eased by a spring.
    const dots: Dot[] = agentPose("rest", 0, 0);
    const dotVel: Dot[] = dots.map((): Dot => [0, 0, 0]);
    const dotData = new Float32Array(24);
    let time = 0;
    let yaw = 0.4;
    let shown: View = VIEW_START;
    // Speak: no microphone, just the shape of one. It "hears" the next
    // decision's question, then thinks and answers with that decision.
    const listen = { active: false, t: 0 };
    let voice = 0;
    // The reply it goes with: the one you tap, or the suggested one if you
    // leave it. Either way it is chosen visibly before it starts thinking.
    let pick = -1;
    let auto = false;

    skipRef.current = (i: number) => {
      if (listen.active || pick >= 0 || local >= hold || !shown.confirmed) return;
      pick = i;
      auto = false;
      local = Math.max(local, hold - PICK);
    };
    speakRef.current = () => {
      if (listen.active || pick >= 0 || local >= hold || shown.folded) return;
      listen.active = true;
      listen.t = 0;
    };

    const draw = (dt: number) => {
      // A hidden or zero-sized stage has no unit to measure in; skip the
      // frame rather than let a divide by zero poison the springs.
      if (!(unit > 0) || !Number.isFinite(unit)) return;
      time += dt;
      local += dt;
      if (listen.active) {
        listen.t += dt;
        if (listen.t >= LISTEN) {
          listen.active = false;
          local = hold; // heard it: start thinking
        } else {
          local = Math.min(local, hold - PICK - 0.01); // hold still while listening
        }
      }
      // A syllable-like envelope while listening, settling to nothing after.
      const voiceTarget = listen.active
        ? 0.3 + 0.6 * Math.abs(Math.sin(time * 8.3) * Math.sin(time * 2.9 + 1))
        : 0;
      voice += (voiceTarget - voice) * Math.min(1, dt * 12);
      if (local >= hold + MORPH) {
        local -= hold + MORPH;
        beat = (beat + 1) % STAGES;
        hold = holdOf(beat);
        pick = -1;
      }
      if (pick < 0 && !listen.active && local >= hold - PICK && local < hold) {
        pick = 0;
        auto = true;
      }

      // Tell React only when what the panel says changes.
      const thinking = local >= hold;
      const speaking = !thinking && !listen.active;
      const folded = (beat === STAGES - 1 && thinking) || (beat === 0 && local < UNFOLD);
      const sayWords = SAY_WORDS[beat];
      const sayAt = beat === 0 ? local - WAKE : local; // the morning line waits for the panel to open
      const next: View = {
        item: speaking ? beat : (beat + 1) % STAGES,
        folded,
        thinking,
        line: thinking && local - hold > MORPH / 2 ? 1 : 0,
        listening: listen.active,
        words: listen.active ? Math.floor(listen.t / 0.36) + 1 : 0,
        said: speaking && sayAt > 0 ? Math.min(sayWords, Math.floor(sayAt / WORD) + 1) : 0,
        confirmed: speaking && sayAt > sayWords * WORD + 0.45,
        // The chosen reply stays while it thinks, like a sent message.
        picked: local >= hold - PICK ? pick : -1,
        auto: local >= hold - PICK && pick >= 0 && auto,
      };
      if ((Object.keys(next) as (keyof View)[]).some((key) => next[key] !== shown[key])) {
        shown = next;
        setView(next);
      }

      // It turns on its own, a little faster while the agent thinks, and
      // never follows the pointer.
      yaw += dt * (thinking ? 0.5 : 0.22);
      const pitch = Math.sin(time * 0.3) * 0.15;

      const stageA = beat;
      const stageB = (beat + 1) % STAGES;
      const chromeMix = morphAt(local, hold);

      // The agent: dots that split, circle and fuse with what it is doing.
      const talking = speaking && next.said > 0 && next.said < sayWords;
      const pose = agentPose(
        thinking ? "think" : listen.active ? "listen" : talking ? "talk" : next.confirmed ? "wait" : "rest",
        time,
        voice,
      );
      // A soft spring (damping about 0.8) so every change of state flows.
      const step = Math.min(dt, 1 / 30);
      for (let d = 0; d < 6; d++) {
        for (let k = 0; k < 3; k++) {
          dotVel[d][k] += ((pose[d][k] - dots[d][k]) * 120 - dotVel[d][k] * 18) * step;
          dots[d][k] += dotVel[d][k] * step;
        }
        dotData.set([dots[d][0], dots[d][1], dots[d][2], 0], d * 4);
      }
      seatVel += (((folded ? 0 : 1) - seat) * 24 - seatVel * 9.8) * step; // about 1.4 s, no bounce
      seat += seatVel * step;
      // Should anything ever go non-finite, start the springs over rather
      // than lose the agent for good.
      if (!Number.isFinite(seat) || !Number.isFinite(seatVel)) {
        seat = folded ? 0 : 1;
        seatVel = 0;
      }
      if (dots.some((d) => !d.every(Number.isFinite)) || dotVel.some((d) => !d.every(Number.isFinite))) {
        for (let d = 0; d < 6; d++) {
          dots[d] = [...pose[d]];
          dotVel[d] = [0, 0, 0];
        }
      }

      const card = measure(panel);
      const cardR = (40 / (panel.offsetWidth || 1)) * card.hw * 2; // the panel's 40pt radius, at its current scale
      // The disc travels between the pill's seat and the dial, growing as it
      // drops. The seat's height holds still while its width folds away.
      const dialAt = measure(dial);
      const seatAt = measure(seatEl);
      const seatX = seatAt.x - seatAt.hw + seatAt.hh;
      const disc = {
        x: seatX + (dialAt.x - seatX) * seat,
        y: seatAt.y + (dialAt.y - seatAt.y) * seat,
        hw: seatAt.hh + (dialAt.hw - seatAt.hh) * seat,
      };

      // Pass 1: chrome into the low-resolution texture.
      gl.bindFramebuffer(gl.FRAMEBUFFER, sharp.framebuffer);
      gl.viewport(0, 0, lowW, lowH);
      gl.useProgram(chrome);
      gl.uniform2f(uc.uRes, lowW, lowH);
      gl.uniform1f(uc.uTime, time);
      gl.uniform1i(uc.uStageA, stageA);
      gl.uniform1i(uc.uStageB, stageB);
      gl.uniform1f(uc.uMix, chromeMix);
      gl.uniform2f(uc.uRot, yaw, pitch);
      gl.uniform1f(uc.uFocal, CHROME_FOCAL);
      gl.uniform2f(uc.uOffset, 0, CHROME_OFFSET);
      gl.uniform1f(uc.uVoice, voice);
      if (time - bgReadAt > 0.25 || bgReadAt < 0) {
        readBackground();
        bgReadAt = time;
      }
      gl.uniform3f(uc.uBg, bg[0], bg[1], bg[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: lens blur, light over the page and heavy under the panel.
      gl.bindFramebuffer(gl.FRAMEBUFFER, soft.framebuffer);
      gl.useProgram(blurPass);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sharp.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(ub.uTex, 0);
      gl.uniform2f(ub.uRes, lowW, lowH);
      gl.uniform1f(ub.uUnit, unit * chromeRes);
      gl.uniform1f(ub.uBlur, blurRef.current * (0.9 + 0.1 * Math.sin(time * 0.7)) * chromeRes);
      gl.uniform4f(ub.uCard, card.x, card.y, card.hw, card.hh);
      gl.uniform1f(ub.uCardR, cardR);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 3: frosted panel and dial face, full resolution.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(composite);
      gl.bindTexture(gl.TEXTURE_2D, soft.texture);
      gl.uniform1i(up.uTex, 0);
      gl.uniform2f(up.uRes, canvas.width, canvas.height);
      gl.uniform1f(up.uUnit, unit * dpr);
      gl.uniform4f(up.uCard, card.x, card.y, card.hw, card.hh);
      gl.uniform1f(up.uCardR, cardR);
      gl.uniform3f(up.uDisc, disc.x, disc.y, disc.hw);
      // Folded the agent sits straight on the glass; its white face only
      // fills in as it drops into the dial.
      const face = Math.min(1, Math.max(0, (seat - 0.15) / 0.6));
      gl.uniform1f(up.uDiscAlpha, face * face * (3 - 2 * face));
      gl.uniform4fv(up["uDots[0]"], dotData);
      // The agent spans a little over half the dial.
      gl.uniform3f(up.uAgent, disc.x, disc.y, disc.hw * 0.5);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    resize();

    let raf = 0;
    let visible = true;
    let last = performance.now();
    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0 },
    );

    if (!reduceMotion) {
      visibilityObserver.observe(root);
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!visible || document.hidden) return;
        // A host scaled by a CSS transform resizes without telling the
        // ResizeObserver, so the on-screen size is checked every frame too.
        const rect = root.getBoundingClientRect();
        if (Math.abs(rect.width - rootRect.width) > 0.5 || Math.abs(rect.height - rootRect.height) > 0.5) {
          resize();
        }
        rootRect = rect;
        draw(dt);
      };
      raf = requestAnimationFrame(frame);
    }

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      skipRef.current = () => {};
      speakRef.current = () => {};
      gl.deleteProgram(chrome);
      gl.deleteProgram(blurPass);
      gl.deleteProgram(composite);
      gl.deleteBuffer(buffer);
      for (const target of [sharp, soft]) {
        gl.deleteTexture(target.texture);
        gl.deleteFramebuffer(target.framebuffer);
      }
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    };
  }, []);

  const decision = DECISIONS[view.item];
  // While it starts thinking the view has moved on to the next decision, but
  // the reply it chose still belongs to this one.
  const replyItem = view.thinking ? (view.item + STAGES - 1) % STAGES : view.item;
  const replies = DECISIONS[replyItem].replies;
  const skip = (i: number) => skipRef.current(i);
  const speak = () => speakRef.current();
  // The whole line is laid out from the start, so revealing a word never
  // reflows the ones before it.
  const lineWords = (view.listening ? decision.ask : decision.say).split(" ");
  const revealed = view.listening ? view.words : view.said;
  const lineKey = view.listening ? "heard" : `s${view.item}`;
  // The card is never empty: it switches to the next app the moment the
  // agent starts working in it, and until then keeps the last one.
  const working = view.thinking ? view.line === 1 : !view.listening;
  const cardItem = working ? view.item : (view.item + STAGES - 1) % STAGES;
  const Card = CARD[DECISIONS[cardItem].app];
  // Reveal what it says a line at a time: once the voice reaches a line's
  // first word, the whole line rises out of the blur together, with a small
  // left-to-right lag across its words. Lines come from the real wrap.
  React.useLayoutEffect(() => {
    const p = sayRef.current;
    if (!p) return;
    let top = -Infinity;
    let first = 0;
    p.querySelectorAll<HTMLSpanElement>(".lca-w").forEach((span, i) => {
      if (span.offsetTop > top + 2) {
        top = span.offsetTop;
        first = i;
      }
      span.style.transitionDelay = `${(i - first) * 30}ms`;
      span.classList.toggle("lca-w-on", first < revealed);
    });
  }, [lineKey, revealed]);

  // Soft white modules on the frosted panel, flat, no shadows.
  const tile = "bg-white/65 ring-1 ring-white/80";

  return (
    <div
      ref={rootRef}
      className="relative h-full w-full select-none overflow-hidden bg-white text-black"
      style={{ fontFamily: FONT_STACK }}
    >
      {/* Shown only where WebGL2 is missing: the opaque canvas covers it. */}
      <div
        aria-hidden
        className="absolute left-1/2 top-1/2 aspect-square h-[90%] -translate-x-1/2 -translate-y-1/2 rounded-full blur-md"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% 30%, #fff 0%, #9a9a9a 38%, #1a1a1a 62%, #d8d8d8 100%)",
        }}
      />
      <div ref={stageRef} className="absolute inset-0" onPointerDown={() => skip(0)} />

      {/* The panel. Its frosted glass and the dial are painted by the shader
          underneath, measured from these elements every frame. Folded it is
          a pill with only its top row; it opens on a spring. */}
      <div
        ref={panelRef}
        className="absolute left-1/2 top-1/2 flex flex-col gap-3 overflow-hidden rounded-[40px] p-[18px]"
        style={{
          width: view.folded ? FOLD_W : PANEL_W,
          height: view.folded ? FOLD_H : PANEL_H,
          transform: "translate(-50%, -50%)",
          transition: view.folded
            ? "width 560ms cubic-bezier(0.4, 0, 0.2, 1) 120ms, height 600ms cubic-bezier(0.4, 0, 0.2, 1)"
            : `width 1500ms ${SOFT}, height 1500ms ${SOFT}`,
        }}
      >
        <div className="flex h-[50px] shrink-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center">
            {/* The agent's seat while folded: the shader draws it here, then
                drops it into the dial as the panel opens. */}
            <span
              ref={seatRef}
              aria-hidden
              className="block h-[46px] shrink-0"
              style={{
                width: view.folded ? 46 : 0,
                marginRight: view.folded ? 12 : 4,
                transition: view.folded
                  ? `width 560ms ${SOFT}, margin-right 560ms ${SOFT}`
                  : `width 1100ms ${SOFT}, margin-right 1100ms ${SOFT}`,
              }}
            />
            {view.folded ? (
              <p
                key={`f${view.item}${view.line}`}
                className="lca-word lca-shimmer lca-tint truncate text-[15px] leading-[20px] tracking-[-0.01em]"
              >
                {view.thinking ? decision.thinking[view.line] : decision.thinking[1]}
              </p>
            ) : (
              <div key={`t${view.item}`} className="lca-fade min-w-0 pl-1 leading-tight">
                <div className="truncate text-[15px] font-medium tracking-[-0.01em]">Good morning, Alex</div>
              </div>
            )}
          </div>
          {/* Speak: no microphone, just the shape of one. While it listens
              the mic turns into a live level. */}
          <button
            type="button"
            aria-label={view.listening ? "Listening" : "Speak"}
            aria-pressed={view.listening}
            onClick={speak}
            disabled={view.thinking || view.folded}
            className={cn(
              "flex size-[46px] shrink-0 items-center justify-center rounded-full transition-colors duration-300",
              view.listening ? "bg-black text-white" : tile,
            )}
          >
            {view.listening ? (
              <span className="flex h-4 w-4 items-center justify-center gap-[2px]">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className="lca-level w-[2px] rounded-full bg-white"
                    style={{ animationDelay: `${i * -0.17}s` }}
                  />
                ))}
              </span>
            ) : (
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" />
              </svg>
            )}
          </button>
        </div>

        {/* Everything below the top row. It fades and settles in after the
            panel starts to open, and leaves first when it folds. */}
        <div
          className="flex shrink-0 flex-col gap-5"
          style={{
            width: PANEL_W - 36,
            opacity: view.folded ? 0 : 1,
            filter: view.folded ? "blur(12px)" : "blur(0px)",
            transform: view.folded ? "translateY(-10px) scale(0.98)" : "none",
            transformOrigin: "50% 0",
            // It waits for the panel to be mostly open, then settles in.
            transition: view.folded
              ? "opacity 240ms ease, filter 240ms ease, transform 300ms ease"
              : `opacity 760ms ease 560ms, filter 900ms ease 560ms, transform 1300ms ${SOFT} 480ms`,
          }}
        >
          {/* What it says, written out word by word: your question while it
              listens, what it is doing while it thinks, then its answer. */}
          {/* What it says and your replies to it, as one conversation block,
              straight on the glass with no tile. */}
          <div className="flex flex-col gap-2.5">
          <div className="h-[54px] px-2 pt-1">
            {/* Before its first word lands it is still working, so the tile
                keeps its last thought instead of going blank. */}
            {view.thinking || (!view.listening && view.said === 0) ? (
              <p
                key={`k${view.item}${view.thinking ? view.line : 1}`}
                className="lca-word lca-shimmer lca-tint text-[18px] leading-[25px] tracking-[-0.015em]"
              >
                {decision.thinking[view.thinking ? view.line : 1]}
              </p>
            ) : (
              <p
                key={lineKey}
                ref={sayRef}
                aria-live="polite"
                className={cn(
                  "line-clamp-2 text-[18px] leading-[25px] tracking-[-0.015em]",
                  view.listening ? "text-black/60" : "text-black",
                )}
              >
                {lineWords.map((word, i) => (
                  <React.Fragment key={i}>
                    <span className="lca-w">{word}</span>{" "}
                  </React.Fragment>
                ))}
              </p>
            )}
          </div>

          {/* Your replies, once it has spoken: three things you might say
              next, sitting right under its words like quick replies in a
              chat, the suggested one filled black. Tap one, or leave them
              and it picks the suggested one: the chosen reply presses in
              and turns black while the others stay in place, dimmed. All
              three hold while the agent starts thinking, then fade out
              together as the answer comes. */}
          <div className="flex h-[34px] items-center gap-1.5 px-1">
            {!view.listening &&
              (view.confirmed || view.picked >= 0) &&
              replies.map((reply, i) => {
                const chosen = view.picked === i;
                const dropped = view.picked >= 0 && !chosen;
                const leaving = view.thinking && view.line === 1;
                return (
                <button
                  key={`r${replyItem}${i}`}
                  type="button"
                  onClick={() => skip(i)}
                  aria-label={reply === THUMBS ? "Thumbs up" : undefined}
                  className={cn(
                    "relative flex h-[34px] shrink-0 items-center justify-center whitespace-nowrap rounded-full text-[12px] font-medium transition-[background-color,color,opacity,filter,transform] duration-[420ms] ease-[cubic-bezier(0.3,0,0.2,1)]",
                    view.picked < 0 ? "lca-rise active:scale-[0.96]" : chosen && !leaving && (view.auto ? "lca-tap lca-tap-late" : "lca-tap"),
                    reply === THUMBS ? "w-[34px] text-[15px]" : "px-3.5",
                    i === 0 || chosen ? "bg-black text-white" : "bg-white text-black",
                    view.picked < 0 && (i === 0 ? "hover:bg-black/80" : "hover:bg-white/70"),
                    dropped && "pointer-events-none opacity-40",
                    leaving && "!opacity-0 blur-[6px]",
                  )}
                  style={{
                    animationDelay: view.picked < 0 ? `${i * 70}ms` : undefined,
                    transitionDelay: leaving ? `${i * 60}ms` : undefined,
                  }}
                >
                  {reply}
                  {/* When it picks for you, a fingertip lands on the reply
                      just before it presses in, then lifts away. */}
                  {chosen && view.auto && !leaving && <span aria-hidden className="lca-touch" />}
                </button>
                );
              })}
          </div>
          </div>

          <div className="flex h-[144px] items-center gap-3">
            {/* The agent itself: one shape drawn by the shader that keeps
                melting into the next, fast while it thinks, livelier while it
                talks and listens, slow at rest. */}
            <div ref={dialRef} className="relative size-[144px] shrink-0 rounded-full">
              <svg
                aria-hidden
                viewBox="0 0 150 150"
                className={cn("absolute inset-0 size-full", (view.thinking || view.listening) && "lca-spin")}
              >
                {Array.from({ length: 24 }, (_, i) => {
                  const a = (i / 24) * Math.PI * 2;
                  return (
                    <circle
                      key={i}
                      cx={(75 + Math.cos(a) * 68).toFixed(2)}
                      cy={(75 + Math.sin(a) * 68).toFixed(2)}
                      r={i % 6 === 0 ? 1.8 : 1}
                      className={view.thinking && i % 6 === 0 ? "fill-black" : "fill-black/30"}
                    />
                  );
                })}
              </svg>
            </div>

            {/* What it did, in the app it did it in, once it has said it. */}
            <div className="relative h-full min-w-0 flex-1 rounded-[32px] bg-black p-3.5 text-white">
              <div key={`c${cardItem}`} className="lca-card h-full">
                <Card />
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes lca-fade { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
        @keyframes lca-spin { to { transform: rotate(360deg); } }
        @keyframes lca-pulse { 50% { opacity: 0.25; } }
        @keyframes lca-level { 0%, 100% { height: 4px; } 50% { height: 16px; } }
        @keyframes lca-pop { from { opacity: 0; transform: scale(0.3); } }
        @keyframes lca-grow { from { width: 0; } to { width: 64%; } }
        @keyframes lca-fill { from { transform: scaleX(0); } }
        @keyframes lca-route { from { stroke-dashoffset: 1; } }
        @keyframes lca-tap { 35% { transform: scale(0.9); } }
        @keyframes lca-rise { from { opacity: 0; filter: blur(6px); transform: translateY(8px); } }
        @keyframes lca-sweep { from { clip-path: inset(0 100% 0 0); } }
        @keyframes lca-card { from { opacity: 0; filter: blur(6px); transform: scale(0.97); } }
        .lca-card { animation: lca-card 600ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        @keyframes lca-word { from { opacity: 0; filter: blur(4px); transform: translateY(2px); } }
        @keyframes lca-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
        .lca-word { display: inline; animation: lca-word 480ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        /* Spoken lines rise out of a soft blur in place, one line at a time. */
        .lca-w {
          display: inline-block;
          opacity: 0;
          filter: blur(10px);
          transform: translateY(0.5em);
          transition: opacity 620ms cubic-bezier(0.2, 0.8, 0.2, 1), filter 760ms cubic-bezier(0.2, 0.8, 0.2, 1), transform 900ms ${SOFT};
        }
        .lca-w-on { opacity: 1; filter: blur(0); transform: none; }
        .lca-shimmer {
          color: transparent;
          background: linear-gradient(90deg, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0.58) 40%, rgba(0,0,0,0.95) 50%, rgba(0,0,0,0.58) 60%, rgba(0,0,0,0.58) 100%);
          background-size: 200% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          animation: lca-word 480ms cubic-bezier(0.22, 1, 0.36, 1) both, lca-shimmer 1.8s linear infinite;
        }
        /* While it wakes and works, its words drift from blue
           through warm gold to silver, each dark enough to read. */
        .lca-tint { background-image: linear-gradient(90deg, #3f62a6 0%, #8a6418 33%, #5f6773 66%, #3f62a6 100%); }
        .lca-fade { animation: lca-fade 420ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .lca-spin { animation: lca-spin 2.4s linear infinite; }
        .lca-pulse { animation: lca-pulse 1.6s ease-in-out infinite; }
        .lca-level { height: 4px; animation: lca-level 0.7s ease-in-out infinite; }
        .lca-pop { display: inline-flex; transform-origin: center; animation: lca-pop 520ms ${SPRING} both; }
        .lca-grow { animation: lca-grow 1.6s cubic-bezier(0.22, 1, 0.36, 1) 500ms both; }
        .lca-tap { animation: lca-tap 420ms cubic-bezier(0.3, 0, 0.2, 1); }
        .lca-tap-late { animation-delay: 140ms; }
        @keyframes lca-touch {
          0% { opacity: 0; transform: translate(-50%, -50%) scale(0.5); }
          22% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
          55% { opacity: 1; transform: translate(-50%, -50%) scale(0.86); }
          100% { opacity: 0; transform: translate(-50%, -50%) scale(1.35); }
        }
        .lca-touch {
          position: absolute;
          left: 58%;
          top: 56%;
          width: 36px;
          height: 36px;
          border-radius: 9999px;
          background: rgba(150, 150, 150, 0.62);
          box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.85), 0 2px 8px rgba(0, 0, 0, 0.12);
          pointer-events: none;
          opacity: 0;
          animation: lca-touch 760ms cubic-bezier(0.3, 0, 0.2, 1) both;
        }
        .lca-rise { animation: lca-rise 620ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
        .lca-sweep { animation: lca-sweep 1.4s cubic-bezier(0.22, 1, 0.36, 1) 250ms both; }
        .lca-route { stroke-dasharray: 1; animation: lca-route 1.4s cubic-bezier(0.22, 1, 0.36, 1) 400ms both; }
        .lca-fill { transform-origin: left; animation: lca-fill 520ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .lca-fill.lca-pulse { animation: lca-fill 520ms cubic-bezier(0.22, 1, 0.36, 1) both, lca-pulse 1.6s ease-in-out 1.4s infinite; }
        @media (prefers-reduced-motion: reduce) {
          .lca-fade, .lca-spin, .lca-pulse, .lca-level, .lca-pop, .lca-grow, .lca-fill, .lca-route, .lca-sweep, .lca-rise, .lca-tap, .lca-touch, .lca-card, .lca-word, .lca-shimmer { animation: none; }
          .lca-w { transition: none; }
        }
      `}</style>
    </div>
  );
}

export function LiquidChromeAgent({ className, blur = 12 }: LiquidChromeAgentProps) {
  return (
    <div className={cn("relative h-full min-h-[420px] w-full overflow-hidden", className)}>
      <ChromeScreen blur={blur} />
    </div>
  );
}
