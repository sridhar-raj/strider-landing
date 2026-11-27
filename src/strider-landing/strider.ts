import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// Strider: an eight-legged survey robot built from primitives, so every joint is its own node.
// Legs solve a hip yaw plus two-bone IK each frame, and step in two alternating tetrapod groups
// (L1 R2 L3 R4, then R1 L2 R3 L4), the gait real spiders use. Units are roughly decimetres.
// The same leg state feeds the telemetry panel, so the contact chart can't disagree with the feet.

const FEMUR = 1.1;
const TIBIA = 1.95;
const REACH = 2.6;
const HIP_Y = 0.62;
const STEP_TIME = 0.19;
const STEP_LIFT = 0.32;

// The accent: red trim, wiring and eyes on a white ceramic shell, after the reference render.
export const ACCENT = "#ff2b36";

type Leg = {
  name: string;
  hip: THREE.Vector3; // in body space
  rest: THREE.Vector3; // in root space, on the ground
  foot: THREE.Vector3; // planted, world space
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number; // step progress, -1 when planted
  group: 0 | 1;
  yaw: THREE.Group;
  femur: THREE.Group;
  knee: THREE.Group;
};

export type LegReading = { name: string; planted: boolean; yaw: number; femur: number; knee: number };

export type Strider = {
  root: THREE.Group;
  /** Move the root and let the legs follow; `moving` widens the stride lead. */
  update: (dt: number, moving: boolean) => void;
  /** Plant every foot under its rest pose, for teleports and the first frame. */
  plant: () => void;
  /** 0 solid → 1 glass shell with the internals showing. */
  setXray: (k: number) => void;
  /** 0 assembled → 1 shell plates lifted off. */
  setExplode: (k: number) => void;
  setVisor: (glow: number) => void;
  /** World-space anchors for the exploded-view callouts. */
  anchors: Record<"lidar" | "compute" | "battery" | "visor" | "leg", THREE.Object3D>;
  readings: () => LegReading[];
};

function buildMaterials() {
  return {
    // Glossy black ceramic: a dark object on the light studio floor, after the reference.
    shell: new THREE.MeshPhysicalMaterial({ color: "#16171a", roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true }),
    // Joints, struts and claw tips: brushed chrome.
    black: new THREE.MeshStandardMaterial({ color: "#cfd4db", roughness: 0.24, metalness: 1 }),
    graphite: new THREE.MeshStandardMaterial({ color: "#2a2c31", roughness: 0.5, metalness: 0.5 }),
    // The wiring wrapped round each femur.
    rope: new THREE.MeshPhysicalMaterial({ color: "#c3121c", roughness: 0.35, clearcoat: 0.6 }),
    gold: new THREE.MeshStandardMaterial({ color: "#9fb2c6", roughness: 0.25, metalness: 1 }),
    visor: new THREE.MeshPhysicalMaterial({ color: "#0b1418", roughness: 0.08, metalness: 0.2, clearcoat: 1 }),
    glow: new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ff2b36", emissiveIntensity: 2.2 }),
    // Panel seams read as thin red trim lines.
    seam: new THREE.MeshBasicMaterial({ color: "#d4141e", transparent: true }),
    // Inverted-hull ink line: near-white parts on pale paper need an outline to read.
    ink: new THREE.MeshBasicMaterial({ color: "#0c0c0e", side: THREE.BackSide, transparent: true }),
    cell: new THREE.MeshStandardMaterial({ color: "#3a3d44", roughness: 0.6, metalness: 0.3 }),
  };
}
type Mats = ReturnType<typeof buildMaterials>;

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, pos?: [number, number, number], scale?: [number, number, number]) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(...pos);
  if (scale) m.scale.set(...scale);
  return m;
}

// Wraps a shell mesh with a slightly larger back-faced copy, which reads as an ink outline.
function inked(m: THREE.Mesh, mats: Mats, grow = 0.022) {
  // A hairline, not a cartoon outline: just enough to separate the black shell from its shadow.
  grow *= 0.45;
  const hull = new THREE.Mesh(m.geometry, mats.ink);
  m.geometry.computeBoundingSphere();
  const r = m.geometry.boundingSphere!.radius;
  hull.scale.setScalar(1 + grow / r);
  hull.userData.hull = true;
  m.add(hull);
  return m;
}

// A thin seam ring hugging a scaled sphere, for the panel lines on the shell.
function seam(r: number, scale: [number, number, number], mat: THREE.Material, rotY = 0) {
  const ring = mesh(new THREE.TorusGeometry(r * 1.003, 0.006, 6, 96), mat);
  const holder = new THREE.Group();
  ring.rotation.y = Math.PI / 2 + rotY;
  holder.add(ring);
  holder.scale.set(...scale);
  return holder;
}

function buildLegParts(m: Mats, side: number) {
  const yaw = new THREE.Group();
  const femur = new THREE.Group();
  const knee = new THREE.Group();
  yaw.add(femur);
  femur.add(knee);
  knee.position.z = FEMUR;

  yaw.add(mesh(new RoundedBoxGeometry(0.2, 0.2, 0.22, 3, 0.05), m.black));

  const strut = mesh(new THREE.CylinderGeometry(0.07, 0.085, FEMUR, 14), m.black);
  strut.rotation.x = Math.PI / 2;
  strut.position.z = FEMUR / 2;
  femur.add(strut);
  const turns = 11;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= turns * 24; i++) {
    const t = i / (turns * 24);
    const a = t * turns * Math.PI * 2 * side;
    pts.push(new THREE.Vector3(Math.cos(a) * 0.1, Math.sin(a) * 0.1, FEMUR * (0.28 + t * 0.44)));
  }
  femur.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 24, 0.03, 6), m.rope));

  knee.add(mesh(new RoundedBoxGeometry(0.24, 0.26, 0.26, 3, 0.07), m.black));
  knee.add(inked(mesh(new RoundedBoxGeometry(0.17, 0.24, TIBIA * 0.68, 3, 0.06), m.shell, [0, 0.02, TIBIA * 0.38]), m, 0.02));
  knee.add(mesh(new RoundedBoxGeometry(0.19, 0.2, 0.16, 3, 0.05), m.black, [0, 0, TIBIA * 0.74]));
  const claw = mesh(new THREE.CylinderGeometry(0.075, 0.025, TIBIA * 0.26, 10), m.black);
  claw.rotation.x = Math.PI / 2;
  claw.position.z = TIBIA * 0.87;
  knee.add(claw);

  return { yaw, femur, knee };
}

export function createStrider(): Strider {
  const m = buildMaterials();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // --- internals: hidden under the shell until X-ray or Explode shows them
  const internals = new THREE.Group();
  body.add(internals);
  const lidar = new THREE.Group();
  lidar.position.set(0, 0.74, 0.02);
  lidar.add(mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.16, 32), m.graphite));
  const lidarHead = new THREE.Group();
  lidarHead.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 32), m.black, [0, 0.12, 0]));
  lidarHead.add(mesh(new THREE.BoxGeometry(0.05, 0.035, 0.012), m.glow, [0, 0.12, 0.152]));
  lidar.add(lidarHead);
  internals.add(lidar);

  const compute = new THREE.Group();
  compute.position.set(0, 0.6, 0.05);
  compute.add(mesh(new THREE.BoxGeometry(0.72, 0.035, 0.78), m.graphite));
  for (const [x, z, s] of [[-0.16, -0.12, 0.2], [0.16, -0.12, 0.14], [0, 0.2, 0.24]] as const) {
    compute.add(mesh(new THREE.BoxGeometry(s, 0.04, s), m.black, [x, 0.035, z]));
  }
  compute.add(mesh(new THREE.BoxGeometry(0.5, 0.012, 0.012), m.glow, [0, 0.03, 0.36]));
  internals.add(compute);

  const battery = new THREE.Group();
  battery.position.set(0, 0.78, -1.02);
  for (let i = 0; i < 4; i++) battery.add(mesh(new RoundedBoxGeometry(0.2, 0.42, 0.9, 2, 0.04), m.cell, [-0.33 + i * 0.22, 0, 0]));
  battery.add(mesh(new THREE.BoxGeometry(0.9, 0.014, 0.05), m.glow, [0, 0.22, 0.38]));
  internals.add(battery);

  // --- shell
  const abdomen = new THREE.Group();
  abdomen.position.set(0, 0.8, -1.02);
  abdomen.scale.setScalar(0.82);
  abdomen.add(inked(mesh(new THREE.SphereGeometry(0.8, 64, 48), m.shell, [0, 0, 0], [1, 0.82, 1.12]), m));
  abdomen.add(seam(0.8, [1, 0.82, 1.12], m.seam));
  abdomen.add(seam(0.8, [1, 0.82, 1.12], m.seam, Math.PI / 2));
  body.add(abdomen);
  // The hitch between abdomen and thorax stays with the chassis.
  body.add(mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.32, 16), m.black, [0, 0.66, -0.4]).rotateX(Math.PI / 2));

  body.add(mesh(new THREE.CylinderGeometry(0.58, 0.5, 0.22, 32), m.graphite, [0, 0.5, 0.02], [1, 1, 1.18]));
  const dome = new THREE.Group();
  dome.position.set(0, 0.58, 0.02);
  // No ink hull here: the dome is open underneath, so a back-faced copy would read as a black lining.
  dome.add(mesh(new THREE.SphereGeometry(0.62, 64, 40, 0, Math.PI * 2, 0, Math.PI / 2), m.shell, [0, 0, 0], [1, 0.7, 1.12]));
  dome.add(seam(0.62, [1, 0.7, 1.12], m.seam));
  body.add(dome);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    body.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), m.gold, [Math.sin(a) * 0.6, 0.6, 0.02 + Math.cos(a) * 0.68]));
  }

  const head = new THREE.Group();
  head.position.set(0, 0.55, 0.82);
  head.add(inked(mesh(new RoundedBoxGeometry(0.62, 0.36, 0.48, 4, 0.14), m.shell, [0, 0.06, 0]), m, 0.03));
  head.add(mesh(new RoundedBoxGeometry(0.52, 0.26, 0.2, 4, 0.09), m.visor, [0, -0.06, 0.2]));
  // A cluster of red eyes on the visor, two rows, the larger pair low and central.
  for (const [x, y, r] of [[-0.15, 0.01, 0.026], [-0.05, 0.03, 0.03], [0.05, 0.03, 0.03], [0.15, 0.01, 0.026], [-0.09, -0.08, 0.04], [0.09, -0.08, 0.04]] as const) {
    head.add(mesh(new THREE.SphereGeometry(r, 16, 12), m.glow, [x, y - 0.04, 0.3]));
  }
  for (const s of [-1, 1]) {
    const pts = [
      new THREE.Vector3(s * 0.2, -0.1, 0.12),
      new THREE.Vector3(s * 0.26, -0.24, 0.34),
      new THREE.Vector3(s * 0.2, -0.42, 0.5),
      new THREE.Vector3(s * 0.12, -0.5, 0.52),
    ];
    head.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.022, 8), m.gold));
  }
  body.add(head);

  // --- legs. Side +1 is the robot's left (+x); k runs front to back.
  const SPREAD = [38, 72, 106, 142].map((d) => (d * Math.PI) / 180);
  const legs: Leg[] = [];
  for (const side of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const parts = buildLegParts(m, side);
      const hip = new THREE.Vector3(side * 0.46, HIP_Y, 0.38 - k * 0.24);
      parts.yaw.position.copy(hip);
      body.add(parts.yaw);
      const a = SPREAD[k];
      legs.push({
        name: `${side > 0 ? "L" : "R"}${k + 1}`,
        hip,
        rest: new THREE.Vector3(side * REACH * Math.sin(a), 0, REACH * Math.cos(a) * 0.95 - 0.05),
        foot: new THREE.Vector3(),
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        t: -1,
        group: (k % 2 === 0) === side > 0 ? 0 : 1,
        ...parts,
      });
    }
  }
  root.traverse((c) => {
    if ((c as THREE.Mesh).isMesh && !c.userData.hull) c.castShadow = true;
  });

  let active: 0 | 1 = 0;
  let clock = 0;
  let explode = 0;
  const tmp = new THREE.Vector3();
  const local = new THREE.Vector3();

  const desired = (leg: Leg, lead: number) => {
    tmp.copy(leg.rest);
    tmp.z += lead;
    return root.localToWorld(tmp.clone());
  };

  function solve(leg: Leg) {
    local.copy(leg.foot);
    body.worldToLocal(local);
    const dx = local.x - leg.hip.x;
    const dz = local.z - leg.hip.z;
    const dy = local.y - leg.hip.y;
    leg.yaw.rotation.y = Math.atan2(dx, dz);
    const d = Math.hypot(dx, dz);
    const L = Math.min(Math.max(Math.hypot(d, dy), Math.abs(FEMUR - TIBIA) + 0.01), FEMUR + TIBIA - 0.01);
    const theta = Math.atan2(dy, d);
    const alpha = Math.acos((FEMUR * FEMUR + L * L - TIBIA * TIBIA) / (2 * FEMUR * L));
    const beta = Math.acos((FEMUR * FEMUR + TIBIA * TIBIA - L * L) / (2 * FEMUR * TIBIA));
    leg.femur.rotation.x = -(theta + alpha); // knee up
    leg.knee.rotation.x = Math.PI - beta;
  }

  function plant() {
    root.updateMatrixWorld(true);
    for (const leg of legs) {
      leg.foot.copy(desired(leg, 0));
      leg.t = -1;
    }
  }

  function update(dt: number, moving: boolean) {
    clock += dt;
    body.position.y = moving ? Math.abs(Math.sin(clock * 9)) * 0.035 : Math.sin(clock * 1.6) * 0.012;
    body.rotation.z = moving ? Math.sin(clock * 9) * 0.015 : 0;
    lidarHead.rotation.y += dt * 9;
    root.updateMatrixWorld(true);

    const lead = moving ? 0.32 : 0;
    const threshold = moving ? 0.3 : 0.05;
    const group = legs.filter((l) => l.group === active);
    if (group.every((l) => l.t < 0)) {
      const due = group.filter((l) => l.foot.distanceTo(desired(l, lead)) > threshold);
      if (due.length) {
        for (const l of due) {
          l.from.copy(l.foot);
          l.to.copy(desired(l, lead));
          l.t = 0;
        }
      } else {
        active = active === 0 ? 1 : 0;
      }
    }
    for (const l of legs) {
      if (l.t < 0) continue;
      l.t = Math.min(1, l.t + dt / STEP_TIME);
      const e = l.t * l.t * (3 - 2 * l.t);
      l.foot.lerpVectors(l.from, l.to, e);
      l.foot.y = Math.sin(Math.PI * l.t) * STEP_LIFT;
      if (l.t >= 1) {
        l.foot.y = 0;
        l.t = -1;
        if (legs.filter((x) => x.group === active).every((x) => x.t < 0)) active = active === 0 ? 1 : 0;
      }
    }
    body.updateMatrixWorld(true);
    for (const l of legs) solve(l);
  }

  // Shell plates lift straight up and apart; the internals rise a little so each layer separates.
  function setExplode(k: number) {
    explode = k;
    const e = k * k * (3 - 2 * k);
    dome.position.set(0, 0.58 + e * 1.1, 0.02);
    abdomen.position.set(0, 0.8 + e * 0.95, -1.02 - e * 0.3);
    head.position.set(0, 0.55 + e * 0.35, 0.82 + e * 0.6);
    lidar.position.y = 0.74 + e * 0.55;
    compute.position.y = 0.6 + e * 0.3;
    battery.position.y = 0.78 + e * 0.35;
    internals.visible = e > 0.001 || m.shell.opacity < 0.99;
  }

  function setXray(k: number) {
    const e = k * k * (3 - 2 * k);
    m.shell.opacity = 1 - e * 0.86;
    m.shell.depthWrite = e < 0.5;
    m.seam.opacity = 1 - e * 0.7;
    m.ink.color.lerpColors(new THREE.Color("#0c0c0e"), new THREE.Color(ACCENT), e);
    m.ink.opacity = 1 - e * 0.65;
    internals.visible = e > 0.001 || explode > 0.001;
  }

  return {
    root,
    update,
    plant,
    setXray,
    setExplode,
    setVisor: (g) => {
      m.glow.emissiveIntensity = g;
    },
    anchors: { lidar, compute, battery, visor: head, leg: legs[0].knee },
    readings: () =>
      legs.map((l) => ({
        name: l.name,
        planted: l.t < 0,
        yaw: l.yaw.rotation.y,
        femur: -l.femur.rotation.x,
        knee: l.knee.rotation.x,
      })),
  };
}

// ------------------------------------------------------------------ the stage

/** Plan pixels to world units: the 1600×900 drawing becomes a ~26 × 15 unit floor. */
export const PLAN_SCALE = 1 / 61;

const FLOOR_VERT = /* glsl */ `
varying vec2 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// A transparent floor: a fine drafting grid, the faint plan, and the as-built clipped by the reveal mask.
// Colours stay in sRGB end to end so the floor matches the CSS paper around it.
const FLOOR_FRAG = /* glsl */ `
uniform sampler2D uPlan;
uniform sampler2D uArt;
uniform sampler2D uMask;
uniform vec2 uSize;
uniform vec3 uPaper;
uniform vec3 uCam;
uniform float uClear; // share of the canvas width where the floor fades out under copy: + from the left, - from the right
uniform float uWidth; // canvas width in device pixels
varying vec2 vWorld;

float gridLine(vec2 p, float step) {
  vec2 g = abs(fract(p / step - 0.5) - 0.5) / fwidth(p / step);
  return 1.0 - min(min(g.x, g.y), 1.0);
}

void main() {
  vec2 uv = vWorld / uSize + 0.5;
  vec3 col = uPaper;
  float a = gridLine(vWorld, ${(20 * PLAN_SCALE).toFixed(5)}) * 0.05;
  col = mix(col, vec3(0.1), a);
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
    vec4 plan = texture2D(uPlan, uv);
    col = mix(col, plan.rgb / max(plan.a, 1e-4), plan.a);
    a = max(a, plan.a);
    vec4 art = texture2D(uArt, uv);
    float m = texture2D(uMask, uv).a;
    col = mix(col, art.rgb / max(art.a, 1e-4), art.a * m);
    a = max(a, art.a * m);
  }
  // The floor itself is transparent: only its lines draw, so the page (and the lettering on it)
  // shows through. Lines fade with distance so low camera angles fall away into the page.
  float d = length(vWorld - uCam.xz);
  a *= 1.0 - smoothstep(12.0, 26.0, d);
  // Only the floor fades under the copy column; the robot is drawn by its own materials and stays crisp.
  float sx = gl_FragCoord.x / max(uWidth, 1.0);
  float clear = abs(uClear);
  a *= smoothstep(clear, clear + 0.14, uClear < 0.0 ? 1.0 - sx : sx);
  gl_FragColor = vec4(col, a);
}`;

export function createStage(canvas: HTMLCanvasElement, plan: HTMLCanvasElement, art: HTMLCanvasElement, mask: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.9;

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);

  const key = new THREE.DirectionalLight("#ffffff", 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 });
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  scene.add(key, key.target);
  scene.add(new THREE.HemisphereLight("#ffffff", "#bdbdbd", 0.7));

  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.flipY = false;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  const planTex = tex(plan);
  const artTex = tex(art);
  const maskTex = tex(mask);
  const size = new THREE.Vector2(1600 * PLAN_SCALE, 900 * PLAN_SCALE);
  const floorMat = new THREE.ShaderMaterial({
    vertexShader: FLOOR_VERT,
    fragmentShader: FLOOR_FRAG,
    uniforms: {
      uPlan: { value: planTex },
      uArt: { value: artTex },
      uMask: { value: maskTex },
      uSize: { value: size },
      uPaper: { value: new THREE.Color().setStyle("#ececec", THREE.LinearSRGBColorSpace) },
      uCam: { value: new THREE.Vector3() },
      uClear: { value: 0 },
      uWidth: { value: 1 },
    },
  });
  floorMat.toneMapped = false;
  floorMat.transparent = true;
  floorMat.depthWrite = false;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Shadows land on their own catcher, nudged forward so it never z-fights the paper.
  const catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.ShadowMaterial({ color: "#000000", opacity: 0.2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  scene.add(catcher);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.988, 1, 128),
    new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);

  // The LiDAR sweep: a wedge of light that turns with the sensor head and fades along its trailing edge.
  const sweepCanvas = document.createElement("canvas");
  sweepCanvas.width = sweepCanvas.height = 256;
  const sc = sweepCanvas.getContext("2d")!;
  const cone = sc.createConicGradient(0, 128, 128);
  cone.addColorStop(0, "rgba(255,43,54,0.7)");
  cone.addColorStop(0.16, "rgba(255,43,54,0)");
  cone.addColorStop(1, "rgba(255,43,54,0)");
  sc.fillStyle = cone;
  sc.beginPath();
  sc.arc(128, 128, 128, 0, Math.PI * 2);
  sc.fill();
  const radial = sc.createRadialGradient(128, 128, 20, 128, 128, 128);
  radial.addColorStop(0, "rgba(0,0,0,0)");
  radial.addColorStop(0.75, "rgba(0,0,0,0)");
  radial.addColorStop(1, "rgba(0,0,0,1)");
  sc.globalCompositeOperation = "destination-out";
  sc.fillStyle = radial;
  sc.fillRect(0, 0, 256, 256);
  const sweepTex = new THREE.CanvasTexture(sweepCanvas);
  sweepTex.colorSpace = THREE.SRGBColorSpace;
  const sweep = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 64),
    new THREE.MeshBasicMaterial({ map: sweepTex, transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  sweep.rotation.x = -Math.PI / 2;
  scene.add(sweep);

  const followKey = (p: THREE.Vector3) => {
    key.position.set(p.x - 6, 16, p.z - 4);
    key.target.position.copy(p);
  };

  return {
    renderer,
    scene,
    camera,
    ring,
    sweep,
    floorMat,
    followKey,
    textures: { plan: planTex, art: artTex, mask: maskTex },
    dispose: () => {
      env.dispose();
      pmrem.dispose();
      for (const t of [planTex, artTex, maskTex, sweepTex]) t.dispose();
      renderer.dispose();
    },
  };
}
