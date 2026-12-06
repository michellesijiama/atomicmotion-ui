"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";

export type StitchAgentProps = {
  className?: string;
  /** Plays the demo loop until someone moves over it, taps or tabs in. */
  autoPlay?: boolean;
  /** Gallery card flag from the shared component map, accepted and ignored. */
  loop?: boolean;
};

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const FONT_UI = 'var(--font-poppins), Poppins, ui-sans-serif, system-ui, sans-serif';
const FONT_SCRIPT = "var(--font-caveat, Caveat), 'Kaiti SC', STKaiti, cursive";

const CANVAS_W = 400;
const CANVAS_H = 640;
const RIBBON_TOP = -1020; // 700 units above the canvas top edge
const PALE = "#D6D1CA";
const GREEN = "#7FA78A";
const NEAR_RADIUS = 50;
const MOTIF = 72; // drawn in a 60 unit box, shown a little larger
const STITCH_MS = 2500; // whole motif timeline: 2.0s of thread, then 0.5s label wipe
const STITCH_END = 0.8; // share of the timeline spent stitching, the rest wipes the label
const UNPICK_MS = 900;
const IDLE_MS = 10000;
const CARD_EASE = [0.22, 1, 0.36, 1] as const;
// Round caps swallow most of a gap, so the dash is shorter than the spec's 4.2 1.9
// to keep the stitches reading as separate stitches.
const BACKSTITCH = "3.3 3.1";
const HOLES = "0.1 3.4";

type Tone = "main" | "green" | "deep";

type Stroke =
  | { t: "stitch"; d: string; w: number; tone?: Tone; fine?: boolean; edge?: boolean }
  | { t: "satin"; d: string; axis: string; aw: number; angle: number; w: number; tone?: Tone }
  | { t: "knot"; x: number; y: number; r: number; w: number; tone?: Tone };

type Deed = {
  key: string;
  y: number;
  color: string;
  deep: string;
  label: string;
  time: string;
  title: string;
  detail: string;
  shift: number;
  strokes: Stroke[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;

// One rounded, slightly uneven petal growing from (cx, cy) at `deg`.
function petal(cx: number, cy: number, deg: number, L: number, hw: number) {
  const a = (deg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const P = (al: number, pe: number) =>
    `${r1(cx + al * ux - pe * uy)},${r1(cy + al * uy + pe * ux)}`;
  return {
    d: `M${P(0, 0)} C${P(L * 0.23, -hw * 1.25)} ${P(L * 0.96, -hw * 1.1)} ${P(L, 0)} C${P(L * 0.96, hw * 1.1)} ${P(L * 0.23, hw * 1.25)} ${P(0, 0)} Z`,
    axis: `M${P(-1, 0)} L${P(L + 1, 0)}`,
  };
}

const FLOWER_C = { x: 0, y: -8 };
const PETAL_DEG = [-90, -15, 56, 124, 200];
const PETAL_LEN = [13, 12.4, 13.4, 12.6, 13.1];
const PETAL_HW = [5.3, 5.1, 5.4, 5.2, 5];
const PETAL_SATIN = [12, 66, 124, 38, 96];
const flowerPetals: Stroke[] = PETAL_DEG.flatMap((deg, k) => {
  const p = petal(FLOWER_C.x, FLOWER_C.y, deg, PETAL_LEN[k], PETAL_HW[k]);
  return [
    { t: "satin", d: p.d, axis: p.axis, aw: 15, angle: PETAL_SATIN[k], w: 0.24 },
    { t: "stitch", d: p.d, w: 0.2 },
  ] as Stroke[];
});

const DEEDS: Deed[] = [
  {
    key: "sleep",
    y: -212,
    color: "#D9A441",
    deep: "#D9A441",
    label: "slept well",
    time: "6:40 am",
    title: "Let you sleep in",
    detail: "Moved your alarm to 7:30 after a late night",
    shift: 1.6,
    strokes: [
      {
        t: "satin",
        d: "M0,-17.4 L4.9,-6.4 L16.6,-5.2 L7.9,2.6 L10.4,14 L0.1,8.2 L-10.2,14.2 L-7.7,2.7 L-16.6,-5 L-4.8,-6.3 Z",
        axis: "M-20,-1.5 L20,-1.5",
        aw: 40,
        angle: 24,
        w: 1,
      },
      {
        t: "stitch",
        d: "M0,-17.4 L4.9,-6.4 L16.6,-5.2 L7.9,2.6 L10.4,14 L0.1,8.2 L-10.2,14.2 L-7.7,2.7 L-16.6,-5 L-4.8,-6.3 Z",
        w: 0.8,
        edge: true,
      },
      { t: "knot", x: -23.5, y: -14, r: 1.8, w: 0.12 },
      { t: "knot", x: 24, y: -8.5, r: 1.8, w: 0.12 },
      { t: "knot", x: -17.5, y: 19.5, r: 1.8, w: 0.12 },
    ],
  },
  {
    key: "latte",
    y: -98,
    color: "#A87451",
    deep: "#A87451",
    label: "your latte",
    time: "8:05 am",
    title: "Ordered your latte",
    detail: "Ready at the counter on Mission St",
    shift: 5,
    strokes: [
      { t: "stitch", d: "M-21,12.8 C-13,17.8 13,17.4 21,12.6", w: 0.5 },
      {
        t: "satin",
        d: "M-13,-6 L13,-6.2 C13,4 9.5,10.6 0.3,10.6 C-9.2,10.6 -13,4 -13,-6 Z",
        axis: "M0,-8 L0,12",
        aw: 34,
        angle: 52,
        w: 0.9,
      },
      { t: "stitch", d: "M-13,-6 L13,-6.2 C13,4 9.5,10.6 0.3,10.6 C-9.2,10.6 -13,4 -13,-6 Z", w: 0.7, edge: true },
      { t: "stitch", d: "M13,-3.4 C21,-4.4 23,4.2 11.8,6.6", w: 0.4 },
      { t: "stitch", d: "M-1,-10.5 C-6.5,-14.5 3.5,-17.5 -0.5,-21.5 C-3.5,-24.5 1.5,-26 0.5,-28.5", w: 0.6 },
    ],
  },
  {
    key: "flowers",
    y: 16,
    color: "#E28BA3",
    deep: "#CC6A88",
    label: "for mum",
    time: "2:15 pm",
    title: "Sent flowers to Mum",
    detail: "Peonies arrive Friday for her birthday",
    shift: -2.25,
    strokes: [
      { t: "stitch", d: "M0,-3 C2.5,5 -3.5,13 -1.5,26", w: 0.5, tone: "green" },
      {
        t: "satin",
        d: "M-1.5,15.5 C2,8.5 10,7.5 14.5,9.5 C14,16.5 6,20 -1.5,15.5 Z",
        axis: "M-1.5,15.5 L14.5,10",
        aw: 14,
        angle: 32,
        w: 0.4,
        tone: "green",
      },
      { t: "stitch", d: "M-1,15.5 L11,11", w: 0.25, tone: "green" },
      ...flowerPetals,
      {
        t: "satin",
        d: "M-4,-8 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 Z",
        axis: "M-5,-8 L5,-8",
        aw: 10,
        angle: 90,
        w: 0.3,
        tone: "deep",
      },
    ],
  },
  {
    key: "ride",
    y: 130,
    color: "#6C90C8",
    deep: "#6C90C8",
    label: "ride home",
    time: "6:10 pm",
    title: "Booked your ride home",
    detail: "Pickup at 6:10, home by 6:35",
    shift: 2,
    strokes: [
      { t: "stitch", d: "M-13,-2.4 L-13.2,17.6 L13,17.8 L13,-2.4", w: 0.7 },
      {
        t: "satin",
        d: "M-20.6,-2.6 L0.2,-19 L20.4,-2.4 Z",
        axis: "M-23,-10 L23,-10",
        aw: 22,
        angle: 14,
        w: 0.8,
      },
      { t: "stitch", d: "M-20.6,-2.6 L0.2,-19 L20.4,-2.4 Z", w: 0.6, edge: true },
      { t: "stitch", d: "M-4.2,17.6 L-4.2,9 C-4.2,4.6 4,4.6 4,9 L4,17.6", w: 0.5, fine: true },
      { t: "knot", x: 1.6, y: 12.6, r: 1.2, w: 0.1 },
    ],
  },
];

type Prepared = Stroke & { a: number; b: number };
const PREPARED: Prepared[][] = DEEDS.map((deed) => {
  const total = deed.strokes.reduce((sum, s) => sum + s.w, 0);
  let acc = 0;
  return deed.strokes.map((s) => {
    const a = acc / total;
    acc += s.w;
    return { ...s, a, b: acc / total };
  });
});

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/* -------------------------------------------------------------------------- */
/* Engine: state, tweens and the autoplay script live outside React            */
/* -------------------------------------------------------------------------- */

const ABORT = Symbol("abort");

class Task {
  dead = false;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private rejects = new Set<(e: unknown) => void>();

  sleep(ms: number) {
    return new Promise<void>((resolve, reject) => {
      if (this.dead) return reject(ABORT);
      const t = setTimeout(() => {
        this.timers.delete(t);
        this.rejects.delete(reject);
        resolve();
      }, ms);
      this.timers.add(t);
      this.rejects.add(reject);
    });
  }

  guard<T>(p: Promise<T>) {
    return new Promise<T>((resolve, reject) => {
      if (this.dead) return reject(ABORT);
      this.rejects.add(reject);
      p.then((v) => {
        this.rejects.delete(reject);
        if (this.dead) reject(ABORT);
        else resolve(v);
      });
    });
  }

  cancel() {
    this.dead = true;
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.rejects.forEach((r) => r(ABORT));
    this.rejects.clear();
  }
}

type TouchState = { x: number; y: number; vis: boolean; press: boolean; glide: number };

type AgentState = {
  mode: "demo" | "manual";
  prog: number[];
  dir: number[];
  punched: boolean[];
  hover: boolean[];
  demoNear: boolean[];
  focus: boolean[];
  undone: boolean[];
  open: number | null;
  openBy: "demo" | "user" | null;
  touch: TouchState;
};

const N = DEEDS.length;
const fill = <T,>(v: T) => Array.from({ length: N }, () => v);

function freshState(stitched: boolean, mode: "demo" | "manual"): AgentState {
  return {
    mode,
    prog: fill(stitched ? 1 : 0),
    dir: fill(0),
    punched: fill(false),
    hover: fill(false),
    demoNear: fill(false),
    focus: fill(false),
    undone: fill(false),
    open: null,
    openBy: null,
    touch: { x: 0, y: 0, vis: false, press: false, glide: 0 },
  };
}

type Tween = { from: number; to: number; start: number; dur: number; resolve: () => void };

class AgentEngine {
  s: AgentState = freshState(false, "demo");
  private inside = false;
  setInside(v: boolean) {
    this.inside = v;
  }
  private v = 0;
  private listeners = new Set<() => void>();
  private cfg = { autoPlay: true, reduced: false };
  private task: Task | null = null;
  private tweens = new Map<number, Tween>();
  private raf = 0;
  private idle: ReturnType<typeof setInterval> | null = null;
  private last = 0;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };
  getVersion = () => this.v;
  private bump() {
    this.v++;
    this.listeners.forEach((l) => l());
  }

  start(autoPlay: boolean, reduced: boolean) {
    this.stop();
    this.cfg = { autoPlay, reduced };
    this.last = performance.now();
    const demo = autoPlay && !reduced;
    this.s = freshState(!demo, demo ? "demo" : "manual");
    if (demo) {
      const task = new Task();
      this.task = task;
      void this.loop(task, true).catch(() => {});
    }
    this.idle = setInterval(() => this.idleCheck(), 500);
    this.bump();
  }

  stop() {
    this.task?.cancel();
    this.task = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.tweens.clear();
    if (this.idle) clearInterval(this.idle);
    this.idle = null;
  }

  note() {
    this.last = performance.now();
  }

  /* ---- tween engine ---- */

  private tween(i: number, to: number, ms: number) {
    return new Promise<void>((resolve) => {
      this.tweens.get(i)?.resolve();
      const s = this.s;
      if (this.cfg.reduced || ms <= 0 || s.prog[i] === to) {
        this.tweens.delete(i);
        s.prog[i] = to;
        s.dir[i] = 0;
        this.bump();
        resolve();
        return;
      }
      s.dir[i] = to > s.prog[i] ? 1 : -1;
      this.tweens.set(i, { from: s.prog[i], to, start: performance.now(), dur: ms, resolve });
      if (!this.raf) this.raf = requestAnimationFrame(this.tick);
    });
  }

  private tick = (now: number) => {
    this.raf = 0;
    const s = this.s;
    this.tweens.forEach((tw, i) => {
      const t = clamp01((now - tw.start) / tw.dur);
      s.prog[i] = tw.from + (tw.to - tw.from) * t;
      if (t >= 1) {
        s.prog[i] = tw.to;
        s.dir[i] = 0;
        this.tweens.delete(i);
        tw.resolve();
      }
    });
    this.bump();
    if (this.tweens.size) this.raf = requestAnimationFrame(this.tick);
  };

  /* ---- autoplay script ---- */

  private async loop(task: Task, first: boolean) {
    try {
      if (first) await task.sleep(500);
      for (;;) {
        const s = this.s;
        await this.stitch(task, 0);
        await task.sleep(800);
        await this.visit(task, 0);
        await this.stitch(task, 1);
        await task.sleep(600);
        await this.stitch(task, 2);
        await task.sleep(800);
        await this.visit(task, 2);
        await this.stitch(task, 3);
        await task.sleep(600);
        // The touch point glides down the whole ribbon, motifs keep their colour.
        this.setTouch({ x: 70, y: DEEDS[0].y - 90, vis: true, press: false, glide: 0 });
        await task.sleep(40);
        for (let i = 0; i < N; i++) {
          const ms = i === 0 ? 600 : 500;
          this.setTouch({ x: 0, y: DEEDS[i].y, glide: ms });
          await task.sleep(ms * 0.72);
          s.demoNear[i] = true;
          this.bump();
          await task.sleep(ms * 0.28);
        }
        this.setTouch({ vis: false });
        await task.sleep(1600);
        await this.endSequence(task);
      }
    } catch (e) {
      if (e !== ABORT) throw e;
    }
  }

  private stitch(task: Task, i: number) {
    return task.guard(this.tween(i, 1, STITCH_MS));
  }

  private async visit(task: Task, i: number) {
    const s = this.s;
    const y = DEEDS[i].y;
    this.setTouch({ x: 96, y: y + 56, vis: true, press: false, glide: 0 });
    await task.sleep(40);
    this.setTouch({ x: 0, y, glide: 700 });
    await task.sleep(560);
    s.demoNear[i] = true;
    this.bump();
    await task.sleep(240);
    this.setTouch({ press: true });
    await task.sleep(130);
    this.setTouch({ press: false });
    s.open = i;
    s.openBy = "demo";
    this.bump();
    await task.sleep(2200);
    s.open = null;
    s.openBy = null;
    s.demoNear[i] = false;
    this.setTouch({ vis: false });
    await task.sleep(350);
  }

  private async endSequence(task: Task) {
    const s = this.s;
    s.punched.fill(true);
    s.undone.fill(false);
    await task.guard(Promise.all(DEEDS.map((_, i) => this.tween(i, 0, UNPICK_MS))));
    s.punched.fill(false);
    s.demoNear.fill(false);
    this.bump();
    await task.sleep(800);
  }

  private setTouch(patch: Partial<TouchState>) {
    Object.assign(this.s.touch, patch);
    this.bump();
  }

  /* ---- hand-over and idle return ---- */

  takeOver() {
    const s = this.s;
    if (s.mode !== "demo") return;
    this.task?.cancel();
    this.task = null;
    s.mode = "manual";
    s.touch.vis = false;
    s.touch.press = false;
    s.demoNear.fill(false);
    if (s.openBy === "demo") {
      s.open = null;
      s.openBy = null;
    }
    s.punched.fill(false);
    for (let i = 0; i < N; i++) {
      if (s.prog[i] < 1 || s.dir[i] < 0) {
        void this.tween(i, 1, 250 + 650 * (1 - s.prog[i]));
      }
    }
    this.bump();
  }

  private idleCheck() {
    const s = this.s;
    if (s.mode !== "manual" || !this.cfg.autoPlay || this.cfg.reduced) return;
    if (s.open !== null || this.inside || s.focus.some(Boolean) || this.tweens.size) return;
    if (performance.now() - this.last < IDLE_MS) return;
    s.mode = "demo";
    s.hover.fill(false);
    const task = new Task();
    this.task = task;
    void (async () => {
      try {
        await this.endSequence(task);
        await this.loop(task, false);
      } catch (e) {
        if (e !== ABORT) throw e;
      }
    })();
    this.bump();
  }

  /* ---- manual interaction ---- */

  setHover(near: boolean[]) {
    const s = this.s;
    if (near.every((n, i) => n === s.hover[i])) return;
    s.hover = near;
    this.bump();
  }

  setFocus(i: number, on: boolean) {
    this.s.focus[i] = on;
    this.bump();
  }

  toggle(i: number) {
    const s = this.s;
    s.open = s.open === i ? null : i;
    s.openBy = s.open === null ? null : "user";
    this.bump();
  }

  close() {
    if (this.s.open === null) return;
    this.s.open = null;
    this.s.openBy = null;
    this.bump();
  }

  undo(i: number) {
    const s = this.s;
    s.undone[i] = true;
    s.punched[i] = true;
    void this.tween(i, 0, UNPICK_MS);
    this.bump();
  }

  redo(i: number) {
    const s = this.s;
    s.undone[i] = false;
    void this.tween(i, 1, Math.max(500, STITCH_MS * (1 - s.prog[i])));
    this.bump();
  }
}

/* -------------------------------------------------------------------------- */
/* Embroidered motif                                                          */
/* -------------------------------------------------------------------------- */

type MotifProps = {
  index: number;
  p: number;
  dir: number;
  colored: boolean;
  punched: boolean;
  uid: string;
  instant: boolean;
};

const Motif = React.memo(function Motif({ index, p, dir, colored, punched, uid, instant }: MotifProps) {
  const deed = DEEDS[index];
  const strokes = PREPARED[index];
  const needle = React.useRef<SVGGElement>(null);
  const meas = React.useRef<(SVGGeometryElement | null)[]>([]);
  const lens = React.useRef<number[]>([]);
  const q = clamp01(p / STITCH_END);
  const ms = instant ? 0 : colored ? 450 : 600;
  const trans = `stroke ${ms}ms ease, fill ${ms}ms ease`;

  const toneColor = (tone: Tone | undefined) => {
    if (!colored) return PALE;
    if (tone === "green") return GREEN;
    if (tone === "deep") return deed.deep;
    return deed.color;
  };

  // The needle rides the head of whichever stroke is being drawn right now.
  React.useLayoutEffect(() => {
    const g = needle.current;
    if (!g) return;
    let shown = false;
    if (dir > 0 && q > 0 && q < 1) {
      for (let k = 0; k < strokes.length; k++) {
        const st = strokes[k];
        const u = (q - st.a) / (st.b - st.a);
        if (u <= 0 || u >= 1) continue;
        let x: number;
        let y: number;
        if (st.t === "knot") {
          x = st.x;
          y = st.y;
        } else {
          const el = meas.current[k];
          if (!el) break;
          const len = (lens.current[k] ??= el.getTotalLength());
          const pt = el.getPointAtLength(u * len);
          x = pt.x;
          y = pt.y;
        }
        g.setAttribute("transform", `translate(${r1(x)} ${r1(y)})`);
        shown = true;
        break;
      }
    }
    g.setAttribute("opacity", shown ? "1" : "0");
  });

  const stitchStrokes = strokes.filter((s): s is Prepared & { t: "stitch" } => s.t === "stitch");
  const labelW = clamp01((p - STITCH_END) / (1 - STITCH_END));

  return (
    <>
      <svg
        aria-hidden
        width={MOTIF}
        height={MOTIF}
        viewBox="-30 -30 60 60"
        style={{
          position: "absolute",
          left: -MOTIF / 2,
          top: deed.y - MOTIF / 2,
          overflow: "visible",
          pointerEvents: "none",
        }}
      >
        <g transform={`translate(0 ${deed.shift})`}>
          <g
            fill="none"
            stroke="#000"
            strokeOpacity={0.16}
            strokeWidth={1.15}
            strokeLinecap="round"
            strokeDasharray={HOLES}
            style={{ opacity: punched && p < 0.999 ? 1 : 0, transition: `opacity ${instant ? 0 : 400}ms ease` }}
          >
            {stitchStrokes.map((s, k) => (
              <path key={k} d={s.d} />
            ))}
          </g>
          {strokes.map((st, k) => {
            const u = clamp01((q - st.a) / (st.b - st.a));
            if (u <= 0) {
              // Keep refs for measuring even while hidden.
              return null;
            }
            const col = toneColor(st.tone);
            const maskId = `${uid}-m${index}-${k}`;
            const masked = u < 1;
            if (st.t === "knot") {
              const pop = Math.min(1, u * 2.4);
              return (
                <circle
                  key={k}
                  cx={st.x}
                  cy={st.y}
                  r={st.r * (0.35 + 0.65 * pop)}
                  style={{ fill: col, transition: trans, opacity: pop }}
                />
              );
            }
            const revealPath = (
              <path
                ref={(el) => {
                  meas.current[k] = el;
                }}
                d={st.t === "satin" ? st.axis : st.d}
                pathLength={1}
                fill="none"
                stroke="#fff"
                strokeWidth={st.t === "satin" ? st.aw : 4}
                strokeLinecap={st.t === "satin" ? "butt" : "round"}
                strokeLinejoin="round"
                strokeDasharray="1 2"
                strokeDashoffset={1 - u}
              />
            );
            if (st.t === "satin") {
              const patId = `${uid}-p${index}-${k}`;
              return (
                <g key={k}>
                  <defs>
                    <pattern
                      id={patId}
                      width={1.7}
                      height={1.7}
                      patternUnits="userSpaceOnUse"
                      patternTransform={`rotate(${st.angle})`}
                    >
                      <rect width={1.1} height={1.7} style={{ fill: col, transition: trans }} />
                    </pattern>
                    <mask id={maskId} maskUnits="userSpaceOnUse" x={-40} y={-40} width={80} height={80}>
                      {revealPath}
                    </mask>
                  </defs>
                  <path d={st.d} fill={`url(#${patId})`} mask={masked ? `url(#${maskId})` : undefined} />
                </g>
              );
            }
            return (
              <g key={k}>
                <defs>
                  <mask id={maskId} maskUnits="userSpaceOnUse" x={-40} y={-40} width={80} height={80}>
                    {revealPath}
                  </mask>
                </defs>
                <path
                  d={st.d}
                  fill="none"
                  strokeWidth={st.edge ? 1.05 : 1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={st.edge ? undefined : st.fine ? "2 2.3" : BACKSTITCH}
                  mask={masked ? `url(#${maskId})` : undefined}
                  style={{ stroke: col, transition: trans }}
                />
              </g>
            );
          })}
          <g ref={needle} opacity={0}>
            <circle r={2.6} fill={deed.color} />
            <circle r={1} fill="#fff" />
          </g>
        </g>
      </svg>
      <div
        aria-hidden
        style={{
          position: "absolute",
          left: -100,
          width: 200,
          top: deed.y + 49 - 13,
          height: 26,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          pointerEvents: "none",
        }}
      >
        <span
          style={{
            fontFamily: FONT_SCRIPT,
            fontSize: 19,
            fontWeight: 500,
            lineHeight: "26px",
            whiteSpace: "nowrap",
            color: colored ? deed.color : PALE,
            transition: `color ${ms}ms ease`,
            clipPath: labelW >= 1 ? "inset(-8px -8px -8px -8px)" : `inset(-8px ${r1((1 - labelW) * 100)}% -8px -8px)`,
            opacity: labelW > 0 ? 1 : 0,
          }}
        >
          {deed.label}
        </span>
      </div>
    </>
  );
});

/* -------------------------------------------------------------------------- */
/* Ribbons                                                                    */
/* -------------------------------------------------------------------------- */

const FRONT_PATH = `M-75,${RIBBON_TOP} L75,${RIBBON_TOP} L75,270 L0,234 L-75,270 Z`;
const BACK_PATH = `M30,${RIBBON_TOP} L122,${RIBBON_TOP} L122,186 L30,156 Z`;
const SELVEDGE = "rgba(20,20,30,0.10)";

function Ribbon({ uid, kind }: { uid: string; kind: "front" | "back" }) {
  const front = kind === "front";
  const d = front ? FRONT_PATH : BACK_PATH;
  const clipId = `${uid}-clip-${kind}`;
  return (
    <svg
      aria-hidden
      width={1}
      height={1}
      style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={d} />
        </clipPath>
        <pattern id={`${uid}-weave`} width={1.8} height={1.8} patternUnits="userSpaceOnUse">
          <path d="M0 0.15H1.8M0.15 0V1.8" stroke="rgba(0,0,0,0.035)" strokeWidth={0.3} fill="none" />
        </pattern>
        <linearGradient id={`${uid}-fold-light`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.4" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${uid}-fold-dark`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#1e1e32" stopOpacity="0" />
          <stop offset="0.5" stopColor="#1e1e32" stopOpacity="0.05" />
          <stop offset="1" stopColor="#1e1e32" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d} fill={front ? "rgba(255,255,255,0.6)" : "rgba(243,190,204,0.38)"} />
      <g clipPath={`url(#${clipId})`}>
        {front ? (
          <>
            <rect className="sa-fold sa-fold-a" x={-66} y={RIBBON_TOP} width={44} height={1300} fill={`url(#${uid}-fold-light)`} />
            <rect className="sa-fold sa-fold-b" x={-14} y={RIBBON_TOP} width={58} height={1300} fill={`url(#${uid}-fold-dark)`} />
            <rect className="sa-fold sa-fold-c" x={28} y={RIBBON_TOP} width={40} height={1300} fill={`url(#${uid}-fold-light)`} />
          </>
        ) : (
          <rect className="sa-fold sa-fold-b" x={52} y={RIBBON_TOP} width={50} height={1300} fill={`url(#${uid}-fold-light)`} />
        )}
        <path d={d} fill={`url(#${uid}-weave)`} />
      </g>
      <path d={d} fill="none" stroke={SELVEDGE} strokeWidth={0.75} strokeLinejoin="round" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

// Reads the preference after hydration, so the server markup and the first client render agree.
function usePrefersReducedMotion() {
  return React.useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

export function StitchAgent({ className, autoPlay = true }: StitchAgentProps) {
  const reduced = usePrefersReducedMotion();
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const [engine] = React.useState(() => new AgentEngine());
  React.useSyncExternalStore(engine.subscribe, engine.getVersion, () => 0);
  const s = engine.s;

  const rootRef = React.useRef<HTMLDivElement>(null);
  const btnRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const undoRef = React.useRef<HTMLButtonElement>(null);
  const keyboardOpen = React.useRef(false);
  const [scale, setScale] = React.useState(1);
  const scaleRef = React.useRef(1);

  React.useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.min(1.3, Math.max(0.45, Math.min(el.clientWidth / CANVAS_W, el.clientHeight / CANVAS_H)));
      scaleRef.current = next;
      setScale(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  React.useLayoutEffect(() => {
    engine.start(autoPlay, reduced);
    return () => engine.stop();
  }, [engine, autoPlay, reduced]);

  const open = s.open;

  // Click outside and Escape close the card.
  React.useEffect(() => {
    if (open === null) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      const mine = t && rootRef.current?.contains(t) && t.closest("[data-sa-card],[data-sa-btn]");
      if (!mine) engine.close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const idx = open;
      const inCard = cardRef.current?.contains(document.activeElement);
      engine.close();
      if (inCard) btnRefs.current[idx]?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [engine, open]);

  // A card opened from the keyboard hands focus to its button.
  React.useEffect(() => {
    if (open === null || !keyboardOpen.current) return;
    keyboardOpen.current = false;
    const raf = requestAnimationFrame(() => undoRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const onPointerMove = (e: React.PointerEvent) => {
    engine.note();
    engine.takeOver();
    if (e.pointerType === "touch") return;
    const sc = scaleRef.current;
    engine.setHover(
      DEEDS.map((_, i) => {
        const b = btnRefs.current[i];
        if (!b) return false;
        const r = b.getBoundingClientRect();
        return Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) / sc <= NEAR_RADIUS;
      }),
    );
  };

  const cardIndex = open;
  const cardDeed = cardIndex === null ? null : DEEDS[cardIndex];
  const cardBelow = cardIndex !== null && cardIndex < N - 1;
  const t = s.touch;

  return (
    <div
      ref={rootRef}
      className={["relative size-full min-h-[420px] overflow-hidden", className].filter(Boolean).join(" ")}
      onPointerMove={onPointerMove}
      onPointerDown={() => {
        engine.note();
        engine.takeOver();
      }}
      onPointerEnter={() => {
        engine.setInside(true);
      }}
      onPointerLeave={() => {
        engine.setInside(false);
        engine.note();
        engine.setHover(DEEDS.map(() => false));
      }}
      onFocusCapture={() => {
        engine.note();
        engine.takeOver();
      }}
      onKeyDownCapture={() => engine.note()}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          // The ribbons hang from above the frame, so they fade in rather than start on a hard edge.
          maskImage: "linear-gradient(to bottom, transparent 0, #000 min(14%, 110px))",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0, #000 min(14%, 110px))",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: 0,
            height: 0,
            transform: `scale(${scale})`,
            transformOrigin: "0 0",
          }}
        >
          <div className="sa-sway sa-sway-back">
            <Ribbon uid={uid} kind="back" />
          </div>
          <div className="sa-sway sa-sway-front">
            <Ribbon uid={uid} kind="front" />
            {DEEDS.map((deed, i) => (
              <Motif
                key={deed.key}
                index={i}
                p={r1(s.prog[i] * 1000) / 1000}
                dir={s.dir[i]}
                colored={s.hover[i] || s.demoNear[i] || s.focus[i] || s.open === i}
                punched={s.punched[i]}
                uid={uid}
                instant={reduced}
              />
            ))}
            <div
              aria-hidden
              style={{
                position: "absolute",
                left: -14,
                top: -14,
                width: 28,
                height: 28,
                pointerEvents: "none",
                transform: `translate(${t.x}px, ${t.y}px)`,
                transition: t.glide ? `transform ${t.glide}ms cubic-bezier(0.4, 0, 0.2, 1)` : "none",
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: "50%",
                  background: "rgba(17,17,20,0.14)",
                  opacity: t.vis ? 1 : 0,
                  transform: `scale(${t.press ? 0.82 : 1})`,
                  transition: "opacity 300ms ease, transform 130ms ease",
                }}
              />
            </div>
            {DEEDS.map((deed, i) => (
              <button
                key={deed.key}
                ref={(el) => {
                  btnRefs.current[i] = el;
                }}
                type="button"
                data-sa-btn=""
                className="sa-btn"
                aria-label={`${deed.title}, ${deed.time}`}
                aria-expanded={s.open === i}
                style={{ top: deed.y - MOTIF / 2, ["--sa-ring" as string]: `${deed.color}66` }}
                onClick={(e) => {
                  engine.note();
                  keyboardOpen.current = e.detail === 0;
                  engine.toggle(i);
                }}
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible")) engine.setFocus(i, true);
                }}
                onBlur={() => engine.setFocus(i, false)}
              />
            ))}
          </div>

          <AnimatePresence>
            {cardDeed && cardIndex !== null && (
              <motion.div
                key={cardIndex}
                ref={cardRef}
                data-sa-card=""
                role="group"
                aria-label={cardDeed.title}
                initial={{ opacity: 0, scale: reduced ? 1 : 0.92, y: reduced ? 0 : 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: reduced ? 1 : 0.96, y: reduced ? 0 : 3, transition: { duration: reduced ? 0 : 0.18 } }}
                transition={{ duration: reduced ? 0 : 0.32, ease: CARD_EASE }}
                style={{
                  position: "absolute",
                  left: -118,
                  width: 236,
                  ...(cardBelow
                    ? { top: cardDeed.y + 70, transformOrigin: "50% 0%" }
                    : { bottom: -(cardDeed.y - 50), transformOrigin: "50% 100%" }),
                  boxSizing: "border-box",
                  padding: "16px 18px",
                  borderRadius: 26,
                  background: "#fff",
                  fontFamily: FONT_UI,
                  zIndex: 5,
                }}
              >
                <div style={{ fontSize: 11, lineHeight: 1.3, color: "#9A9AA2" }}>{cardDeed.time}</div>
                <div
                  style={{
                    marginTop: 3,
                    fontSize: 15,
                    fontWeight: 600,
                    lineHeight: 1.3,
                    color: s.undone[cardIndex] ? "#9A9AA2" : "#111114",
                    transition: "color 200ms ease",
                  }}
                >
                  {cardDeed.title}
                </div>
                <div style={{ marginTop: 4, fontSize: 12.5, lineHeight: 1.4, color: "#6C6C74" }}>{cardDeed.detail}</div>
                <button
                  ref={undoRef}
                  type="button"
                  className="sa-pill"
                  onClick={() => {
                    engine.note();
                    if (s.undone[cardIndex]) engine.redo(cardIndex);
                    else engine.undo(cardIndex);
                  }}
                >
                  {s.undone[cardIndex] ? "Redo" : "Undo"}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <style>{`
        .sa-sway {
          position: absolute;
          left: 0;
          top: 0;
          width: 0;
          height: 0;
          transform-origin: 0 ${RIBBON_TOP}px;
          will-change: transform;
        }
        .sa-sway-front { animation: sa-sway-front 5.5s ease-in-out infinite alternate; }
        .sa-sway-back { animation: sa-sway-back 7s ease-in-out -3.2s infinite alternate; }
        @keyframes sa-sway-front { from { transform: rotate(-0.6deg); } to { transform: rotate(0.6deg); } }
        @keyframes sa-sway-back { from { transform: rotate(-1deg); } to { transform: rotate(1deg); } }
        .sa-fold { animation: sa-fold 21s ease-in-out infinite alternate; }
        .sa-fold-b { animation-duration: 27s; animation-delay: -9s; }
        .sa-fold-c { animation-duration: 33s; animation-delay: -15s; }
        @keyframes sa-fold { from { transform: translateX(-9px); } to { transform: translateX(9px); } }
        .sa-btn {
          position: absolute;
          left: ${-MOTIF / 2}px;
          width: ${MOTIF}px;
          height: ${MOTIF}px;
          padding: 0;
          border: 0;
          border-radius: 50%;
          background: transparent;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
          outline: none;
        }
        .sa-btn:focus-visible { outline: 2px solid var(--sa-ring); outline-offset: 2px; }
        .sa-pill {
          display: inline-flex;
          align-items: center;
          height: 30px;
          margin-top: 12px;
          padding: 0 14px;
          border: 0;
          border-radius: 999px;
          background: #f2f2f4;
          color: #111114;
          font-family: ${FONT_UI};
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .sa-pill:focus-visible { outline: 2px solid rgba(17, 17, 20, 0.4); outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) {
          .sa-sway-front, .sa-sway-back, .sa-fold { animation: none; }
        }
      `}</style>
    </div>
  );
}
