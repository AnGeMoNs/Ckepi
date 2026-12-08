import * as THREE from "three";

import { WORLDS, type WorldId } from "../../../data/threeWorlds";

/**
 * The 3D bench for the length of the day: three cardboard globes (Earth, Moon, Mars) on a
 * turntable, each spinning at its own solar day against the same Earth clock. The other
 * parameters of the Learn workshop use the isometric Anatomy figures (public/figures). Every
 * number that moves the scene comes from `BenchData` (NSSDCA); the scene only scales time.
 */

export interface BenchData {
  solarDayH: Record<WorldId, number>;
  obliquityDeg: Record<WorldId, number>;
}

export interface ChipPoint {
  x: number;
  y: number;
}

export interface BenchFrame {
  /** Where each world's label sits on the stage, in CSS pixels; null when out of view. */
  chips: Record<WorldId, ChipPoint | null>;
  /** Days elapsed on each world while the clock runs; null when idle. */
  live: Record<WorldId, number | null>;
  /** Hours on the shared Earth clock while it runs. */
  clockH: number | null;
}

export interface BenchOptions {
  host: HTMLElement;
  data: BenchData;
  selected: WorldId;
  reduceMotion: boolean;
  onFrame: (frame: BenchFrame) => void;
}

export interface BenchHandle {
  run: () => void;
  spin: () => void;
  reset: () => void;
  nudge: (yaw: number, pitch: number) => void;
  setSelected: (world: WorldId) => void;
  dispose: () => void;
}

/**
 * Colours of the models: the brand kit «sal · cobre · azufre» (tailwind.config.ts) plus the
 * planet tones of the cardboard art. WebGL needs numbers, so they are listed here once.
 */
const C = {
  ink: 0x183a3a,
  salt: 0xfff2d7,
  copper: 0xe8a080,
  sulfur: 0xe4ed83,
  table: 0x22504d,
  rust: 0xb4532f,
  rustDark: 0x6e2f1f,
  sea: 0x2c6f86,
  land: 0xd6ae68,
  moon: 0xc8c2ae,
  moonDark: 0x88826f,
} as const;

const SPOT: Record<WorldId, THREE.Vector3> = {
  earth: new THREE.Vector3(-2.75, 0, 0.45),
  moon: new THREE.Vector3(0, 0, -0.4),
  mars: new THREE.Vector3(2.75, 0, 0.45),
};
const CAP: Record<WorldId, number> = { earth: C.sea, moon: C.moon, mars: C.rust };
/** Height of the pedestal tops, where every experiment stands. */
const TOP = 0.4;
const PITCH_MIN = 0.04;
const PITCH_MAX = 0.8;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

function byWorld<T>(make: (world: WorldId) => T): Record<WorldId, T> {
  return { earth: make("earth"), moon: make("moon"), mars: make("mars") };
}

function paper(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.03, ...extra });
}

type Shadow = "cast" | "receive" | "both" | "none";

function put(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, shadow: Shadow = "cast") {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow === "cast" || shadow === "both";
  mesh.receiveShadow = shadow === "receive" || shadow === "both";
  parent.add(mesh);
  return mesh;
}

function anchorAt(parent: THREE.Object3D, x: number, y: number, z: number) {
  const anchor = new THREE.Object3D();
  anchor.position.set(x, y, z);
  parent.add(anchor);
  return anchor;
}

type Painter = (n: THREE.Vector3) => number;

const wobble = (n: THREE.Vector3, seed: number) =>
  Math.sin(n.x * 4.3 + seed) * Math.cos(n.y * 3.1 - seed * 0.7) + 0.6 * Math.sin(n.z * 5.7 + n.x * 2.3 + seed * 1.9);

/** Papercraft planets: each facet takes one colour. */
const PAINT: Record<WorldId, Painter> = {
  earth: (n) => (Math.abs(n.y) > 0.86 ? C.salt : wobble(n, 1.3) > 0.2 ? C.land : C.sea),
  moon: (n) => (wobble(n, 4.1) > 0.45 ? C.moonDark : C.moon),
  mars: (n) => (n.y > 0.9 ? C.salt : wobble(n, 2.6) > 0.5 ? C.rustDark : C.rust),
};

function facetedPlanet(radius: number, paint: Painter) {
  const geometry = new THREE.IcosahedronGeometry(radius, 2);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    color.setHex(paint(a.add(b).add(c).normalize()));
    for (let k = 0; k < 3; k += 1) color.toArray(colors, (i + k) * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 }));
  mesh.castShadow = true;
  return mesh;
}

interface BenchContext {
  data: BenchData;
  reduceMotion: boolean;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  rim: THREE.DirectionalLight;
}

interface Experiment {
  group: THREE.Group;
  anchors: Record<WorldId, THREE.Object3D>;
  /** Camera tilt that shows this experiment best, radians above the horizon. */
  pitch: number;
  run: () => void;
  update: (dt: number, now: number) => void;
  live: (world: WorldId) => number | null;
  clock?: () => number | null;
  dispose?: () => void;
}

/* ─────────────────────────────── Length of the day ─────────────────────────────── */

function dayBench({ data, reduceMotion, sun, hemi, rim }: BenchContext): Experiment {
  // One lamp from the left, little fill light: each globe shows its day half and its night half.
  sun.position.set(-9, 2.6, 3);
  sun.intensity = 2.6;
  hemi.intensity = 0.22;
  rim.intensity = 0.15;
  const group = new THREE.Group();
  const R = 0.62;
  const centreY = TOP + 1.2;
  const NOON = -Math.PI / 2;
  const SEGMENTS = 72;
  const longest = Math.max(...WORLDS.map((w) => data.solarDayH[w]));

  const standGeo = new THREE.CylinderGeometry(0.04, 0.06, centreY - R - TOP + 0.05, 8);
  const axisGeo = new THREE.CylinderGeometry(0.015, 0.015, R * 2 + 0.5, 6);
  const pinGeo = new THREE.ConeGeometry(0.06, 0.2, 10);
  const ringGeo = new THREE.RingGeometry(0.7, 0.8, SEGMENTS, 1, -Math.PI / 2, Math.PI * 2);
  const standMat = paper(C.ink);
  const axisMat = paper(C.salt);
  const pinMat = new THREE.MeshStandardMaterial({ color: C.sulfur, emissive: C.sulfur, emissiveIntensity: 0.6 });
  const trackMat = new THREE.MeshBasicMaterial({ color: C.salt, transparent: true, opacity: 0.2, side: THREE.DoubleSide });
  const fillMat = new THREE.MeshBasicMaterial({ color: C.sulfur, side: THREE.DoubleSide });

  const spins = {} as Record<WorldId, THREE.Group>;
  const fills = {} as Record<WorldId, THREE.BufferGeometry>;
  const anchors = {} as Record<WorldId, THREE.Object3D>;
  for (const w of WORLDS) {
    const p = SPOT[w];
    put(group, standGeo, standMat, p.x, TOP + (centreY - R - TOP + 0.05) / 2, p.z);
    const tilt = new THREE.Group();
    tilt.position.set(p.x, centreY, p.z);
    tilt.rotation.z = -THREE.MathUtils.degToRad(data.obliquityDeg[w]);
    put(tilt, axisGeo, axisMat);
    const spin = new THREE.Group();
    spin.rotation.y = NOON;
    spin.add(facetedPlanet(R, PAINT[w]));
    const pin = put(spin, pinGeo, pinMat, 0, 0, R + 0.06);
    pin.rotation.x = Math.PI / 2;
    tilt.add(spin);
    group.add(tilt);
    spins[w] = spin;

    const track = put(group, ringGeo, trackMat, p.x, TOP + 0.012, p.z, "none");
    track.rotation.x = -Math.PI / 2;
    const fillGeo = ringGeo.clone();
    fillGeo.setDrawRange(0, 0);
    const fill = put(group, fillGeo, fillMat, p.x, TOP + 0.014, p.z, "none");
    fill.rotation.x = -Math.PI / 2;
    fills[w] = fillGeo;
    anchors[w] = anchorAt(group, p.x, centreY + R + 0.6, p.z);
  }

  // The clock: 24 h first (Earth turns once, Mars almost), then on to one whole lunar day.
  const FIRST_S = 4.2;
  const HOLD_S = 0.6;
  const SECOND_S = 7;
  const hoursAt = (t: number) => {
    if (t < FIRST_S) return (24 * t) / FIRST_S;
    if (t < FIRST_S + HOLD_S) return 24;
    return 24 + (longest - 24) * easeInOut(clamp((t - FIRST_S - HOLD_S) / SECOND_S, 0, 1));
  };
  const END = FIRST_S + HOLD_S + SECOND_S;

  let hours = 0;
  let started = -1;
  let now = 0;
  const paint = () => {
    for (const w of WORLDS) {
      const days = hours / data.solarDayH[w];
      spins[w].rotation.y = NOON + 2 * Math.PI * days;
      fills[w].setDrawRange(0, Math.round(clamp(days, 0, 1) * SEGMENTS) * 6);
    }
  };

  return {
    group,
    anchors,
    pitch: 0.3,
    run: () => {
      started = now;
      hours = 0;
      if (reduceMotion) hours = 24;
      paint();
    },
    update: (_dt, time) => {
      now = time;
      if (started < 0 || reduceMotion) return;
      hours = hoursAt(Math.min(time - started, END));
      paint();
    },
    live: (w) => (started >= 0 && !reduceMotion && now - started <= END + 1.5 ? hours / data.solarDayH[w] : null),
    clock: () => (started >= 0 && !reduceMotion && now - started <= END + 1.5 ? hours : null),
  };
}

function disposeTree(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((node) => {
    if (node instanceof THREE.Sprite) {
      // Sprites share one geometry inside three.js: only their material is ours.
      materials.add(node.material);
    } else if (node instanceof THREE.Mesh || node instanceof THREE.Points) {
      geometries.add(node.geometry);
      const material: THREE.Material | THREE.Material[] = node.material;
      for (const m of Array.isArray(material) ? material : [material]) materials.add(m);
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

/** Builds the bench inside `host`. Throws when the browser has no WebGL (the caller shows the flat version). */
export function createBench({ host, data, selected, reduceMotion, onFrame }: BenchOptions): BenchHandle {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.className = "block h-full w-full";
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const target = new THREE.Vector3();

  const hemi = new THREE.HemisphereLight(C.salt, C.ink, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2);
  sun.position.set(-4.5, 8, 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6.5;
  sun.shadow.camera.right = 6.5;
  sun.shadow.camera.top = 6.5;
  sun.shadow.camera.bottom = -6.5;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  sun.target.position.set(0, 1, 0);
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(C.copper, 0.7);
  rim.position.set(2, 4, -7);
  scene.add(rim);

  // The turntable: a cardboard disc with three layered pedestals.
  const table = new THREE.Group();
  scene.add(table);
  const groundGeo = new THREE.CylinderGeometry(5.3, 5.5, 0.14, 20);
  put(table, groundGeo, paper(C.table, { roughness: 1 }), 0, -0.07, 0, "receive");
  const baseGeo = new THREE.CylinderGeometry(1.02, 1.08, 0.18, 10);
  const midGeo = new THREE.CylinderGeometry(0.96, 0.98, 0.14, 10);
  const capGeo = new THREE.CylinderGeometry(0.9, 0.92, 0.08, 10);
  const baseMat = paper(C.ink);
  const midMat = paper(C.salt);
  const ringGeo = new THREE.TorusGeometry(1.17, 0.035, 8, 48);
  const ringMat = new THREE.MeshBasicMaterial({ color: C.copper, transparent: true, opacity: 0.85 });
  const rings = {} as Record<WorldId, THREE.Mesh>;
  for (const w of WORLDS) {
    const p = SPOT[w];
    put(table, baseGeo, baseMat, p.x, 0.09, p.z, "both");
    put(table, midGeo, midMat, p.x, 0.25, p.z, "both");
    put(table, capGeo, paper(CAP[w]), p.x, 0.36, p.z, "both");
    const ring = put(table, ringGeo, ringMat, p.x, 0.05, p.z, "none");
    ring.rotation.x = Math.PI / 2;
    ring.visible = w === selected;
    rings[w] = ring;
  }

  const experiment = dayBench({ data, reduceMotion, sun, hemi, rim });
  table.add(experiment.group);

  // Camera rig: the table turns (yaw), the camera tilts (pitch).
  let userYaw = 0;
  let userPitch = experiment.pitch;
  let yaw = 0;
  let pitch = userPitch;
  let swayAmp = 0;
  let swayPhase = 0;
  let idle = 0;
  let turnFrom = 0;
  let turnTo = 0;
  let turnT = 1;
  let turnS = 2.6;
  let distance = 12;

  // Frame the experiment: from the table up to its labels, with room for the labels themselves.
  const topY = Math.max(...WORLDS.map((w) => experiment.anchors[w].position.y));
  target.y = topY / 2 - 0.05;
  const halfHeight = (topY / 2 + 0.55) * 1.14;
  const fit = () => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    distance = Math.max(4.4 / (tanHalf * camera.aspect), halfHeight / tanHalf) + 1;
    camera.updateProjectionMatrix();
  };
  fit();

  let drag: { id: number; x: number; y: number; mouse: boolean } | null = null;
  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, mouse: event.pointerType === "mouse" };
    host.setPointerCapture(event.pointerId);
    turnT = 1;
    idle = 0;
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    userYaw += (event.clientX - drag.x) * 0.009;
    if (drag.mouse) userPitch = clamp(userPitch + (event.clientY - drag.y) * 0.004, PITCH_MIN, PITCH_MAX);
    drag.x = event.clientX;
    drag.y = event.clientY;
    idle = 0;
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
  };
  host.addEventListener("pointerdown", onDown);
  host.addEventListener("pointermove", onMove);
  host.addEventListener("pointerup", onUp);
  host.addEventListener("pointercancel", onUp);

  const chips = byWorld<ChipPoint | null>(() => null);
  const live = byWorld<number | null>(() => null);
  const point = new THREE.Vector3();
  // Frame time from performance.now (THREE.Clock is deprecated in r187).
  let last = performance.now();
  let elapsed = 0;

  const tick = () => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    elapsed += dt;
    idle += dt;
    if (turnT < 1) {
      turnT = Math.min(1, turnT + dt / turnS);
      userYaw = turnFrom + (turnTo - turnFrom) * easeInOut(turnT);
      idle = 0;
    }
    // When nobody touches it, the table sways a little so it reads as an object, not a picture.
    swayAmp = damp(swayAmp, !reduceMotion && !drag && idle > 2.5 ? 0.2 : 0, 1.5, dt);
    swayPhase += dt * 0.45;
    const rate = reduceMotion ? 40 : 9;
    yaw = damp(yaw, userYaw + swayAmp * Math.sin(swayPhase), rate, dt);
    pitch = damp(pitch, userPitch, rate, dt);
    table.rotation.y = yaw;
    camera.position.set(0, target.y + Math.sin(pitch) * distance, Math.cos(pitch) * distance);
    camera.lookAt(target);

    experiment.update(dt, elapsed);
    ringMat.opacity = reduceMotion ? 0.85 : 0.6 + 0.3 * Math.sin(elapsed * 2.4);
    renderer.render(scene, camera);

    const width = host.clientWidth;
    const height = host.clientHeight;
    for (const w of WORLDS) {
      experiment.anchors[w].getWorldPosition(point);
      point.project(camera);
      chips[w] = point.z < 1 ? { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height } : null;
      live[w] = experiment.live(w);
    }
    onFrame({ chips, live, clockH: experiment.clock?.() ?? null });
  };

  // Draw only while the bench is on screen.
  let looping = false;
  const setLoop = (on: boolean) => {
    if (on === looping) return;
    looping = on;
    if (on) last = performance.now();
    renderer.setAnimationLoop(on ? tick : null);
  };
  const visibility =
    typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => setLoop(entries.some((e) => e.isIntersecting)));
  if (visibility) visibility.observe(host);
  else setLoop(true);
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
  resize?.observe(host);

  const turnTowards = (to: number, seconds: number) => {
    if (reduceMotion) {
      userYaw = to;
      return;
    }
    turnFrom = userYaw;
    turnTo = to;
    turnS = seconds;
    turnT = 0;
  };

  return {
    run: () => experiment.run(),
    spin: () => turnTowards(userYaw + Math.PI * 2, 2.6),
    reset: () => {
      userPitch = experiment.pitch;
      turnTowards(Math.round(userYaw / (Math.PI * 2)) * Math.PI * 2, 1);
    },
    nudge: (yawStep, pitchStep) => {
      turnT = 1;
      userYaw += yawStep;
      userPitch = clamp(userPitch + pitchStep, PITCH_MIN, PITCH_MAX);
      idle = 0;
    },
    setSelected: (world) => {
      for (const w of WORLDS) rings[w].visible = w === world;
    },
    dispose: () => {
      setLoop(false);
      visibility?.disconnect();
      resize?.disconnect();
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerup", onUp);
      host.removeEventListener("pointercancel", onUp);
      experiment.dispose?.();
      disposeTree(scene);
      renderer.dispose();
      canvas.remove();
    },
  };
}
