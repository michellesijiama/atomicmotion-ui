"use client";

import * as React from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useSpring,
  useTransform,
  type AnimationPlaybackControls,
  type MotionValue,
} from "framer-motion";

export type AgentPalsProps = {
  className?: string;
  /** Plays a demo on its own: swipes to the bunny, taps it and runs through its forms. */
  loop?: boolean;
};

// Each pal has its own candy colour, a deep tone and a pale one, so the
// gradient across its body has some contrast. Every drop takes one
// colour of the family, so the little body reads as one moving gradient.
const PAINTS: Record<AgentPalId, string[]> = {
  bunny: ["#9CCBFF", "#FFFFFF", "#6FAEFF", "#E3F1FF"],
  cat: ["#FF7A3D", "#FFE0B8", "#F2551E", "#FFB36B"],
  bear: ["#C27A45", "#F7D9B5", "#9E5A2C", "#E5A774"],
  frog: ["#2FC47A", "#D2FFE0", "#13A35E", "#7FE6A0"],
  fish: ["#FF4FA3", "#FFD1E8", "#E0328A", "#FF9CCD"],
};

const PILL_WIDTH = 380;
const PILL_HEIGHT = 162;
// Once a pal is chosen the pill draws into a circle of this size.
const CIRCLE_SIZE = 220;
const CIRCLE = 80;
// How far one swipe moves the track, and where the neighbours sit.
const STEP = 100;
const SIDE_X = 96;
const FAR_X = 60;
// How much the chosen pal grows once the pill becomes a circle.
const GROW = 0.3;
const START = 0;

// The chosen pal shows its working forms in turn.
const STATES: PalState[] = ["listening", "thinking", "idea", "working"];
const STATE_MS = 4600;
const DOING: Record<PalState, string> = {
  idle: "",
  listening: " is listening",
  thinking: " is thinking",
  idea: " has an idea",
  working: " is working",
};

/** The settle after a swipe: quick off the finger, a long soft landing. */
const SNAP = {
  type: "tween",
  duration: 0.72,
  ease: [0.2, 0.7, 0.2, 1],
} as const;
const EASE = [0.22, 1, 0.36, 1] as const;
const SOFT = { type: "spring", stiffness: 200, damping: 30 } as const;

/** Signed distance from the middle in slots, wrapped so the ring never ends. */
const wrap = (d: number, n: number) => ((((d + n / 2) % n) + n) % n) - n / 2;
const indexAt = (track: number) =>
  ((Math.round(-track / STEP) % COUNT) + COUNT) % COUNT;

/** The cover-flow pose for a pal `d` slots from the middle (d may be fractional). */
function pose(d: number) {
  const a = Math.abs(d);
  const sign = Math.sign(d);
  const near = Math.min(a, 1);
  const far = Math.max(a - 1, 0);
  return {
    x: sign * (near * SIDE_X + far * FAR_X),
    scale: 1 - near * 0.2 - Math.min(far, 2) * 0.1,
    rotateY: -sign * (near * 50 + Math.min(far, 2) * 6),
    // The black pill shows through as a pal turns away, so fading is dimming.
    light:
      (1 - near * 0.4 - Math.min(far, 1) * 0.35) *
      (1 - Math.max(0, Math.min(1, (a - 1.9) / 0.4))),
    z: 100 - Math.round(a * 10),
  };
}

// Component

// A slim black pill with a ring of little liquid animals, turning like cover
// flow. Swipe, tap a neighbour or use the arrow keys to bring it to the middle. Tap the one in the middle or press Enter, and the pill draws into
// a circle while the pal breaks into drops that race round it like water
// loading, then pours back together and listens, thinks with its glasses on, has an
// idea and gets to work. Tap again or press Escape to choose another.
const CSS = `
.ap-root{width:100%;min-height:100%;padding:16px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;font-family:var(--font-geist-sans,Geist),ui-sans-serif,system-ui,sans-serif}
.ap-pill{position:relative;width:${PILL_WIDTH}px;height:${PILL_HEIGHT}px;display:flex;flex-direction:column;justify-content:center;flex:none;padding:12px 0;box-sizing:border-box;border-radius:999px;background:#000;overflow:hidden;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab;outline:none}
.ap-pill:active{cursor:grabbing}
.ap-pill[data-picked="true"]{cursor:pointer}
.ap-pill:focus-visible:not([data-pointer]){box-shadow:0 0 0 3px rgba(0,0,0,0.18)}
.ap-cap{flex:none;overflow:hidden;text-align:center;font-size:13px;line-height:18px;color:#C4C5CB;white-space:nowrap}
.ap-row{position:relative;flex:none;margin-top:2px;perspective:640px}
.ap-ring{position:absolute;left:50%;top:50%;width:${CIRCLE + 8}px;height:${CIRCLE + 8}px;margin:${-(CIRCLE + 8) / 2}px 0 0 ${-(CIRCLE + 8) / 2}px;overflow:visible;pointer-events:none;z-index:200}
.ap-slot{position:absolute;left:50%;top:50%;width:${CIRCLE}px;height:${CIRCLE}px;margin:${-CIRCLE / 2}px 0 0 ${-CIRCLE / 2}px;border-radius:50%;will-change:transform,opacity}
.ap-agent{position:absolute;left:-6%;top:-6%;width:112%;height:112%}
.ap-fill{position:absolute;inset:0}
.ap-name{position:relative;flex:none;height:20px;margin-top:2px}
.ap-name span{position:absolute;inset:0;text-align:center;font-size:14px;line-height:20px;color:#fff;letter-spacing:-0.01em;white-space:nowrap}
.ap-name em{font-style:normal;color:#8B8C92}
`;

type Press = {
  pointerId: number;
  x: number;
  from: number;
  slot: number | null;
  moved: boolean;
};

// The demo: drag most of a slot, let go so the ring snaps on, and pause.
const DEMO_DRAG = 0.45;
const DEMO_DRAG_MS = 420;
const DEMO_REST_MS = 1100;

export function AgentPals({ className, loop = false }: AgentPalsProps) {
  const reduced = usePrefersReducedMotion();
  const [picked, setPicked] = React.useState(false);
  const [phase, setPhase] = React.useState(0);
  // Choosing breaks the pal into a ring of drops first; it starts acting once it pours back together.
  // Counted per choice and tied to the pal chosen, so a pal that later turns
  // into the middle does not burst too.
  const [burst, setBurst] = React.useState({ n: 0, slot: -1 });
  const [ready, setReady] = React.useState(false);
  const pour = React.useRef(0);
  React.useEffect(() => () => window.clearTimeout(pour.current), []);
  const [zoom, setZoom] = React.useState(1);
  const root = React.useRef<HTMLDivElement>(null);
  const press = React.useRef<Press | null>(null);
  const run = React.useRef<AnimationPlaybackControls | null>(null);
  // A quick dip in the middle pal's size, so the demo's tap reads as a tap.
  const tap = useMotionValue(1);

  // The track: -index * STEP puts pal `index` in the middle. Unbounded, since the ring wraps.
  const track = useMotionValue(-START * STEP);
  // Whichever pal is nearest the middle, even mid-swipe, names the pill.
  const [index, setIndex] = React.useState(START);
  useMotionValueEvent(track, "change", (v) => {
    const near = indexAt(v);
    setIndex((s) => (s === near ? s : near));
  });

  // 0 while choosing, 1 once a pal is chosen.
  const focus = useSpring(0, SOFT);
  React.useEffect(() => {
    focus.set(picked ? 1 : 0);
  }, [focus, picked]);
  // The white ring marks the pal in the middle while choosing, and fades once one is chosen.
  const ringOpacity = useTransform(focus, [0, 1], [1, 0]);

  // The pill keeps its proportions and shrinks to fit narrow stages.
  React.useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setZoom(Math.min(1, Math.max(0, entry.contentRect.width / PILL_WIDTH)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  React.useEffect(() => () => run.current?.stop(), []);

  const settle = React.useCallback(
    (target: number) => {
      run.current?.stop();
      run.current = animate(track, target, reduced ? { duration: 0 } : SNAP);
    },
    [reduced, track],
  );
  /** Move `by` slots from wherever the track is now. */
  const step = React.useCallback(
    (by: number) => settle((Math.round(track.get() / STEP) - by) * STEP),
    [settle, track],
  );

  const choose = (on: boolean) => {
    window.clearTimeout(pour.current);
    if (on) {
      setPhase(0);
      settle(Math.round(track.get() / STEP) * STEP);
      if (reduced) setReady(true);
      else {
        setReady(false);
        setBurst((b) => ({ n: b.n + 1, slot: indexAt(track.get()) }));
        pour.current = window.setTimeout(() => setReady(true), BURST * 1000);
      }
    }
    setPicked(on);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0 || press.current) return;
    // Keep focus on the pill so the keys work after a click, and mark it so
    // the focus ring only shows once the keyboard is used.
    e.preventDefault();
    e.currentTarget.dataset.pointer = "";
    e.currentTarget.focus({ preventScroll: true });
    run.current?.stop();
    const slot = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]");
    press.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      from: track.get(),
      slot: slot ? Number(slot.dataset.slot) : null,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    // Pointer moves arrive in screen pixels, and the pill may be zoomed.
    const dx = (e.clientX - p.x) / zoom;
    if (Math.abs(dx) > 4) p.moved = true;
    if (p.moved && !picked) track.set(p.from + dx);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    press.current = null;
    if (!p.moved) {
      // Only a tap on a pal does anything: the one in the middle is chosen,
      // a neighbour turns the ring to it, and once chosen a tap on the pal
      // goes back to choosing. A tap on the empty pill just settles the ring.
      if (p.slot === null) {
        if (!picked) settle(Math.round(track.get() / STEP) * STEP);
        return;
      }
      if (picked) choose(false);
      else {
        const d = Math.round(wrap(p.slot + track.get() / STEP, COUNT));
        if (d === 0) choose(true);
        else step(d);
      }
      return;
    }
    // One pal per swipe: past a third of a slot, or a real flick, turns the
    // ring; anything less settles back to where it started.
    if (picked) return;
    const from = Math.round(p.from / STEP) * STEP;
    const travel = track.get() - from;
    const speed = track.getVelocity();
    const flick = Math.abs(speed) > 320 ? Math.sign(speed) : 0;
    const dir = Math.abs(travel) > STEP / 3 ? Math.sign(travel) : flick;
    settle(from + dir * STEP);
  };

  const cancelPress = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    press.current = null;
    if (!picked) settle(Math.round(p.from / STEP) * STEP);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    delete e.currentTarget.dataset.pointer;
    if (e.key === "Enter" || e.key === " ") choose(!picked);
    else if (e.key === "Escape" && picked) choose(false);
    else if (picked) return;
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else return;
    e.preventDefault();
  };

  // Once chosen, the pal moves through its forms in turn.
  React.useEffect(() => {
    if (reduced || !picked || !ready) return;
    const id = window.setInterval(() => setPhase((s) => s + 1), STATE_MS);
    return () => window.clearInterval(id);
  }, [picked, ready, reduced]);
  const doing: PalState =
    picked && ready ? STATES[phase % STATES.length] : "idle";

  // The gallery demo swipes over to the bunny, taps it and lets it run
  // through its forms, then turns the rest of the ring back to the start.
  const demoDrag = React.useEffectEvent((by: number) => {
    run.current?.stop();
    const from = Math.round(track.get() / STEP) * STEP;
    run.current = animate(track, from - by * STEP * DEMO_DRAG, {
      duration: DEMO_DRAG_MS / 1000,
      ease: [0.45, 0, 0.55, 1],
    });
  });
  const demoRelease = React.useEffectEvent((by: number) =>
    settle((Math.round(track.get() / STEP + by * DEMO_DRAG) - by) * STEP),
  );
  const demoTap = React.useEffectEvent(() => {
    animate(tap, [1, 0.9, 1], { duration: 0.32, ease: EASE });
  });
  const demoChoose = React.useEffectEvent((on: boolean) => choose(on));
  React.useEffect(() => {
    if (!loop || reduced) return;
    let alive = true;
    const timers = new Set<number>();
    const wait = (ms: number) =>
      new Promise<void>((done) => {
        const id = window.setTimeout(() => {
          timers.delete(id);
          done();
        }, ms);
        timers.add(id);
      });
    const swipe = async (by: number) => {
      demoDrag(by);
      await wait(DEMO_DRAG_MS);
      if (alive) demoRelease(by);
      await wait(DEMO_REST_MS);
    };
    const bunny = AGENT_PALS.findIndex((p) => p.id === "bunny");
    (async () => {
      await wait(1200);
      while (alive) {
        for (let k = 0; k < bunny - START; k++) await swipe(1);
        demoTap();
        await wait(160);
        demoChoose(true);
        await wait(BURST * 1000 + STATES.length * STATE_MS + 300);
        demoChoose(false);
        await wait(1500);
        for (let k = bunny; k < COUNT; k++) await swipe(1);
        await wait(600);
      }
    })();
    return () => {
      alive = false;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [loop, reduced]);

  const pal = AGENT_PALS[index];
  const spring = reduced ? { duration: 0 } : SOFT;

  return (
    <div
      ref={root}
      className={["ap-root", className].filter(Boolean).join(" ")}
    >
      <style>{CSS}</style>
      <motion.div
        className="ap-pill"
        style={{ zoom }}
        initial={false}
        animate={{
          width: picked ? CIRCLE_SIZE : PILL_WIDTH,
          height: picked ? CIRCLE_SIZE : PILL_HEIGHT,
        }}
        transition={spring}
        data-picked={picked}
        role="group"
        aria-roledescription="agent picker"
        aria-label={
          picked
            ? `${pal.label}${DOING[doing]}. Press Escape to choose another agent`
            : `Choose your agent, ${pal.label} of ${COUNT}. Swipe or use the arrow keys to see the others, then press Enter`
        }
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancelPress}
        onLostPointerCapture={cancelPress}
        onKeyDown={onKeyDown}
        onBlur={(e) => delete e.currentTarget.dataset.pointer}
      >
        <motion.div
          className="ap-cap"
          aria-hidden
          initial={false}
          animate={{ height: picked ? 0 : 18, opacity: picked ? 0 : 1 }}
          transition={spring}
        >
          Choose your agent
        </motion.div>
        <motion.div
          className="ap-row"
          aria-hidden
          initial={false}
          animate={{ height: picked ? CIRCLE * (1 + GROW) + 20 : CIRCLE + 16 }}
          transition={spring}
        >
          {AGENT_PALS.map((p, i) => (
            <Slot
              key={p.id}
              i={i}
              id={p.id}
              track={track}
              focus={focus}
              tap={tap}
              chosen={i === index}
              state={i === index ? doing : "idle"}
              burst={i === burst.slot ? burst.n : 0}
            />
          ))}
          <motion.svg
            className="ap-ring"
            viewBox="0 0 100 100"
            style={{ opacity: ringOpacity }}
          >
            <circle
              cx="50"
              cy="50"
              r="49"
              fill="none"
              stroke="#fff"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </motion.svg>
        </motion.div>
        <div className="ap-name" aria-live="polite">
          <AnimatePresence initial={false}>
            {/* The name steps aside while the pal is scattered into drops. */}
            {!(picked && !ready) && (
              <motion.span
                key={pal.id + doing}
                initial={{ opacity: 0, filter: "blur(4px)" }}
                animate={{ opacity: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(4px)" }}
                transition={{ duration: reduced ? 0 : 0.45, ease: EASE }}
              >
                {pal.label}
                <em>{DOING[doing]}</em>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

type SlotProps = {
  i: number;
  id: AgentPalId;
  track: MotionValue<number>;
  focus: MotionValue<number>;
  tap: MotionValue<number>;
  chosen: boolean;
  state: PalState;
  burst: number;
};

// One pal on the ring. Every property follows the track continuously, so
// mid-swipe looks right. Once a pal is chosen the others fade away and the
// chosen one grows.
function Slot({ i, id, track, focus, tap, chosen, state, burst }: SlotProps) {
  const d = useTransform(track, (v) => wrap(i + v / STEP, COUNT));
  const x = useTransform(d, (v) => pose(v).x);
  const rotateY = useTransform(d, (v) => pose(v).rotateY);
  const zIndex = useTransform(d, (v) => pose(v).z);
  // 1 for the pal in the middle, 0 for the rest, as a value the transforms can read.
  const mine = useMotionValue(chosen ? 1 : 0);
  React.useEffect(() => {
    mine.set(chosen ? 1 : 0);
  }, [chosen, mine]);
  const scale = useTransform(
    [d, focus, mine, tap],
    ([v, f, m, t]: number[]) =>
      pose(v).scale * (m ? (1 + GROW * f) * t : 1 - 0.3 * f),
  );
  const opacity = useTransform(
    [d, focus, mine],
    ([v, f, m]: number[]) => pose(v).light * (m ? 1 : 1 - f),
  );
  return (
    <motion.div
      className="ap-slot"
      data-slot={i}
      style={{ x, scale, rotateY, zIndex, opacity }}
    >
      <div className="ap-agent">
        <LiquidAgent
          mood={id}
          paints={PAINTS[id]}
          sizes={[0.95, 1.05]}
          focus={1.1}
          state={state}
          burst={burst}
          className="ap-fill"
        />
      </div>
    </motion.div>
  );
}

// Reduced motion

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

// Pals

type AgentPalId = "bunny" | "cat" | "bear" | "frog" | "fish";

// Each agent is nine liquid drops that melt together into the silhouette of a
// small animal. The animals barely move: they breathe slowly, and now and then
// an ear twitches, an eye blinks or a tail swishes.

const N = 9;
// Drops in the liquid arm a pal reaches out with while it works or fiddles with its glasses.
const ARM = 5;
// Everything a pal acts out runs at this share of real time, so it reads calm and clear.
const TEMPO = 0.62;
// x, y in -1..1 (y down), scale, blur from 0 (sharp) to 1 (soft), and
// stretch: above 1 the drop pulls out sideways, below 1 it pulls out upright.
type Pose = [number, number, number, number, number?];

const hash = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

// A short bump that fires once every cycle of `speed`, for twitches and blinks.
const now = (t: number, speed: number, sharp = 10, phase = 0) =>
  Math.pow(Math.max(0, Math.sin(t * speed + phase)), sharp);
const breath = (t: number) => 1 + 0.025 * Math.sin(t * 1.4);

// The same place for all nine drops, so a new agent can start as one dot.
const SQUARE = (): Pose => [0, 0, 1, 0];

// A head made of five drops: a big middle, two cheeks and two below.
const head = (i: number, t: number, wide = 1, y = 0): Pose => {
  const HEAD: [number, number, number][] = [
    [0, 0.12, 1.32],
    [-0.3 * wide, 0.16, 1.06],
    [0.3 * wide, 0.16, 1.06],
    [-0.15 * wide, 0.4, 0.96],
    [0.15 * wide, 0.4, 0.96],
  ];
  const [x, hy, s] = HEAD[i];
  return [x, hy + y, s * breath(t), 0, i === 0 ? wide : 1];
};

// Where a pal's two little eyes sit: each one follows a drop, offset from its
// centre in the same units as the drops, with a size relative to the default.
type Eyes = [drop: number, dx: number, dy: number, size: number][];

const MOODS: {
  id: AgentPalId;
  label: string;
  eyes: Eyes;
  at: (i: number, t: number) => Pose;
}[] = [
  {
    // A chubby marshmallow bunny: a big round head with two short round ears,
    // sitting on a small round body with two little feet.
    id: "bunny",
    label: "Bunny",
    eyes: [
      [2, -0.15, 0, 1],
      [2, 0.15, 0, 1],
    ],
    at: (i, t) => {
      const puff = breath(t);
      if (i < 2) {
        const side = i % 2 ? 1 : -1;
        const twitch = side > 0 ? 0.05 * now(t, 0.7, 12) : 0;
        return [side * (0.22 + twitch), -0.53 - twitch, 0.76, 0, 0.74];
      }
      const BODY: [number, number, number, number][] = [
        [0, -0.1, 1.55, 1.05],
        [-0.22, -0.04, 1.1, 1],
        [0.22, -0.04, 1.1, 1],
        [0, 0.36, 1.15, 1.2],
        [0, 0.46, 1, 1],
        [-0.22, 0.58, 0.62, 1.1],
        [0.22, 0.58, 0.62, 1.1],
      ];
      const [x, y, sc, w] = BODY[i - 2];
      return [x, y, i < 7 ? sc * puff : sc, 0, w];
    },
  },
  {
    // A round fluffy kitty with little pointed ears and a ball of a tail.
    id: "cat",
    label: "Kitty",
    eyes: [
      [3, -0.13, -0.02, 0.8],
      [3, 0.13, -0.02, 0.8],
    ],
    at: (i, t) => {
      // A fluffy pear of a kitty: a small head that widens into a big round
      // bottom, two little pointed ears, and a round tail ball at its side
      // that bobs slowly.
      const bob = 0.03 * Math.sin(t * 1.4);
      const flick = 0.04 * now(t, 0.6, 12);
      const CAT: [number, number, number, number][] = [
        [0, 0.32, 1.52, 1.02],
        [-0.3, 0.3, 0.98, 1],
        [0.3, 0.3, 0.98, 1],
        [0, -0.12, 1.08, 1.02],
        [0, 0.06, 1.24, 1],
        [-0.24 - flick, -0.5 - flick, 0.52, 0.6],
        [0.24, -0.5, 0.52, 0.6],
        [0.72, 0.46 + bob, 0.82, 1],
        [0, -0.22, 0.9, 1.15],
      ];
      const [x, y, sc, w] = CAT[i];
      return [x, y, i < 5 ? sc * breath(t) : sc, 0, w];
    },
  },
  {
    // Two round ears on a round head, and they wiggle a little now and then.
    id: "bear",
    label: "Bear",
    eyes: [
      [4, -0.16, -0.02, 1],
      [4, 0.16, -0.02, 1],
    ],
    at: (i, t) => {
      if (i >= 4) return head(i - 4, t, 1.05);
      const side = i % 2 ? 1 : -1;
      const wiggle = 0.03 * now(t, 0.55, 8, side > 0 ? 0.4 : 0);
      return i < 2
        ? [side * (0.46 + wiggle), -0.44 - wiggle, 0.66, 0]
        : [side * 0.38, -0.34, 0.66, 0];
    },
  },
  {
    // A wide frog face with two big eyes on top that blink together.
    id: "frog",
    label: "Frog",
    eyes: [
      [0, 0, 0.02, 1.1],
      [1, 0, 0.02, 1.1],
    ],
    at: (i, t) => {
      const side = i % 2 ? 1 : -1;
      const blink = now(t, 0.5, 30);
      // Two big round eyes that sit right on top of a wide, flat face.
      if (i < 2)
        return [side * 0.4, -0.3 + 0.05 * blink, 0.8, 0, 1 + 0.9 * blink];
      if (i < 4) return [side * 0.36, -0.14, 0.7, 0];
      const FACE: [number, number, number, number][] = [
        [0, 0.16, 1.4, 1.6],
        [-0.42, 0.18, 0.95, 1],
        [0.42, 0.18, 0.95, 1],
        [-0.2, 0.32, 0.9, 1.3],
        [0.2, 0.32, 0.9, 1.3],
      ];
      const [x, y, sc, w] = FACE[i - 4];
      return [x, y, sc * breath(t), 0, w];
    },
  },
  {
    // A round fish facing left that bobs gently and swishes its tail.
    id: "fish",
    label: "Fish",
    eyes: [[2, -0.06, -0.05, 1]],
    at: (i, t) => {
      const bob = 0.03 * Math.sin(t * 1.1);
      const swish = 0.06 * Math.sin(t * 2.2);
      const FISH: [number, number, number, number][] = [
        [-0.08, 0, 1.25, 1.35],
        [0.14, 0, 1.08, 1.2],
        [-0.32, 0.02, 0.96, 1],
        [-0.44, 0.02, 0.66, 1],
        [0.02, -0.28, 0.5, 1.3],
        [0.02, 0.24, 0.52, 1.2],
        [0.4, 0, 0.6, 1],
        [0.5, -0.17, 0.56, 1],
        [0.5, 0.17, 0.56, 1],
      ];
      const [x, y, s, w] = FISH[i];
      const tail = i >= 6 ? swish * (i === 6 ? 0.5 : 1) : 0;
      return [x, y + bob + tail, i < 3 ? s * breath(t) : s, 0, w];
    },
  },
];

// How long a new agent holds as one drop before flowing into its shape, in seconds.
const GATHER = 0.6;

const ORDER: AgentPalId[] = ["cat", "frog", "bunny", "bear", "fish"];
const AGENT_PALS: { id: AgentPalId; label: string }[] = ORDER.map((id) => {
  const { label } = MOODS.find((m) => m.id === id)!;
  return { id, label };
});

const COUNT = AGENT_PALS.length;

const moodIndex = (id: AgentPalId) =>
  Math.max(
    0,
    MOODS.findIndex((m) => m.id === id),
  );

// Drop motion

// The motion of the nine drops on its own, so any renderer (DOM, canvas or a
// shader) can draw them. Each drop eases toward its pose in the current mood
// at its own speed and curves on the way, with a little wander of its own.
// On every new mood the drops first gather back into the square.
// Every pal acts out what it is doing as an agent with its own body, the way
// a little cartoon character would, instead of turning into an icon.
// Listening: one ear flops to the side while the other perks up, and its head
// tilts as if tuning in. Thinking: it rocks slowly side to side with its
// ears swinging a beat behind. An idea: it squashes down,
// hops up with its ears flying, and a drop pops out above its head. Working:
// it wiggles busily while its ears bob up and down in turn.
type PalState = "idle" | "listening" | "thinking" | "idea" | "working";

// Every pal stands on the same spot, so leaning and squashing pivot around it.
const FLOOR = 0.58;
// Ears and other parts above the head, which flop, droop and bob on their own.
const isTop = (p: Pose) => p[1] < -0.2;
// The drop each pal lends out to pop above its head when it has an idea.
const POP = 8;

const turn = (p: Pose, px: number, py: number, angle: number): Pose => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p[0] - px;
  const dy = p[1] - py;
  return [px + dx * c - dy * s, py + dx * s + dy * c, p[2], p[3], p[4]];
};
const lean = (p: Pose, angle: number) => turn(p, 0, FLOOR, angle);
const squash = (p: Pose, sy: number, lift = 0): Pose => [
  p[0] / Math.sqrt(sy),
  FLOOR + (p[1] - FLOOR) * sy - lift,
  p[2],
  p[3],
  p[4],
];
// Turns an ear around the point where it meets the head.
const earTurn = (p: Pose, angle: number) =>
  turn(p, Math.sign(p[0]) * 0.2, -0.24, angle);

const ACTS: Record<
  Exclude<PalState, "idle">,
  (p: Pose, i: number, t: number) => Pose
> = {
  listening: (p, _i, t) => {
    const word = Math.abs(Math.sin(t * 4.2) * Math.sin(t * 1.6 + 0.6));
    let q: Pose = [p[0], p[1], p[2] * (1 + 0.04 * word), p[3], p[4]];
    if (isTop(p)) {
      if (p[0] < 0) q = earTurn(q, -0.6 - 0.08 * Math.sin(t * 1.2));
      else q[1] -= 0.04 + 0.04 * word;
    }
    return lean(q, 0.1 + 0.02 * Math.sin(t * 0.9));
  },
  thinking: (p, _i, t) => {
    // It rocks slowly from side to side, mulling it over, and its ears swing
    // a beat behind, dipping a little at the middle of each sway.
    const sway = Math.sin(t * 1.7);
    const lag = Math.sin(t * 1.7 - 0.9);
    let q: Pose = isTop(p) ? earTurn(p, 0.32 * lag) : p;
    q = squash(q, 1 - 0.03 * (1 - Math.abs(sway)));
    return lean(q, 0.13 * sway);
  },
  idea: (p, i, t) => {
    const up = Math.pow(Math.max(0, Math.sin(t * 3.4)), 2);
    const down = Math.pow(Math.max(0, -Math.sin(t * 3.4)), 4);
    if (i === POP) return [0, -0.98 - 0.04 * up, 0.25 + 0.35 * up, 0];
    const q = squash(p, 1 + 0.2 * up - 0.16 * down, 0.18 * up);
    if (isTop(p)) q[1] -= 0.08 * up;
    return q;
  },
  working: (p, _i, t) => {
    // Busy at its little job: a steady bob, with its ears bouncing in turn.
    const bob = Math.sin(t * 5);
    const q = squash(p, 1 - 0.03 * (0.5 + 0.5 * bob));
    if (isTop(p)) q[1] += 0.03 * Math.sin(t * 5 + (p[0] < 0 ? 0 : Math.PI));
    return q;
  },
};

/** How long a pal spends as a ring of water drops when it is chosen, in seconds. */
const BURST = 2.5;
// How far out the drops circle, in drop units, and how far below the pal the
// middle of its round window sits.
const ORBIT_R = 1.72;
const ORBIT_Y = 0.2;

// When a pal is chosen it breaks into its drops, which spread out and chase
// each other round the inside of the window like water loading, the head
// drop biggest and the tail trailing smaller, then spiral back into the
// middle and pour back into the animal.
const orbit = (i: number, tau: number): Pose => {
  const out = smooth(0, 0.45, tau);
  const home = smooth(1.85, 2.45, tau);
  const r = ORBIT_R * out * (1 - home);
  const angle = -Math.PI / 2 + 4.4 * tau - i * 0.27 * out;
  const s = (0.95 - i * 0.05) * (1 - 0.3 * home);
  return [
    r * Math.cos(angle),
    ORBIT_Y * out * (1 - home) + r * Math.sin(angle),
    s,
    0,
    1,
  ];
};

function createDrops(mood: AgentPalId, wander = 0.018) {
  let burstAt = -Infinity;
  let current = moodIndex(mood);
  let changedAt = -Infinity;
  let state: PalState = "idle";
  let stateAt = -Infinity;
  const pose = Array.from({ length: N }, (_, i) => MOODS[current].at(i, 0));
  const speed = Array.from({ length: N }, (_, i) => 1.3 + 1.4 * hash(i + 31));
  const curve = Array.from({ length: N }, (_, i) => (hash(i + 53) - 0.5) * 1.1);
  const phase = Array.from({ length: N }, (_, i) => hash(i + 97) * Math.PI * 2);
  const out: Pose[] = pose.map((p) => [...p] as Pose);

  return {
    /** Switch mood at time `t` (seconds, same clock as `step`). */
    setMood(id: AgentPalId, t: number) {
      const next = moodIndex(id);
      if (next === current) return;
      current = next;
      changedAt = t;
    },
    /** Switch between the animal shape and one of its agent forms at time `t`. */
    setState(next: PalState, t: number) {
      if (next === state) return;
      state = next;
      stateAt = t;
    },
    /** Break into a ring of drops at time `t`, then pour back into shape. */
    burst(t: number) {
      burstAt = t;
    },
    /** How far into its ring of drops the pal is at time `t`, from 0 to 1. */
    scattered(t: number) {
      const tau = t - burstAt;
      if (tau < 0 || tau > BURST + 0.6) return 0;
      return (
        smooth(0, 0.25, tau) * (1 - smooth(BURST - 0.05, BURST + 0.6, tau))
      );
    },
    /** Advance to time `t`. A negative `dt` jumps straight to the pose, for still frames. */
    step(t: number, dt: number): Pose[] {
      const gathering = dt >= 0 && t - changedAt < GATHER;
      const bursting = dt >= 0 && t - burstAt < BURST;
      const shape = MOODS[current].at;
      const at = bursting
        ? (i: number) => orbit(i, t - burstAt)
        : gathering
          ? SQUARE
          : state === "idle"
            ? shape
            : (i: number, tt: number) =>
                ACTS[state as Exclude<PalState, "idle">](
                  shape(i, tt),
                  i,
                  tt * TEMPO,
                );
      // Drops flow into a new form slowly, then follow its motion closely, so
      // the change reads as liquid and the acting stays crisp.
      const follow = bursting
        ? 7
        : state === "idle"
          ? 1
          : 1 + 4 * Math.min(1, Math.max(0, (t - stateAt) / 1.2));
      const w = dt < 0 ? 0 : wander;
      for (let i = 0; i < N; i++) {
        const target = at(i, t);
        const p = pose[i];
        const k = dt < 0 ? 1 : 1 - Math.exp(-dt * speed[i] * follow);
        const dx = target[0] - p[0];
        const dy = target[1] - p[1];
        p[0] += (dx - dy * curve[i]) * k;
        p[1] += (dy + dx * curve[i]) * k;
        p[2] += (target[2] - p[2]) * k;
        p[3] += (target[3] - p[3]) * k;
        p[4] = (p[4] ?? 1) + ((target[4] ?? 1) - (p[4] ?? 1)) * k;
        const o = out[i];
        o[0] = p[0] + w * Math.sin(t * 1.3 + phase[i]);
        o[1] = p[1] + w * Math.cos(t * 1.1 + phase[i] * 1.7);
        o[2] = p[2];
        o[3] = p[3];
        o[4] = p[4];
      }
      return out;
    },
  };
}

// Liquid agent

const DOT = 19; // drop diameter, in percent of the agent's box
// Every pattern is drawn a little tighter than its grid, so neighbouring drops
// touch and the agent reads as one body of liquid.
const PULL = 0.8;

const dotTransform = (x: number, y: number, s: number, w = 1) =>
  `translate(${(x * 50 * PULL).toFixed(2)}cqw, ${(y * 50 * PULL).toFixed(2)}cqw) scale(${(s * w).toFixed(3)}, ${(s / w).toFixed(3)})`;
// How the eyes look in each state: where they glance (in drop units), how
// open they are, and how big. They also blink now and then.
const GAZE: Record<
  PalState,
  [dx: number, dy: number, open: number, grow: number]
> = {
  idle: [0, 0, 1, 1],
  listening: [0, -0.035, 1, 1.1],
  thinking: [0.045, -0.045, 0.9, 1],
  idea: [0, -0.02, 0.32, 1.12],
  working: [0, 0.035, 0.75, 1],
};

const dotBlur = (b: number, focus: number) =>
  `blur(${(b * focus * 0.3).toFixed(2)}cqw)`;

type LiquidAgentProps = {
  mood: AgentPalId;
  /** The drop colours. Each drop takes one, so they run into each other as the drops melt together. */
  paints: string[];
  /** Smallest and largest drop, as a share of the base size. */
  sizes?: [number, number];
  /** How strongly the out-of-focus drops blur. */
  focus?: number;
  /** The animal shape, or one of the working forms. */
  state?: PalState;
  /** Bump this to make the pal break into a ring of drops and pour back together. */
  burst?: number;
  className?: string;
};

// Nine drops that melt into one liquid body. On every new mood they gather
// back into a square, then flow into that mood's pattern, each drop curving
// toward its place at its own pace.
function LiquidAgent({
  mood,
  paints,
  sizes = [0.92, 1.08],
  focus = 1,
  state = "idle",
  burst = 0,
  className,
}: LiquidAgentProps) {
  const reduced = usePrefersReducedMotion();
  const filterId = `la-${React.useId().replace(/:/g, "")}`;
  const box = React.useRef<HTMLDivElement>(null);
  const armBox = React.useRef<HTMLDivElement>(null);
  const melt = React.useRef<SVGFEGaussianBlurElement>(null);
  const soften = React.useRef<SVGFEGaussianBlurElement>(null);
  // Drops are placed once from the first mood, then moved by the animation loop.
  const [firstMood] = React.useState(mood);

  const [drops] = React.useState(() => createDrops(mood));
  const face = React.useRef<HTMLDivElement>(null);
  const acting = React.useRef<PalState>(state);
  React.useEffect(() => {
    acting.current = state;
  }, [state]);
  React.useEffect(() => {
    drops.setMood(mood, performance.now() / 1000);
  }, [drops, mood]);
  React.useEffect(() => {
    drops.setState(state, performance.now() / 1000);
  }, [drops, state]);
  React.useEffect(() => {
    if (burst) drops.burst(performance.now() / 1000);
  }, [burst, drops]);

  // The liquid blur follows the agent's size, so it melts the same at any scale.
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      melt.current?.setAttribute("stdDeviation", (w * 0.045).toFixed(2));
      soften.current?.setAttribute("stdDeviation", (w * 0.005).toFixed(2));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stillMood = reduced ? mood : null;
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const els = Array.from(el.children) as HTMLElement[];
    const pick = (sel: string) =>
      Array.from(face.current?.querySelectorAll<HTMLElement>(sel) ?? []);
    const eyeEls = pick("[data-eye]");
    const lensEls = pick("[data-lens]");
    const [bridge] = pick("[data-bridge]");
    // The liquid arm: a few small drops after the body's own, in the same goo.
    const arm = Array.from(armBox.current?.children ?? []) as HTMLElement[];
    const parts: Record<string, HTMLElement[]> = {};
    pick("[data-w]").forEach((el) => {
      const key = el.dataset.w ?? "";
      (parts[key] ??= []).push(el);
    });
    const scene = SCENES[mood];
    const { eyes } = MOODS[moodIndex(mood)];
    // Each eye glides after its spot, so the face feels soft too.
    const spots = eyes.map(() => [0, 0, 1, 1]);
    // The glasses sit where the eyes rest, so the eyes can glance about behind them.
    const lenses = eyes.map(() => [0, 0]);
    // When the glasses went on or came off, and when work started or stopped.
    let glassesOn = false;
    let glassesAt = -Infinity;
    let working = false;
    let workAt = -Infinity;
    let placed = false;

    const paint = (t: number, dt: number) => {
      const poses = drops.step(t, dt);
      for (let i = 0; i < N; i++) {
        const drop = els[i];
        if (!drop) continue;
        const [x, y, s, b, w] = poses[i];
        drop.style.transform = dotTransform(x, y, s, w);
        drop.style.filter = dotBlur(b, focus);
      }
      const doing = acting.current;
      // In a still frame every change has already finished.
      const since = (at: number) => (dt < 0 ? 10 : t - at);

      // Work: each pal has its own little job, and its paw helps out.
      if ((doing === "working") !== working) {
        working = !working;
        workAt = t;
      }
      const wu = since(workAt) * TEMPO;
      const shown = working ? smooth(0, 0.25, wu) : 1 - smooth(0, 0.35, wu);
      let pawAt: Paw = [0, 0, 1, 0];
      let look: [number, number] | null = null;
      if (shown > 0 || wu < 1) {
        const anchor = poses[eyes[0][0]];
        const out = scene({
          u: working ? wu : 10,
          t: t * TEMPO,
          shown,
          head: [anchor[0], anchor[1]],
          parts,
        });
        if (out.paw) pawAt = out.paw;
        if (working && out.gaze) look = out.gaze;
      }

      // The face fades while the pal is scattered into drops.
      const away = dt < 0 ? 0 : drops.scattered(t);
      const [gx0, gy0, open, grow] = GAZE[doing];
      const [gx, gy] = look ?? [gx0, gy0];
      const blink = dt < 0 ? 0 : now(t, 0.9, 60);
      const k = !placed || dt < 0 ? 1 : 1 - Math.exp(-dt * 9);
      eyes.forEach(([d, dx, dy, size], n) => {
        const eye = eyeEls[n];
        if (!eye) return;
        const [x, y] = poses[d];
        const sy =
          Math.max(0.12, open * (1 - 0.9 * Math.min(1, blink * 2))) *
          grow *
          size;
        const spot = spots[n];
        spot[0] += (x + dx + gx - spot[0]) * k;
        spot[1] += (y + dy + gy - spot[1]) * k;
        spot[2] += (grow * size - spot[2]) * k;
        spot[3] += (sy - spot[3]) * k;
        eye.style.opacity = (1 - away).toFixed(3);
        eye.style.transform = `translate(${(spot[0] * UNIT).toFixed(2)}cqw, ${(spot[1] * UNIT).toFixed(2)}cqw) scale(${spot[2].toFixed(3)}, ${spot[3].toFixed(3)})`;
        const lens = lenses[n];
        // Lenses sit a touch wider than the eyes, so the frames clear each other.
        const spread =
          eyes.length === 2 ? Math.sign(dx || (n ? 1 : -1)) * 0.03 : 0;
        lens[0] += (x + dx + spread - lens[0]) * k;
        lens[1] += (y + dy - lens[1]) * k;
      });

      // Thinking: its paw brings the glasses up from below and settles them
      // on, pushes them up once while it thinks, and takes them off after.
      if ((doing === "thinking") !== glassesOn) {
        glassesOn = !glassesOn;
        glassesAt = t;
      }
      const gu = since(glassesAt) * TEMPO;
      let offX = 0;
      let offY = 0;
      let gScale = 1;
      let gShow = 0;
      let lift = 0;
      const right = lenses.reduce((m, l) => (l[0] > m[0] ? l : m), lenses[0]);
      const rim = 0.16 * Math.max(...eyes.map((e) => e[3]));
      const hold = right ? [right[0] + rim + 0.1, right[1] + 0.03] : [0, 0];
      let gPaw: Paw = [0, 0, 1, 0];
      if (glassesOn) {
        const c = smooth(0.1, 0.6, gu);
        offX = (1 - c) * 0.12;
        offY = (1 - c) * 0.45;
        gScale = 0.75 + 0.25 * c;
        gShow = smooth(0, 0.12, gu);
        const leave = smooth(0.7, 1, gu);
        gPaw = [
          hold[0] + offX + 0.04 * leave,
          hold[1] + offY + 0.35 * leave,
          1,
          smooth(0, 0.12, gu) * (1 - leave),
        ];
        const reach = smooth(1.35, 1.55, gu) * (1 - smooth(2.05, 2.3, gu));
        const push = smooth(1.6, 1.75, gu) * (1 - smooth(1.9, 2.05, gu));
        lift = 0.035 * push;
        if (reach > gPaw[3] && right)
          gPaw = [
            right[0] + 0.04,
            right[1] + 0.2 + 0.25 * (1 - reach) - lift,
            1,
            reach,
          ];
      } else if (gu < 1.2) {
        const grab = smooth(0, 0.3, gu);
        const away = smooth(0.38, 0.85, gu);
        offX = 0.12 * away;
        offY = 0.45 * away;
        gScale = 1 - 0.25 * away;
        gShow = 1 - smooth(0.65, 0.9, gu);
        gPaw = [
          hold[0] + offX,
          hold[1] + offY + 0.35 * (1 - grab),
          1,
          grab * (1 - smooth(0.7, 0.92, gu)),
        ];
      }
      lensEls.forEach((el, n) => {
        const [lx, ly] = lenses[n];
        const size = eyes[n][3] * gScale;
        el.style.opacity = gShow.toFixed(3);
        el.style.transform = `translate(${((lx + offX) * UNIT).toFixed(2)}cqw, ${((ly + offY - lift) * UNIT).toFixed(2)}cqw) scale(${size.toFixed(3)})`;
      });
      if (bridge && lenses.length === 2) {
        const [[ax, ay], [bx, by]] = lenses;
        const gap = Math.hypot(bx - ax, by - ay) * UNIT;
        const reach = Math.max(0, gap - LENS * (eyes[0][3] + eyes[1][3]) * 0.5);
        const angle = Math.atan2(by - ay, bx - ax);
        bridge.style.opacity = gShow.toFixed(3);
        bridge.style.transform = `translate(${(((ax + bx) / 2 + offX) * UNIT).toFixed(2)}cqw, ${(((ay + by) / 2 + offY - lift) * UNIT - 0.6).toFixed(2)}cqw) rotate(${angle.toFixed(3)}rad) scaleX(${(reach * gScale + 0.6).toFixed(2)})`;
      }

      // One little liquid arm, lent to whichever job needs it. It grows out
      // of the body's side and melts back in, so the paw stays part of the pal.
      const [px, py, pawScale, reach] = gPaw[3] > pawAt[3] ? gPaw : pawAt;
      // The shoulder sits at the edge of the body on the paw's side, sliding
      // smoothly across when the paw crosses the middle.
      const shoulderX = 0.36 * Math.tanh(px / 0.15);
      const shoulderY = 0.2;
      const ex = shoulderX + (px - shoulderX) * reach;
      const ey = shoulderY + (py - shoulderY) * reach;
      const len = Math.hypot(ex - shoulderX, ey - shoulderY) || 1;
      arm.forEach((el, k) => {
        const f = (k + 1) / arm.length;
        // A gentle bend, like an elbow.
        const bend = 0.06 * Math.sin(Math.PI * f) * reach;
        const x =
          shoulderX + (ex - shoulderX) * f + (-(ey - shoulderY) / len) * bend;
        const y =
          shoulderY + (ey - shoulderY) * f + ((ex - shoulderX) / len) * bend;
        const size =
          (k === arm.length - 1 ? 0.42 * pawScale : 0.32 + 0.04 * f) *
          Math.min(1, reach * 2.5);
        el.style.transform = dotTransform(x, y, size, 1);
      });
      placed = true;
    };

    if (stillMood) {
      paint(0, -1);
      return;
    }

    let raf = 0;
    let visible = true;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      paint(now / 1000, dt);
      raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === visible) return;
      visible = entry.isIntersecting;
      if (visible) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else cancelAnimationFrame(raf);
    });
    io.observe(el);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [stillMood, focus, drops, mood]);

  return (
    <div className={className} aria-hidden>
      <svg
        style={{
          position: "absolute",
          width: 0,
          height: 0,
          overflow: "hidden",
        }}
      >
        {/* The liquid: blur the drops together and sharpen the edge back up, so
            neighbouring drops melt into one body and their colours run into
            each other where they meet, then give it a little grain. */}
        <filter
          id={filterId}
          x="-100%"
          y="-100%"
          width="300%"
          height="300%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur
            ref={melt}
            in="SourceGraphic"
            stdDeviation="5"
            result="melt"
          />
          <feColorMatrix
            in="melt"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
            result="liquid"
          />
          <feGaussianBlur
            ref={soften}
            in="liquid"
            stdDeviation="0.6"
            result="soft"
          />
          {/* A fine film grain laid over the liquid, kept inside its edge. */}
          <feTurbulence
            type="fractalNoise"
            baseFrequency="1.6"
            numOctaves={1}
            seed={7}
            result="noise"
          />
          <feColorMatrix
            in="noise"
            values="1.1 0 0 0 -0.05  1.1 0 0 0 -0.05  1.1 0 0 0 -0.05  0 0 0 0 1"
            result="grey"
          />
          <feComposite in="grey" in2="soft" operator="in" result="grain" />
          <feBlend in="grain" in2="soft" mode="soft-light" />
        </filter>
      </svg>
      <div
        ref={box}
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          containerType: "size",
          filter: `url(#${filterId})`,
        }}
      >
        {Array.from({ length: N }, (_, i) => {
          const size = sizes[0] + (sizes[1] - sizes[0]) * hash(i + 7);
          const [x, y, s, b, w] = MOODS[moodIndex(firstMood)].at(i, 0);
          return (
            <span
              key={i}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                translate: "-50% -50%",
                borderRadius: "50%",
                width: `${DOT * size}cqw`,
                height: `${DOT * size}cqw`,
                backgroundColor:
                  paints[(i + Math.floor(hash(i * 3) * 2)) % paints.length],
                backgroundImage:
                  "radial-gradient(circle, rgba(255,255,255,0.3), rgba(255,255,255,0) 62%)",
                transition: "background-color 0.7s ease",
                transform: dotTransform(x, y, s, w),
                filter: dotBlur(b, focus),
              }}
            />
          );
        })}
      </div>
      {/* The eyes sit on top of the liquid, so they stay crisp. */}
      <div
        ref={face}
        style={{
          position: "absolute",
          inset: 0,
          containerType: "size",
          pointerEvents: "none",
        }}
      >
        {MOODS[moodIndex(mood)].eyes.map((_, n) => (
          <span key={n} data-eye style={EYE} />
        ))}
        {MOODS[moodIndex(mood)].eyes.map((_, n) => (
          <span key={n} data-lens style={LENS_STYLE} />
        ))}
        <span data-bridge style={BRIDGE} />
        <WorkScene mood={mood} paints={paints} />
      </div>
      {/* The arm is its own little liquid in front of the body and its props, a shade deeper,
          so it reads as a limb reaching out rather than melting into the belly. */}
      <div
        ref={armBox}
        style={{
          position: "absolute",
          inset: 0,
          containerType: "size",
          pointerEvents: "none",
          // A thin shade all round gives the arm an edge where it crosses the belly.
          filter: `url(#${filterId}) drop-shadow(0 0 0.5cqw rgba(0,0,0,0.3)) drop-shadow(0 0.8cqw 1cqw rgba(0,0,0,0.18))`,
        }}
      >
        {Array.from({ length: ARM }, (_, k) => (
          <span
            key={`arm${k}`}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              translate: "-50% -50%",
              borderRadius: "50%",
              width: `${DOT}cqw`,
              height: `${DOT}cqw`,
              backgroundColor: paints[2] ?? paints[0],
              backgroundImage:
                "radial-gradient(circle, rgba(255,255,255,0.3), rgba(255,255,255,0) 62%)",
              transform: "scale(0)",
            }}
          />
        ))}
      </div>
    </div>
  );
}

// A lens is a little wider than an eye, in cqw of the agent.
const LENS = 12.5;
const LENS_STYLE: React.CSSProperties = {
  position: "absolute",
  left: "50%",
  top: "50%",
  width: `${LENS}cqw`,
  height: `${LENS}cqw`,
  margin: `${-LENS / 2}cqw 0 0 ${-LENS / 2}cqw`,
  boxSizing: "border-box",
  borderRadius: "50%",
  border: "1.2cqw solid #17171C",
  background:
    "linear-gradient(135deg, rgba(255,255,255,0.55) 0 22%, rgba(255,255,255,0.12) 23%)",
  opacity: 0,
};
const BRIDGE: React.CSSProperties = {
  position: "absolute",
  left: "50%",
  top: "50%",
  width: "1cqw",
  height: "1.1cqw",
  margin: "-0.55cqw 0 0 -0.5cqw",
  background: "#17171C",
  opacity: 0,
};

const EYE: React.CSSProperties = {
  position: "absolute",
  left: "50%",
  top: "50%",
  width: "4.6cqw",
  height: "5.6cqw",
  margin: "-2.8cqw 0 0 -2.3cqw",
  borderRadius: "50%",
  background: "radial-gradient(circle at 36% 30%, #fff 0 18%, #17171C 22%)",
  transform: "scale(0)",
};

// Work scenes

// What each pal gets up to while it works, drawn crisp on top of its liquid
// body. The bunny waters seedlings, the kitty swats at a mouse, the bear stacks
// bricks, the frog catches a fly and the fish blows bubbles. The pal's own
// liquid arm reaches out to help, wherever the scene asks for a paw.

/** cqw of the agent per drop unit, matching the liquid drops. */
const UNIT = 40;

/** Where the paw reaches: x, y, scale and how far the arm is out, from 0 to 1. */
type Paw = [x: number, y: number, scale: number, reach: number];

type SceneFrame = {
  /** Seconds since work started. */
  u: number;
  /** Seconds on the clock, for idle wobbles. */
  t: number;
  /** How far the scene is shown, from 0 to 1, as it comes and goes. */
  shown: number;
  /** Where the pal's head drop is right now, so a hat can ride on it. */
  head: [number, number];
  parts: Record<string, HTMLElement[]>;
};
type WorkSceneAnimation = (f: SceneFrame) => {
  paw?: Paw;
  gaze?: [number, number];
};

const smooth = (a: number, b: number, x: number) => {
  const s = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return s * s * (3 - 2 * s);
};

const place = (
  el: Element | undefined,
  x: number,
  y: number,
  o: number,
  sx = 1,
  sy = sx,
  r = 0,
) => {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
  el.style.opacity = o.toFixed(3);
  el.style.transform = `translate(${(x * UNIT).toFixed(2)}cqw, ${(y * UNIT).toFixed(2)}cqw) rotate(${r.toFixed(3)}rad) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
};

// The bunny stands behind a strip of soil with three seedlings in it, and
// walks a watering can along the row. Each seedling pops up and opens its
// leaves once the water reaches it.
const SEEDS = [-0.42, 0, 0.42];
const FIELD_Y = 0.7;
const garden: WorkSceneAnimation = ({ u, t, shown, parts }) => {
  const field = smooth(0, 0.3, u);
  place(parts.field?.[0], 0, FIELD_Y, shown * field, 0.85 + 0.15 * field);

  // The can moves from seedling to seedling.
  const at = smooth(1.15, 1.4, u) + smooth(1.75, 2, u);
  const target = SEEDS[0] + 0.42 * at;
  const rise = smooth(0.15, 0.6, u);
  const tilt =
    -0.6 * smooth(0.45, 0.75, u) +
    0.06 * Math.sin(t * 2.4) * smooth(0.75, 1, u);
  const big = 1.6;
  // A point on the can, in cqw from its middle, as the can tilts.
  const turn = (dx: number, dy: number) => [
    (dx * Math.cos(tilt) - dy * Math.sin(tilt)) * big,
    (dx * Math.sin(tilt) + dy * Math.cos(tilt)) * big,
  ];
  const [tipX, tipY] = turn(-7.04, -1.76);
  const cx = target - tipX / UNIT + 0.02;
  const cy = 0.16 + 0.4 * (1 - rise);
  place(parts.can?.[0], cx, cy, shown * smooth(0.1, 0.3, u), big, big, tilt);
  // The paw holds the arched handle on top, so the can stays in view.
  const [hx, hy] = turn(1.28, -4.88);
  const sx = cx + tipX / UNIT;
  const sy = cy + tipY / UNIT;
  const pour = smooth(0.7, 0.85, u) * shown;
  parts.drop?.forEach((el, k) => {
    const ph = (u * 2.2 + k / 3) % 1;
    place(
      el,
      sx - 0.02 * ph,
      sy + (FIELD_Y - 0.1 - sy) * ph * ph,
      pour * smooth(0, 0.1, ph) * (1 - smooth(0.8, 1, ph)),
    );
  });
  parts.seed?.forEach((el, k) => {
    const grow = smooth(0.85 + 0.6 * k, 1.35 + 0.6 * k, u);
    const sway = 0.08 * Math.sin(t * 3 + k);
    place(
      el,
      SEEDS[k],
      FIELD_Y - 0.19,
      shown * Math.min(1, grow * 4),
      0.4 + 0.6 * grow,
      grow,
      sway * grow,
    );
  });
  return {
    paw: [cx + hx / UNIT, cy + hy / UNIT, 0.78, shown * rise],
    gaze: [0.07 * target, 0.05],
  };
};

// A little mouse scurries back and forth, the kitty's eyes follow it, and
// its paw keeps slapping down just behind it.
const mouse: WorkSceneAnimation = ({ u, shown, parts }) => {
  const run = u * 2;
  const mx = 0.72 * Math.sin(run);
  const right = Math.cos(run) > 0;
  const hop = 0.025 * Math.abs(Math.sin(u * 16));
  place(
    parts.mouse?.[0],
    mx,
    0.62 - hop,
    shown * smooth(0.1, 0.3, u),
    right ? -1.8 : 1.8,
    1.8,
  );
  const ph = (u % 0.7) / 0.7;
  const slam = ph < 0.22 ? smooth(0, 0.22, ph) : 1 - smooth(0.3, 1, ph);
  return {
    paw: [
      0.72 * Math.sin(run - 0.36),
      0.3 + 0.26 * slam,
      1,
      shown * smooth(0.2, 0.4, u),
    ],
    gaze: [0.07 * Math.sin(run - 0.2), 0.05],
  };
};

// The bear carries bricks over one at a time and stacks them up beside it.
const bricks: WorkSceneAnimation = ({ u, shown, parts }) => {
  const P = 0.85;
  const n = Math.min(3, Math.floor(u / P));
  const c = (u % P) / P;
  const slot = (i: number) => [0.74, 0.66 - 0.23 * i];
  const els = parts.brick ?? [];
  for (let i = 0; i < 3; i++) {
    const [x, y] = slot(i);
    const land = i === n - 1 && u < 3 * P + 0.2 ? smooth(0, 0.2, c) : 1;
    place(
      els[i],
      x,
      y,
      i < n ? shown : 0,
      1 + 0.12 * (1 - land),
      1 - 0.15 * (1 - land),
    );
  }
  if (n >= 3) {
    place(els[3], 0, 0, 0);
    return { gaze: [0.06, 0.02] };
  }
  const e = smooth(0, 1, c);
  const [tx, ty] = slot(n);
  const x = -0.74 + (tx + 0.74) * e;
  const y = 0.62 + (ty - 0.62) * e - 0.25 * Math.sin(Math.PI * e);
  const hold = smooth(0, 0.12, c);
  place(els[3], x, y, shown * hold);
  return {
    paw: [x, y - 0.17, 1, shown * hold * (1 - smooth(0.92, 1, c))],
    gaze: [0.06 * Math.max(-1, Math.min(1, x / 0.74)), 0.02],
  };
};

// A fly buzzes about, and the frog's tongue shoots out and catches it.
const fly: WorkSceneAnimation = ({ u, t, shown, parts }) => {
  const ph = u % 1.4;
  const fx = 0.45 + 0.22 * Math.sin(t * 4.2);
  const fy = -0.7 + 0.1 * Math.sin(t * 8.4);
  const mx = 0;
  const my = 0.18;
  let len = 0;
  let px = fx;
  let py = fy;
  let seen = smooth(0, 0.15, ph) * smooth(0.1, 0.3, u);
  if (ph >= 0.9 && ph < 1.02) len = smooth(0.9, 1.02, ph);
  else if (ph >= 1.02) {
    const back = smooth(1.02, 1.18, ph);
    len = 1 - back;
    px = mx + (fx - mx) * (1 - back);
    py = my + (fy - my) * (1 - back);
    seen = 1 - smooth(1.12, 1.18, ph);
  }
  place(parts.fly?.[0], px, py, shown * seen, 1, 1 + 0.12 * Math.sin(t * 50));
  const dist = Math.hypot(fx - mx, fy - my) * len;
  const angle = Math.atan2(fy - my, fx - mx);
  const tongue = parts.tongue?.[0];
  if (tongue) {
    tongue.style.opacity = (len > 0.01 ? shown : 0).toFixed(3);
    tongue.style.transform = `translate(${(mx * UNIT).toFixed(2)}cqw, ${(my * UNIT).toFixed(2)}cqw) rotate(${angle.toFixed(3)}rad) scaleX(${(dist * UNIT).toFixed(2)})`;
  }
  place(
    parts.tip?.[0],
    mx + Math.cos(angle) * dist,
    my + Math.sin(angle) * dist,
    len > 0.01 ? shown : 0,
  );
  return { gaze: [0.04, -0.045] };
};

// The fish blows a steady stream of bubbles that wobble up and pop.
const bubbles: WorkSceneAnimation = ({ u, shown, parts }) => {
  const mx = -0.66;
  const my = 0.02;
  parts.bubble?.forEach((el, k) => {
    const ph = (u * 0.75 + k / 3) % 1;
    place(
      el,
      mx - 0.1 * ph + 0.05 * Math.sin(ph * 10 + k * 2),
      my - 0.95 * ph,
      shown *
        smooth(0.1, 0.3, u) *
        smooth(0, 0.08, ph) *
        (1 - smooth(0.8, 1, ph)),
      0.4 + 0.8 * ph,
    );
  });
  return { gaze: [-0.03, -0.04] };
};

// Where the straw hat sits, from the pal's head drop, and how big it is.
const HATS: Record<AgentPalId, [x: number, y: number, size: number] | null> = {
  bunny: null,
  cat: [0, -0.33, 0.9],
  bear: [0, -0.4, 1.1],
  frog: [0.4, -0.3, 1],
  fish: [0.22, -0.3, 0.85],
};

// The straw hat drops onto the pal's head and stays there while it works.
const withHat =
  (id: AgentPalId, scene: WorkSceneAnimation): WorkSceneAnimation =>
  (f) => {
    const hat = HATS[id];
    if (!hat) return scene(f);
    const [x, y, size] = hat;
    const on = smooth(0, 0.35, f.u);
    place(
      f.parts.hat?.[0],
      f.head[0] + x,
      f.head[1] + y - 0.4 * (1 - on),
      f.shown * smooth(0, 0.15, f.u),
      size,
    );
    return scene(f);
  };

const SCENES: Record<AgentPalId, WorkSceneAnimation> = {
  bunny: withHat("bunny", garden),
  cat: withHat("cat", mouse),
  bear: withHat("bear", bricks),
  frog: withHat("frog", fly),
  fish: withHat("fish", bubbles),
};

const part = (
  w: number,
  h: number,
  extra?: React.CSSProperties,
): React.CSSProperties => ({
  position: "absolute",
  left: "50%",
  top: "50%",
  width: `${w}cqw`,
  height: `${h}cqw`,
  margin: `${-h / 2}cqw 0 0 ${-w / 2}cqw`,
  overflow: "visible",
  opacity: 0,
  ...extra,
});

const INK = "#17171C";

// Every prop takes its colours from the pal's own gradient, plus the black
// and white of its eyes, so nothing new comes into the picture.
type Tones = { base: string; pale: string; deep: string; light: string };

const Hat = ({ c, id }: { c: Tones; id: string }) => (
  <svg data-w="hat" viewBox="0 0 40 22" style={part(30, 16.5)}>
    <defs>
      <linearGradient id={`${id}-hat`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={c.pale} />
        <stop offset="1" stopColor={c.light} />
      </linearGradient>
    </defs>
    <ellipse cx="20" cy="16" rx="19" ry="5" fill={c.base} />
    <path d="M9.5 16 Q9.5 3 20 3 Q30.5 3 30.5 16 Z" fill={`url(#${id}-hat)`} />
    <path
      d="M9.8 11.6 Q20 14.2 30.2 11.6 L30.5 14.8 Q20 17.4 9.5 14.8 Z"
      fill={c.deep}
    />
    <path
      d="M4 16.5 Q20 21 36 16.5"
      stroke={c.deep}
      strokeWidth="0.8"
      fill="none"
    />
  </svg>
);

// The props for one pal's job. The animation loop finds them by data-w.
function WorkScene({ mood, paints }: { mood: AgentPalId; paints: string[] }) {
  const id = `ws-${React.useId().replace(/:/g, "")}`;
  const c: Tones = {
    base: paints[0],
    pale: paints[1] ?? paints[0],
    deep: paints[2] ?? paints[0],
    light: paints[3] ?? paints[0],
  };
  let job: React.ReactNode = null;
  if (mood === "bunny")
    job = (
      <>
        <svg data-w="field" viewBox="0 0 64 14" style={part(64, 14)}>
          <defs>
            <linearGradient id={`${id}-soil`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={c.base} />
              <stop offset="1" stopColor={c.deep} />
            </linearGradient>
          </defs>
          <path
            d="M2 7 Q2 2.5 8 2.5 Q14 1 20 2.6 Q26 1.2 32 2.4 Q38 1 44 2.6 Q50 1.2 56 2.5 Q62 2.5 62 7 Q62 12.5 56 12.5 H8 Q2 12.5 2 7 Z"
            fill={`url(#${id}-soil)`}
          />
        </svg>
        {SEEDS.map((_, k) => (
          <svg
            key={k}
            data-w="seed"
            viewBox="0 0 12 14"
            style={part(10, 11.7, { transformOrigin: "50% 100%" })}
          >
            <path
              d="M6 14 C6 11 5.6 8 6 6"
              stroke={c.pale}
              strokeWidth="1.6"
              strokeLinecap="round"
              fill="none"
            />
            <ellipse
              cx="3.4"
              cy="5.4"
              rx="3"
              ry="1.6"
              fill={c.pale}
              transform="rotate(-28 3.4 5.4)"
            />
            <ellipse
              cx="8.6"
              cy="5"
              rx="3"
              ry="1.6"
              fill={c.light}
              transform="rotate(24 8.6 5)"
            />
          </svg>
        ))}
        {[0, 1, 2].map((k) => (
          <span
            key={k}
            data-w="drop"
            style={part(2, 2.8, {
              borderRadius: "50% 50% 50% 50% / 60% 60% 40% 40%",
              background: c.pale,
            })}
          />
        ))}
        <svg data-w="can" viewBox="0 0 20 16" style={part(16, 12.8)}>
          <path
            d="M8 5.2 Q11.6 -1.2 15.4 5.2"
            stroke={c.pale}
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M7.5 11 L1.5 6"
            stroke={c.light}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="1.2" cy="5.8" r="1.4" fill={c.pale} />
          <rect
            x="6"
            y="5"
            width="10.5"
            height="9.5"
            rx="2.6"
            fill={c.light}
            stroke={c.deep}
            strokeWidth="0.65"
          />
          <rect
            x="8"
            y="6.6"
            width="1.6"
            height="5.4"
            rx="0.8"
            fill={c.deep}
            opacity="0.85"
          />
        </svg>
      </>
    );
  else if (mood === "cat")
    job = (
      <svg data-w="mouse" viewBox="0 0 16 10" style={part(11, 6.9)}>
        <path
          d="M13 7.6 Q16.4 7.4 15.6 3.6"
          stroke={c.pale}
          strokeWidth="0.8"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M1.6 7.2 Q3 3 8 3.2 Q13.4 3.4 13.4 7.2 Q13.4 9.6 8 9.6 Q3 9.6 1.6 7.2 Z"
          fill={c.pale}
        />
        <circle cx="6.4" cy="3.6" r="2" fill={c.light} />
        <circle cx="6.4" cy="3.6" r="1.05" fill={c.base} />
        <circle cx="4" cy="6.2" r="0.65" fill={INK} />
        <circle cx="1.7" cy="7.2" r="0.6" fill={c.deep} />
      </svg>
    );
  else if (mood === "bear")
    job = [0, 1, 2, 3].map((k) => (
      <span
        key={k}
        data-w="brick"
        style={part(19, 9, {
          borderRadius: "1.8cqw",
          background: `linear-gradient(${c.light} 0 26%, ${c.deep} 26%)`,
          boxShadow: "inset 0 -1cqw 0 rgba(0,0,0,0.14)",
        })}
      />
    ));
  else if (mood === "frog")
    job = (
      <>
        <span
          data-w="tongue"
          style={part(1, 3.4, {
            margin: "-1.7cqw 0 0 0",
            transformOrigin: "0 50%",
            background: c.pale,
          })}
        />
        <span
          data-w="tip"
          style={part(5, 5, { borderRadius: "50%", background: c.pale })}
        />
        <svg data-w="fly" viewBox="0 0 10 8" style={part(11, 8.8)}>
          <ellipse
            cx="3.4"
            cy="2.6"
            rx="2.6"
            ry="1.7"
            fill="#fff"
            opacity="0.85"
          />
          <ellipse
            cx="6.6"
            cy="2.6"
            rx="2.6"
            ry="1.7"
            fill="#fff"
            opacity="0.85"
          />
          <ellipse cx="5" cy="5" rx="2.4" ry="2.2" fill={INK} />
        </svg>
      </>
    );
  else
    job = [0, 1, 2].map((k) => (
      <span
        key={k}
        data-w="bubble"
        style={part(9, 9, {
          borderRadius: "50%",
          border: "0.8cqw solid rgba(255,255,255,0.9)",
          boxSizing: "border-box",
          background:
            "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.75) 0 12%, rgba(255,255,255,0.08) 14%)",
        })}
      />
    ));
  return (
    <>
      {job}
      {HATS[mood] && <Hat c={c} id={id} />}
    </>
  );
}
