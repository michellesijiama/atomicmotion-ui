"use client";

import * as React from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Inlined so this folder is self-contained — copy it anywhere and it works.
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type AgentRingProps = {
  className?: string;
  /** Auto-steps the agent state in the demo. */
  loop?: boolean;
};

export type Decoration = "plain" | "blooms" | "petals";
export type Finish = "silver" | "gold" | "rose" | "rhodium";
export type Gem = "aqua" | "rose" | "champagne" | "violet";
export type AgentState = "idle" | "listening" | "thinking" | "working" | "needs";

const GREY = "#7c7c7c";
const FINISH_COLOR: Record<Finish, string> = {
  silver: "#d9d9d9",
  gold: "#e3c07a",
  rose: "#e7b3a0",
  rhodium: "#3a3a3c",
};
const GEM_COLOR: Record<Gem, string> = {
  aqua: "#9fd8f0",
  rose: "#f4a8c4",
  champagne: "#f1d6a6",
  violet: "#b9a2f2",
};

// Ring dimensions, from a real smart ring: inner diameter 18 mm, width 7.5 mm,
// wall 2.6 mm. The ring axis is local Z, the decoration sits on local +Y.
const BAND_INNER = 1;
const BAND_HALF_WIDTH = 0.42;
const BAND_HALF_THICK = 0.14;
const BAND_OUTER = BAND_INNER + BAND_HALF_THICK * 2;
const DOT_COUNT = 9;

// Small seeded generator so the "hand made" irregularity is stable between
// renders (and strict mode remounts).
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeDataTexture(size: number, fill: (x: number, y: number) => number, repeatU = 1, repeatV = 1) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const g = Math.max(0, Math.min(255, Math.floor(fill(x, y) * 255)));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = g;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatU, repeatV);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Fine film grain, the same material as the backdrop.
function makeGrainTexture(albedo = false) {
  const rand = seeded(albedo ? 9 : 7);
  return makeDataTexture(256, () => (albedo ? 0.84 + rand() * 0.16 : 0.5 + (rand() - 0.5) * 0.95), 8, 2.4);
}

// Long streaks along the band direction for the brushed metal look.
function makeBrushedTexture() {
  const rand = seeded(21);
  const size = 256;
  const rows = new Float32Array(size);
  for (let i = 0; i < size; i++) rows[i] = rand();
  return makeDataTexture(size, (x, y) => {
    const streak = rows[y];
    return 0.74 + streak * 0.2 + (rand() - 0.5) * 0.05 + Math.sin(x * 0.05 + y) * 0.005;
  });
}

function makeDotsTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) drawDots(ctx, 256, 64, new Array(DOT_COUNT).fill(0.9));
  return canvas;
}

function drawDots(ctx: CanvasRenderingContext2D, w: number, h: number, dots: number[]) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0c0c0d";
  ctx.fillRect(0, 0, w, h);
  const pad = w * 0.085;
  const step = (w - pad * 2) / (DOT_COUNT - 1);
  for (let i = 0; i < DOT_COUNT; i++) {
    const v = dots[i] ?? 0;
    const x = pad + step * i;
    ctx.save();
    ctx.shadowColor = "rgba(232,232,232,0.9)";
    ctx.shadowBlur = 8 * v;
    ctx.fillStyle = `rgba(232,232,232,${0.18 + v * 0.82})`;
    ctx.beginPath();
    ctx.arc(x, h / 2, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// A cupped, softly irregular teardrop petal. Length runs along +X, the cup
// opens towards +Y.
function makePetalGeometry(rand: () => number, length: number, width: number) {
  const geo = new THREE.SphereGeometry(1, 28, 20);
  const pos = geo.attributes.position;
  const wob = [rand() * 6.28, rand() * 6.28, rand() * 6.28];
  const lenJ = 0.9 + rand() * 0.2;
  const widJ = 0.9 + rand() * 0.2;
  const tipSide = (rand() - 0.5) * 0.35;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = (v.x + 1) / 2; // 0 base, 1 tip
    // widest about 60% along, pinched at the base, rounded at the tip
    const outline = Math.sqrt(Math.max(0, 1 - v.x * v.x)) * (0.62 + 0.38 * t);
    const edgeWave = 1 + 0.07 * Math.sin(v.z * 3 + wob[0]) * (t > 0.5 ? 1 : 0.3);
    const w = width * widJ * outline * edgeWave;
    const x = t * length * lenJ;
    let z = v.z * w;
    const thick = 0.1 * length * (0.35 + outline);
    let y = v.y * thick;
    // cup: edges rise, and the whole petal lifts towards the tip
    const side = v.z * (w / width);
    y += (v.y >= 0 ? 1 : 0.55) * 0.0;
    y += Math.pow(Math.abs(side), 2) * 0.38 * length * (0.3 + 0.7 * t);
    y += Math.pow(t, 2) * 0.16 * length;
    // a very slight twist and tip bend so no two petals match
    z += tipSide * Math.pow(t, 2) * width * 0.6;
    y += Math.sin(t * 5 + wob[1]) * 0.012 * length;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

type RingBuild = {
  group: THREE.Group;
  gem: THREE.Mesh;
  gemLight: THREE.PointLight;
  screen: THREE.Mesh;
  screenCanvas: HTMLCanvasElement;
  screenTexture: THREE.CanvasTexture;
  decorationGroup: THREE.Group;
  bandMaterial: THREE.MeshStandardMaterial;
  metalMaterial: THREE.MeshPhysicalMaterial;
  beadMaterial: THREE.MeshPhysicalMaterial;
  gemMaterial: THREE.MeshPhysicalMaterial;
  dispose(): void;
};

// A rounded pill patch wrapped onto the band's outer surface, its long axis
// following the circumference. Squircle-mapped grid so the outline is smooth.
function makePillPatch(radius: number, phiC: number, lenArc: number, height: number, lift: number) {
  const segU = 32;
  const segV = 10;
  const n = 3.2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= segV; j++) {
    for (let i = 0; i <= segU; i++) {
      let u = -1 + (2 * i) / segU;
      let v = -1 + (2 * j) / segV;
      const linf = Math.max(Math.abs(u), Math.abs(v));
      if (linf > 0) {
        const ln = Math.pow(Math.pow(Math.abs(u), n) + Math.pow(Math.abs(v), n), 1 / n);
        u *= linf / ln;
        v *= linf / ln;
      }
      const ang = phiC + (u * lenArc) / 2 / radius;
      const r = radius + lift;
      positions.push(Math.cos(ang) * r, Math.sin(ang) * r, (v * height) / 2);
      normals.push(Math.cos(ang), Math.sin(ang), 0);
      uvs.push((u + 1) / 2, (v + 1) / 2);
    }
  }
  const W = segU + 1;
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * W + i;
      index.push(a, a + 1, a + W, a + 1, a + W + 1, a + W);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  return geo;
}

function buildRing(opts: { decoration: Decoration; finish: Finish; gem: Gem }): RingBuild {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T) => {
    disposables.push(d);
    return d;
  };

  const group = new THREE.Group();

  // ---- band: same grey as the backdrop, matte, with visible fine grain ----
  const grain = track(makeGrainTexture());
  const grainAlbedo = track(makeGrainTexture(true));
  const bandMaterial = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(GREY).multiplyScalar(0.96),
      roughness: 0.92,
      metalness: 0,
      map: grainAlbedo,
      bumpMap: grain,
      bumpScale: 1.0,
      side: THREE.DoubleSide,
    }),
  );
  const hw = BAND_HALF_WIDTH;
  const ht = BAND_HALF_THICK;
  const rc = BAND_INNER + ht;
  const profile: THREE.Vector2[] = [];
  // chunky rounded profile with a domed outside and a comfort-fit inside
  const corner = 0.1;
  const steps = 10;
  const addArc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      profile.push(new THREE.Vector2(cx + Math.cos(a) * corner, cy + Math.sin(a) * corner));
    }
  };
  addArc(rc + ht - corner, -hw + corner, -Math.PI / 2, 0);
  addArc(rc + ht - corner, hw - corner, 0, Math.PI / 2);
  addArc(rc - ht + corner, hw - corner, Math.PI / 2, Math.PI);
  addArc(rc - ht + corner, -hw + corner, Math.PI, Math.PI * 1.5);
  profile.push(profile[0].clone());
  for (const p of profile) {
    const k = 1 - Math.pow(p.y / hw, 2);
    if (p.x < rc) p.x += 0.05 * k; // comfort fit
    else p.x += 0.03 * k; // slight dome on the outside
  }
  const bandGeo = track(new THREE.LatheGeometry(profile, 200));
  bandGeo.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(bandGeo, bandMaterial));

  // ---- screen: a small pill let into the outer surface, along the band ----
  const screenCanvas = makeDotsTexture() as HTMLCanvasElement;
  const screenTexture = track(new THREE.CanvasTexture(screenCanvas));
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.anisotropy = 8;
  const screenPhi = Math.PI / 2 - 1.15;
  const outerR = BAND_OUTER + 0.03; // dome crest
  const pillLen = 0.6 * hw * 2;
  const pillH = 0.17;
  const screenGeo = track(makePillPatch(outerR, screenPhi, pillLen, pillH, 0.004));
  const screenMaterial = track(
    new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: screenTexture,
      emissive: "#ffffff",
      emissiveMap: screenTexture,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.2,
      side: THREE.DoubleSide,
    }),
  );
  const screen = new THREE.Mesh(screenGeo, screenMaterial);
  group.add(screen);
  const bezelGeo = track(makePillPatch(outerR, screenPhi, pillLen + 0.05, pillH + 0.05, 0.002));
  const bezelMaterial = track(new THREE.MeshStandardMaterial({ color: "#1a1a1b", roughness: 0.3, metalness: 0.3, side: THREE.DoubleSide }));
  group.add(new THREE.Mesh(bezelGeo, bezelMaterial));

  // ---- decoration ----
  const brushed = track(makeBrushedTexture());
  const metalMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: FINISH_COLOR[opts.finish],
      metalness: 1,
      roughness: 0.48,
      roughnessMap: brushed,
      envMapIntensity: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  const beadMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(FINISH_COLOR[opts.finish]).lerp(new THREE.Color("#ffffff"), 0.35),
      metalness: 1,
      roughness: 0.22,
      envMapIntensity: 1.5,
    }),
  );
  const decorationGroup = new THREE.Group();
  group.add(decorationGroup);

  // pivot: rotating about Z by (phi - 90deg) swings local +Y to angle phi
  const place = (phi: number, lift = 0, axial = 0) => {
    const pivot = new THREE.Group();
    pivot.rotation.z = phi - Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.set(0, BAND_OUTER + 0.03 - 0.02 + lift, axial);
    pivot.add(holder);
    decorationGroup.add(pivot);
    return holder;
  };

  const buildFlower = (seed: number, scale: number, spin: number) => {
    const rand = seeded(seed);
    const flower = new THREE.Group();
    const petalCount = 5;
    for (let i = 0; i < petalCount; i++) {
      const length = (0.27 + rand() * 0.04) * scale;
      const width = (0.19 + rand() * 0.025) * scale;
      const geo = track(makePetalGeometry(rand, length, width));
      const petal = new THREE.Mesh(geo, metalMaterial);
      const holder = new THREE.Group();
      holder.rotation.y = spin + (i / petalCount) * Math.PI * 2 + (rand() - 0.5) * 0.18;
      holder.rotation.z = -(0.02 + rand() * 0.08);
      petal.position.x = 0.028 * scale;
      holder.add(petal);
      flower.add(holder);
    }
    const beadGeo = track(new THREE.SphereGeometry(0.036 * scale, 20, 14));
    const bead = new THREE.Mesh(beadGeo, beadMaterial);
    bead.position.y = 0.034 * scale;
    flower.add(bead);
    const tinyGeo = track(new THREE.SphereGeometry(0.0125 * scale, 10, 8));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + spin;
      const tiny = new THREE.Mesh(tinyGeo, beadMaterial);
      tiny.position.set(Math.cos(a) * 0.05 * scale, 0.02 * scale, Math.sin(a) * 0.05 * scale);
      flower.add(tiny);
    }
    return flower;
  };

  // gem: a round brilliant, table up, culet down into the band
  const gemProfile = [
    new THREE.Vector2(0.0001, -0.074),
    new THREE.Vector2(0.04, -0.048),
    new THREE.Vector2(0.082, -0.02),
    new THREE.Vector2(0.116, 0.0),
    new THREE.Vector2(0.119, 0.01),
    new THREE.Vector2(0.106, 0.03),
    new THREE.Vector2(0.084, 0.046),
    new THREE.Vector2(0.056, 0.058),
    new THREE.Vector2(0.0001, 0.058),
  ];
  const gemGeo = track(new THREE.LatheGeometry(gemProfile, 16));
  const gemColor = new THREE.Color(GEM_COLOR[opts.gem]);
  const gemMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: gemColor,
      emissive: gemColor,
      emissiveIntensity: 0.15,
      metalness: 0,
      roughness: 0.03,
      transmission: 0.85,
      thickness: 0.5,
      ior: 2.4,
      dispersion: 0.6,
      flatShading: true,
      envMapIntensity: 3.2,
      attenuationColor: gemColor,
      attenuationDistance: 0.7,
      specularIntensity: 1,
      specularColor: new THREE.Color("#ffffff"),
      clearcoat: 1,
      clearcoatRoughness: 0,
      side: THREE.DoubleSide,
    }),
  );
  const gem = new THREE.Mesh(gemGeo, gemMaterial);
  const gemLight = new THREE.PointLight(GEM_COLOR[opts.gem], 0.5, 1.4, 1.5);
  gem.add(gemLight);
  gemLight.position.set(0, 0.03, 0);

  const buildGemUnit = (withPronged: boolean) => {
    const unit = new THREE.Group();
    unit.add(gem);
    if (withPronged) {
      const prongGeo = track(new THREE.CapsuleGeometry(0.0125, 0.085, 4, 10));
      const tipGeo = track(new THREE.SphereGeometry(0.0185, 10, 8));
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        const arm = new THREE.Group();
        arm.rotation.y = a;
        const prong = new THREE.Mesh(prongGeo, metalMaterial);
        prong.position.set(0.115, 0.03, 0);
        prong.rotation.z = 0.38;
        const tip = new THREE.Mesh(tipGeo, beadMaterial);
        tip.position.set(0.098, 0.074, 0);
        arm.add(prong, tip);
        unit.add(arm);
      }
      const collarGeo = track(new THREE.TorusGeometry(0.118, 0.012, 8, 32));
      collarGeo.rotateX(Math.PI / 2);
      unit.add(new THREE.Mesh(collarGeo, metalMaterial));
    }
    return unit;
  };

  if (opts.decoration === "plain") {
    const holder = place(Math.PI / 2, -0.03);
    const unit = buildGemUnit(false);
    unit.scale.setScalar(1.4);
    holder.add(unit);
  } else {
    const centre = Math.PI / 2;
    const spread = 0.5; // radians either side of the gem
    // diagonal: left flower sits higher (axial -), right flower lower (axial +)
    const left = place(centre + spread, 0, -0.13);
    const right = place(centre - spread, 0, 0.13);
    left.add(buildFlower(11, 1.6, 0.3));
    right.add(buildFlower(37, 1.5, 1.1));
    const mid = place(centre, 0.0, 0);
    const unit = buildGemUnit(true);
    unit.scale.setScalar(1.65);
    unit.position.y = 0.02;
    mid.add(unit);
  }

  return {
    group,
    gem,
    gemLight,
    screen,
    screenCanvas,
    screenTexture,
    decorationGroup,
    bandMaterial,
    metalMaterial,
    beadMaterial,
    gemMaterial,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// An inline SVG turbulence tile, tinted to read as film grain.
const GRAIN_URI = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='2.4 0 0 0 -0.95  2.4 0 0 0 -0.95  2.4 0 0 0 -0.95  0 0 0 0 1'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)}")`;

export function AgentRing({ className }: AgentRingProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  // Refs read every frame. Later tasks write into these from the panel.
  const decorationRef = React.useRef<Decoration>("blooms");
  const finishRef = React.useRef<Finish>("silver");
  const gemRef = React.useRef<Gem>("aqua");
  const agentStateRef = React.useRef<AgentState>("idle");

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTexture = pmrem.fromScene(room, 0.03).texture;
    room.dispose();
    scene.environment = envTexture;
    scene.environmentIntensity = 0.6;

    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
    camera.position.set(0, 0.2, 7);
    camera.lookAt(0, 0, 0);

    const key = new THREE.DirectionalLight("#ffffff", 1.0);
    key.position.set(-2.5, 4, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#ffffff", 0.6);
    rim.position.set(3, 1, -2);
    scene.add(rim);

    let ring = buildRing({ decoration: decorationRef.current, finish: finishRef.current, gem: gemRef.current });
    const pose = new THREE.Group();
    pose.add(ring.group);
    scene.add(pose);
    const REST_Y = -0.42;
    const REST_X = 1.0;
    ring.group.rotation.set(0, 0, 0);
    pose.rotation.set(REST_X, REST_Y, 0, "YXZ");

    // Small object on the stage: outer diameter ~26% of the stage width (and at
    // most ~38% of its height), sitting in the upper part, lower part left empty.
    let baseY = 0;
    const frame = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const px = Math.min(0.26 * w, 0.38 * h) * 1.12;
      const distance = (BAND_OUTER * 2 * h) / (2 * Math.tan(vFov / 2) * px);
      camera.position.z = distance;
      camera.updateProjectionMatrix();
      const visibleH = 2 * distance * Math.tan(vFov / 2);
      baseY = (0.5 - 0.34) * visibleH;
    };
    frame();
    const resizeObserver = new ResizeObserver(frame);
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let raf = 0;
    let visible = true;
    const visibilityObserver = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    });
    visibilityObserver.observe(container);

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      const t = clock.getElapsedTime();
      // gentle idle sway about the rest pose
      const sway = reduceMotion ? 0 : 1;
      pose.rotation.y = REST_Y + Math.sin(t * 0.55) * 0.09 * sway;
      pose.rotation.x = REST_X + Math.sin(t * 0.4 + 1) * 0.035 * sway;
      pose.position.y = baseY + Math.sin(t * 0.7) * 0.015 * sway;

      // Task 2 drives glow and dots from agentStateRef; for now a faint steady glow
      void agentStateRef.current;
      ring.gemMaterial.emissiveIntensity = 0.22;
      ring.gemLight.intensity = 0.5;

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      ring.dispose();
      envTexture.dispose();
      pmrem.dispose();
      renderer.domElement.remove();
      renderer.forceContextLoss();
      renderer.dispose();
      ring = null as unknown as RingBuild;
    };
  }, []);

  return (
    <div
      className={cn("relative isolate h-full min-h-full w-full overflow-hidden", className)}
      style={{ backgroundColor: GREY }}
    >
      {/* film grain */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.5] mix-blend-overlay"
        style={{ backgroundImage: GRAIN_URI, backgroundSize: "256px 256px" }}
      />
      {/* soft vignette */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse at 50% 46%, rgba(255,255,255,0.07) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.22) 100%)" }}
      />
      {/* contact shadow */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[47%] h-[4%] w-[24%] -translate-x-1/2 rounded-[50%]"
        style={{ background: "radial-gradient(ellipse at center, rgba(40,40,40,0.5) 0%, rgba(40,40,40,0) 70%)", filter: "blur(6px)" }}
      />
      <div ref={containerRef} className="absolute inset-0" />
    </div>
  );
}
