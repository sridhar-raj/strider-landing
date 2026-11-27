"use client";

import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from "framer-motion";
import * as THREE from "three";

import LabelSlideButton from "./components/label-slide-button";
import RollingLetters from "./components/rolling-letters";
import ScanGridButton from "./components/scan-grid-button";
import TextColourSweep from "./components/text-colour-sweep";
import { geistMono, silkscreen, switzer } from "./fonts";
import {
  ROUTE,
  STOPS as ROOM_STOPS,
  STOP_ROOM,
  VIEW,
  drawArt,
  drawPlan,
  type Pt,
} from "./plan";
import { ACCENT, PLAN_SCALE, createStage, createStrider } from "./strider";

import "./landing.css";

// Strider's landing page, with one robot from top to bottom. A single 3D stage is pinned behind the
// whole page; the robot keeps walking the plan while every section scrolls over it. Each section is a
// stop: where the robot sits on screen, where the camera is, and how far it's opened up. The scroll
// position picks a blend of stops, and the stage eases toward it, so it is the one input that moves
// everything (the teardown skill's rule) and still settles like a real camera. The robot reacts to
// you anywhere on the page: hover it and it stops, turns to face you and its eyes flare; click it and
// it hops and fires a scan ring. The page scrolls inside the section, so the studio's fixed post frame
// doesn't change.

type Stop = {
  shift: number; // where the robot sits across the screen: -0.5 left edge … 0.5 right edge. The stops
  // group into runs that share a side, so the robot crosses only a few times down the page, and the
  // copy always takes the other half.
  az: number; // camera azimuth around the robot, radians (added to its heading)
  el: number; // camera elevation, radians
  dist: number;
  lift: number; // camera target height
  xray: number;
  explode: number;
  top: number; // 1 = straight down over the plan's middle
};

const STOPS: Record<string, Stop> = {
  hero: {
    shift: 0.14,
    az: -0.6,
    el: 0.5,
    dist: 16,
    lift: 0.5,
    xray: 0,
    explode: 0,
    top: 0,
  },
  walk: {
    shift: -0.2,
    az: -0.35,
    el: 0.42,
    dist: 14,
    lift: 0.6,
    xray: 0,
    explode: 0,
    top: 0,
  },
  see: {
    shift: -0.24,
    az: -0.2,
    el: 0.3,
    dist: 11.5,
    lift: 0.8,
    xray: 1,
    explode: 0,
    top: 0,
  },
  apart: {
    shift: 0.2,
    az: 0.55,
    el: 0.42,
    dist: 13.5,
    lift: 1.1,
    xray: 0,
    explode: 1,
    top: 0,
  },
  draw: {
    shift: 0.26,
    az: 0,
    el: 1.4,
    dist: 30,
    lift: 0,
    xray: 0,
    explode: 0,
    top: 1,
  },
  output: {
    shift: 0.26,
    az: 1.3,
    el: 0.5,
    dist: 18,
    lift: 0.5,
    xray: 0,
    explode: 0,
    top: 0,
  },
  specs: {
    shift: 0.2,
    az: 0.9,
    el: 0.4,
    dist: 15,
    lift: 0.6,
    xray: 0,
    explode: 0,
    top: 0,
  },
  night: {
    shift: -0.24,
    az: -1.1,
    el: 0.62,
    dist: 19,
    lift: 0.4,
    xray: 0,
    explode: 0,
    top: 0,
  },
  cta: {
    shift: 0.26,
    az: 0.25,
    el: 0.24,
    dist: 12.5,
    lift: 0.8,
    xray: 0,
    explode: 0,
    top: 0,
  },
};
const REVEAL = { type: "spring" as const, bounce: 0, duration: 0.9 };
const ORDER = Object.keys(STOPS);

/** Which side a chapter's copy takes: the opposite of where its stop puts the robot. */
function chapterSide(k: number) {
  return STOPS[CHAPTERS[k].key].shift < 0 ? "right" : "left";
}

const CHAPTERS = [
  {
    key: "walk",
    tag: "Walks",
    title: "It walks the whole floor on its own.",
    body: "Eight legs step over cables, pallets and door sills. No rails, no beacons, no one holding a tablet.",
    facts: [
      ["0.42 m/s", "walking pace"],
      ["18 cm", "step-over height"],
      ["9 h", "per charge"],
    ],
  },
  {
    key: "see",
    tag: "Sees",
    title: "It measures every wall it passes.",
    body: "A spinning LiDAR head and stereo depth cameras take 300,000 points a second, accurate to 3 mm.",
    facts: [
      ["360°", "LiDAR sweep"],
      ["2 × 4K", "depth cameras"],
      ["±3 mm", "accuracy"],
    ],
  },
  {
    key: "apart",
    tag: "Opens up",
    title: "Every part is a swap, not a repair.",
    body: "Battery, compute and legs come out by hand on site. A spare leg is a five-minute job.",
    facts: [
      ["5 min", "leg swap"],
      ["1.2 kWh", "battery pack"],
      ["0 tools", "to open it"],
    ],
  },
  {
    key: "draw",
    tag: "Draws",
    title: "By morning, the as-built is drawn.",
    body: "The route it walked becomes a measured plan, ready to check against the design.",
    facts: [
      ["DWG · PDF", "file formats"],
      ["Rev A", "versioned"],
      ["07:00", "delivered"],
    ],
  },
] as const;

// Each label fans out from its part in a fixed screen direction (degrees, 0 = right, y down), so
// neighbouring parts never stack their labels.
const CALLOUTS = [
  {
    key: "lidar",
    title: "LiDAR",
    spec: "360° · 0.3 M pts/s",
    angle: -60,
    reach: 150,
  },
  {
    key: "battery",
    title: "Battery",
    spec: "1.2 kWh · 9 h walk",
    angle: -5,
    reach: 210,
  },
  {
    key: "compute",
    title: "Compute",
    spec: "On-board SLAM",
    angle: -145,
    reach: 190,
  },
  { key: "leg", title: "Leg", spec: "3 actuators × 8", angle: 30, reach: 190 },
] as const;

// Each figure counts up from zero as it scrolls in; `of` is the scale its meter fills against.
const SPECS = [
  {
    to: 9,
    dec: 0,
    pre: "",
    unit: "h",
    of: 12,
    label: "of walking on one charge",
  },
  {
    to: 3,
    dec: 0,
    pre: "±",
    unit: "mm",
    of: 10,
    label: "drawing accuracy, every wall",
  },
  {
    to: 543,
    dec: 0,
    pre: "",
    unit: "m²",
    of: 600,
    label: "drawn in a single night",
  },
  {
    to: 0.3,
    dec: 1,
    pre: "",
    unit: "M",
    of: 0.4,
    label: "points measured a second",
  },
];

function Count({
  spec,
  root,
  delay,
}: {
  spec: (typeof SPECS)[number];
  root: React.RefObject<HTMLDivElement | null>;
  delay: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { root, once: true, amount: 0.6 });
  const v = useMotionValue(0);
  const text = useTransform(v, (x) => x.toFixed(spec.dec));
  const fill = useTransform(v, [0, spec.of], [0, 1]);
  useEffect(() => {
    if (!seen) return;
    const c = animate(v, spec.to, {
      duration: 1.8,
      delay,
      ease: [0.16, 1, 0.3, 1],
    });
    return () => c.stop();
  }, [seen, v, spec.to, delay]);
  return (
    <div ref={ref} className="sl-spec">
      <span className="sl-meter">
        <motion.span style={{ scaleX: fill }} />
      </span>
      <span className="sl-num">
        {spec.pre}
        <motion.span>{text}</motion.span>
        <small>{spec.unit}</small>
      </span>
      <span className="sl-spec-label">{spec.label}</span>
    </div>
  );
}

// `at` is minutes after 18:00, so the scroll clock knows when each step has happened.
const NIGHT = [
  {
    time: "18:00",
    at: 0,
    title: "Leave it at the door",
    body: "Unbox, press start, go home.",
  },
  {
    time: "18:20",
    at: 20,
    title: "It walks every room",
    body: "Doors, corridors, stairs to the next level.",
  },
  {
    time: "03:40",
    at: 580,
    title: "The plan draws itself",
    body: "Walls, openings and levels, measured.",
  },
  {
    time: "07:00",
    at: 780,
    title: "In your inbox",
    body: "A drawing and a list of what moved.",
  },
];
const NIGHT_SPAN = 780;

// What changed since the design drawings, as the morning report lists it.
const CHANGES = [
  { room: "L2-02", note: "Partition 140 mm east of design" },
  { room: "L2-05", note: "Door D7 hung on the other side" },
  { room: "L2-04", note: "Riser not yet boxed in" },
];

const SITE_AREA = 543;
const SPEED = 1.1; // world units per second along the route
const PAUSE = 1.6; // seconds it scans at each room
const FOV = 26; // the stage camera's vertical field of view, degrees
const PLAN_X = (1110 - VIEW.w / 2) * PLAN_SCALE * 0.7; // the rooms' middle, eased toward the copy
// The drawing card crops the plan to its rooms.
const CROP = { x: 630, y: 60, w: 960, h: 800 };

const ROLL = {
  type: "tween",
  duration: 1.1,
  delay: 0.1,
  ease: "easeOut",
  staggerChildren: 0.025,
};
const ROLL_CTA = {
  type: "tween",
  duration: 1,
  delay: 0.05,
  ease: "easeOut",
  staggerChildren: 0.02,
};
const HEAD_FONT = {
  fontFamily: "var(--font-switzer), sans-serif",
  fontSize: "clamp(28px, 2.6vw, 44px)",
  fontWeight: 600,
  letterSpacing: "-0.03em",
  lineHeight: "1.12em",
};
const SUB_FONT = {
  ...HEAD_FONT,
  fontSize: "clamp(20px, 1.9vw, 32px)",
  fontWeight: 400,
  letterSpacing: "-0.02em",
};
const SWEEP = {
  type: "tween" as const,
  duration: 0.8,
  ease: "easeOut" as const,
  delay: 0.5,
};
const BIG_FONT = {
  fontFamily: "var(--font-switzer), system-ui, sans-serif",
  fontSize: "clamp(32px, 3.9vw, 66px)",
  fontWeight: 600,
  letterSpacing: "-0.04em",
  lineHeight: "1.12em",
};
const BOOK_FONT = {
  fontFamily: "var(--font-geist-mono), monospace",
  fontSize: 12,
  fontWeight: 500,
  letterSpacing: "0.06em",
  lineHeight: "1em",
};
const BOOK_COLORS = {
  fill: "#141414",
  hoverFill: "#141414",
  textColor: "#ffffff",
  hoverTextColor: "#ffffff",
};
const BOOK_SCAN = { color: "#ff2b36", speed: 55 };
const BOOK_ICON = {
  type: "symbol",
  symbol: "→",
  side: "right",
  size: 14,
  color: "#ffffff",
  hoverColor: "#ff2b36",
  padding: 0,
  rounded: 0,
} as const;
const SAMPLE_FONT = {
  fontFamily: "var(--font-switzer), system-ui, sans-serif",
  fontSize: 13,
  fontWeight: 500,
  letterSpacing: "0em",
  lineHeight: "1.2em",
};
const SAMPLE_COLORS = {
  fill: "rgba(255,255,255,0.7)",
  textColor: "#141414",
  hoverFill: "#141414",
  hoverTextColor: "#ffffff",
};
const SAMPLE_ICON = {
  side: "right",
  size: 13,
  type: "symbol",
  angle: 0,
  color: "#ffffff",
  padding: 6,
  rounded: 100,
  background: "#141414",
  hoverColor: "#141414",
  hoverBackground: "#ffffff",
  restSymbol: "→",
  hoverSymbol: "→",
} as const;

const planToWorld = ([x, y]: Pt) =>
  new THREE.Vector3(
    (x - VIEW.w / 2) * PLAN_SCALE,
    0,
    (y - VIEW.h / 2) * PLAN_SCALE,
  );
const worldToPlan = (p: THREE.Vector3): Pt => [
  p.x / PLAN_SCALE + VIEW.w / 2,
  p.z / PLAN_SCALE + VIEW.h / 2,
];
const smooth = (t: number) => t * t * (3 - 2 * t);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function Book() {
  return (
    <div className="sl-actions">
      {/* OriginKit Scan Grid Button: the primary action, a reticle snapping on with a red scan. */}
      <ScanGridButton
        label="BOOK A SITE WALK"
        font={BOOK_FONT}
        padding="15px 20px"
        colors={BOOK_COLORS}
        scan={BOOK_SCAN}
        addIcon
        icon={BOOK_ICON}
        gap={12}
        glitchIntensity={0.3}
        link="#book"
      />
      {/* OriginKit Label Slide Button: the label slides away for the arrow on hover. */}
      <LabelSlideButton
        label="Sample drawing"
        font={SAMPLE_FONT}
        padding="8px 8px 8px 16px"
        rounded={100}
        gap={10}
        colors={SAMPLE_COLORS}
        icon={SAMPLE_ICON}
        link="#drawings"
      />
    </div>
  );
}

export default function StriderLanding() {
  const pageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef<HTMLCanvasElement>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const calloutRefs = useRef<(HTMLDivElement | null)[]>([]);
  const leaderRefs = useRef<(SVGGElement | null)[]>([]);
  const tagRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const coverRef = useRef<HTMLElement>(null);
  const areaRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);

  const tourRef = useRef<HTMLElement>(null);
  const nightRef = useRef<HTMLElement>(null);
  const [chapter, setChapter] = useState(0);
  const [step, setStep] = useState(0);

  const { scrollYProgress } = useScroll({ container: pageRef });
  const pixelFade = useTransform(scrollYProgress, [0, 0.07], [1, 0]);
  const hintFade = useTransform(scrollYProgress, [0, 0.03], [1, 0]);

  // The tour: four screens of scroll with the copy pinned; the chapter follows the scroll.
  const { scrollYProgress: tour } = useScroll({
    container: pageRef,
    target: tourRef,
    offset: ["start start", "end start"],
  });
  useMotionValueEvent(tour, "change", (v) =>
    setChapter(
      Math.min(CHAPTERS.length - 1, Math.floor(v * CHAPTERS.length + 0.5)),
    ),
  );
  // the pin releases at 0.75 (the last chapter screen leaves); gone before then so it never overlaps what follows
  const tourIn = useTransform(tour, [0, 0.64, 0.72], [1, 1, 0]);

  // One night on site: the clock runs 18:00 → 07:00 as you scroll, and each step lights as it passes.
  const { scrollYProgress: night } = useScroll({
    container: pageRef,
    target: nightRef,
    offset: ["start start", "end end"],
  });
  const nightMinutes = useTransform(night, [0.05, 0.95], [0, NIGHT_SPAN], {
    clamp: true,
  });
  const clock = useTransform(nightMinutes, (m) => {
    const t = (18 * 60 + Math.round(m)) % (24 * 60);
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  });
  const nightFill = useTransform(nightMinutes, [0, NIGHT_SPAN], [0, 1]);
  useMotionValueEvent(nightMinutes, "change", (m) =>
    setStep(NIGHT.filter((n) => n.at <= m + 1).length),
  );

  // The drawing card tilts up into place as it scrolls in, and lies back as it leaves.
  const outputRef = useRef<HTMLElement>(null);
  const { scrollYProgress: out } = useScroll({
    container: pageRef,
    target: outputRef,
    offset: ["start end", "end start"],
  });
  const cardTilt = useTransform(out, [0, 0.42, 1], [14, 0, 0]);
  const cardY = useTransform(out, [0, 0.42, 1], [70, 0, 0]);

  useEffect(() => {
    const page = pageRef.current!;
    const gl = glRef.current!;
    const host = stageRef.current!;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    // The floor: the level 2 plan, its as-built drawn in wherever Strider has walked.
    const planCanvas = document.createElement("canvas");
    const artCanvas = document.createElement("canvas");
    const maskCanvas = document.createElement("canvas");
    planCanvas.width = artCanvas.width = VIEW.w * 2;
    planCanvas.height = artCanvas.height = VIEW.h * 2;
    maskCanvas.width = VIEW.w / 2;
    maskCanvas.height = VIEW.h / 2;
    const mctx = maskCanvas.getContext("2d")!;
    mctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    const stage = createStage(gl, planCanvas, artCanvas, maskCanvas);
    const strider = createStrider();
    const root = strider.root;
    stage.scene.add(root);

    const curve = new THREE.CatmullRomCurve3(
      ROUTE.map(planToWorld),
      true,
      "centripetal",
    );
    const length = curve.getLength();
    const samples = Array.from({ length: 600 }, (_, i) =>
      curve.getPointAt(i / 600),
    );
    const trail = samples.map(worldToPlan);
    // Where along the route each room's scan stop falls.
    const roomsU = ROOM_STOPS.map((i) => {
      const target = planToWorld(ROUTE[i]);
      let best = 0;
      samples.forEach((p, j) => {
        if (p.distanceTo(target) < samples[best].distanceTo(target)) best = j;
      });
      return best / 600;
    });
    const mono =
      getComputedStyle(host).getPropertyValue("--font-geist-mono").trim() ||
      "monospace";
    const paint = () => {
      drawPlan(planCanvas.getContext("2d")!, 2, mono);
      drawArt(artCanvas.getContext("2d")!, 2, trail, "#141414", ACCENT);
      stage.textures.plan.needsUpdate = true;
      stage.textures.art.needsUpdate = true;
      // The drawing card: the same plan and as-built, cropped to the rooms, as the client receives it.
      const card = drawingRef.current;
      if (card) {
        const c = card.getContext("2d")!;
        card.width = CROP.w * 2;
        card.height = CROP.h * 2;
        c.fillStyle = "#fbfbfa";
        c.fillRect(0, 0, card.width, card.height);
        c.drawImage(
          planCanvas,
          CROP.x * 2,
          CROP.y * 2,
          CROP.w * 2,
          CROP.h * 2,
          0,
          0,
          card.width,
          card.height,
        );
        c.drawImage(
          artCanvas,
          CROP.x * 2,
          CROP.y * 2,
          CROP.w * 2,
          CROP.h * 2,
          0,
          0,
          card.width,
          card.height,
        );
      }
    };
    paint();
    document.fonts.load(`11px ${mono}`).then(paint, () => {});
    if (reduced) {
      mctx.fillRect(0, 0, VIEW.w, VIEW.h);
      stage.textures.mask.needsUpdate = true;
    }

    // Where each section's stop sits in the scroll: the scroll position that shows it full screen.
    let stopIn: number[] = [];
    let stopOut: number[] = [];
    let w = 1;
    let h = 1;
    const layout = () => {
      w = host.clientWidth;
      h = host.clientHeight;
      stage.renderer.setSize(w, h, false);
      stage.camera.aspect = w / Math.max(1, h);
      stage.camera.updateProjectionMatrix();
      // Each stop is a range of scroll: a one-screen section is a single point (it centred on
      // screen); a pinned section (taller than a screen) holds from when it fills the screen until its
      // pin ends, so the robot reaches its side as that copy arrives and stays until it has gone.
      const ranges = ORDER.map((k) => {
        const el = sectionRefs.current[k];
        if (!el) return [0, 0];
        // measured against the page itself: offsetTop is relative to the nearest positioned parent,
        // which for the tour's chapter markers is the tour, not the page
        const top =
          el.getBoundingClientRect().top -
          page.getBoundingClientRect().top +
          page.scrollTop;
        const max = page.scrollHeight - h;
        return el.offsetHeight > h * 1.5
          ? [Math.min(top, max), Math.min(top + el.offsetHeight - h, max)]
          : [
              Math.min(top + el.offsetHeight / 2 - h / 2, max),
              Math.min(top + el.offsetHeight / 2 - h / 2, max),
            ];
      });
      stopIn = ranges.map((r) => r[0]);
      stopOut = ranges.map((r) => r[1]);
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(host);
    if (contentRef.current) ro.observe(contentRef.current);

    // --- Hover and click on the robot, from anywhere on the page. The pointer is raycast once a frame
    // against a steady invisible hit area round the body (raycasting the moving legs flickered).
    const ndc = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const aim = new THREE.Vector3();
    const hitArea = new THREE.Mesh(
      new THREE.SphereGeometry(1.25, 16, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitArea.position.set(0, 0.7, -0.15);
    hitArea.scale.set(1.15, 0.75, 1.5);
    root.add(hitArea);
    let ptrIn = false;
    let overUi = false;
    let hovering = false;
    let hold = 0;
    let hopT = 1;
    let ringT = 1;
    let ringAt = new THREE.Vector3();
    const isUi = (t: EventTarget | null) =>
      t instanceof Element &&
      !!t.closest(
        "a, button, .sl-card, .sl-band, .sl-tour-copy, .sl-night-copy, .sl-timeline, .sl-output-note, .sl-copy h2, .sl-copy p",
      );
    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      ndc.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
      );
      ptrIn = true;
      overUi = isUi(e.target);
    };
    const onLeave = () => {
      ptrIn = false;
      hold = 0;
    };
    const onDown = (e: PointerEvent) => {
      if (!hovering || hopT < 1 || isUi(e.target)) return;
      hopT = 0;
      ringT = 0;
      ringAt = root.position.clone();
    };
    page.addEventListener("pointermove", onMove);
    page.addEventListener("pointerleave", onLeave);
    page.addEventListener("pointerdown", onDown);

    let u = 0.02;
    let walked = 0; // share of the route walked so far, for the hero's live numbers
    let pause = 0;
    let room = "";
    root.position.copy(curve.getPointAt(u));
    const t0 = curve.getTangentAt(u);
    root.rotation.y = Math.atan2(t0.x, t0.z);
    root.updateMatrixWorld(true);
    strider.plant();

    const look = new THREE.Vector3();
    const v = new THREE.Vector3();
    const want = { ...STOPS.hero };
    const now = { ...STOPS.hero };
    let faceTo = root.rotation.y;
    let turnVel = 0;
    let pace = 1;
    let camHeading = root.rotation.y; // a slower copy of the robot's heading, so the camera doesn't swing at corners
    // The robot's place beside its route: `side` world units along the camera's right, walked toward
    // where the section wants it. The camera looks at the route point (`base`), so the robot really
    // crosses the floor instead of the picture sliding.
    const base = curve.getPointAt(u).clone();
    const right = new THREE.Vector3(1, 0, 0);
    let side = 0;
    let sideVel = 0;
    let sideReady = false;
    let crossing = false;
    // The entrance: the camera opens high over the plan looking straight down, then eases down and
    // round into the robot's view.
    let introW = reduced ? 1 : 0; // 0 = the overhead opening shot, 1 = the section's own camera
    // (the opening shot: over the plan's middle, looking straight down)
    const introLook = new THREE.Vector3(0, 0, 0);
    const introPos = new THREE.Vector3(0, 30, 11);
    let status = "";
    let raf = 0;
    let last = performance.now();
    let readClock = 0;

    const setStatus = (s: string) => {
      if (s === status || !statusRef.current) return;
      status = s;
      statusRef.current.textContent = s;
    };

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((t - last) / 1000, 1 / 20);
      last = t;

      // The blend the scroll asks for: the two stops either side of it, each held before moving on.
      const s = page.scrollTop;
      let i = 0;
      while (i < stopIn.length - 2 && s >= stopIn[i + 1]) i++;
      const span = Math.max(1, stopIn[i + 1] - stopOut[i]);
      const f = smooth(
        // the move happens in the gap between two sections' copy: after the last one has scrolled up
        // past the robot and before the next one rises to it from the bottom
        Math.min(1, Math.max(0, ((s - stopOut[i]) / span - 0.2) / 0.45)),
      );
      const a = STOPS[ORDER[i]];
      const b = STOPS[ORDER[i + 1]];
      // ...and the stage eases toward it, so a fast flick of the wheel still glides into place.
      const ease = reduced ? 1 : 1 - Math.exp(-dt * 3.2);
      (Object.keys(now) as (keyof Stop)[]).forEach((k) => {
        want[k] = a[k] + (b[k] - a[k]) * f;
        now[k] += (want[k] - now[k]) * ease;
      });

      // Where the section wants the robot: its screen share turned into world units at the robot's
      // distance. It walks there with an easy start and stop, and holds while you're hovering it.
      const camDist = now.dist * Math.max(1, 1.3 / stage.camera.aspect);
      const viewW =
        2 *
        camDist *
        Math.tan(((FOV / 2) * Math.PI) / 180) *
        stage.camera.aspect;
      const sideWant = (stage.camera.aspect > 1 ? want.shift : 0) * viewW;
      if (!sideReady || reduced) {
        side = sideWant;
        sideVel = 0;
        sideReady = true;
      }
      // The crossing follows the scroll (lightly smoothed), so the robot is over on its side by the
      // time the next section's copy rises from the bottom; a hop pauses it, hovering doesn't.
      const before = side;
      if (hopT >= 1) side += (sideWant - side) * (1 - Math.exp(-dt * 3.5));
      sideVel = dt > 0 ? (side - before) / dt : 0;
      crossing = Math.abs(sideVel) > 0.12;

      // Is the pointer on the robot? A short hold, so skimming its edge doesn't toggle it.
      if (
        ptrIn &&
        !overUi &&
        !reduced &&
        !crossing &&
        now.explode < 0.1 &&
        now.top < 0.3
      ) {
        ray.setFromCamera(ndc, stage.camera);
        if (ray.intersectObject(hitArea, false).length > 0) hold = 0.45;
      }
      hold = Math.max(0, hold - dt);
      hovering = ptrIn && hold > 0;
      page.style.cursor = hovering ? "pointer" : "";

      // What the robot does: notice you, hold while opened up, scan a room, or walk on.
      let moving = false;
      let walking = false;
      if (reduced) {
        setStatus("Docked · L2 mapped");
      } else if (now.explode > 0.05) {
        setStatus("Holding · opened up");
        strider.setVisor(0.9);
      } else if (hovering || hopT < 1) {
        setStatus(hopT < 1 ? "Scanning you" : "Noticed you");
        strider.setVisor(2.4 + Math.sin(t / 70) * 0.5);
        ray.setFromCamera(ndc, stage.camera);
        if (ray.ray.intersectPlane(ground, aim))
          faceTo = Math.atan2(aim.x - root.position.x, aim.z - root.position.z);
      } else if (crossing) {
        // walking over to its side of the screen: route paused, facing the way it's going
        setStatus("Walking over");
        strider.setVisor(0.9 + now.xray * 0.8);
        const dir = Math.sign(sideVel);
        faceTo = Math.atan2(right.x * dir, right.z * dir);
      } else if (pause > 0) {
        pause -= dt;
        setStatus(`Scanning ${room}`);
        strider.setVisor(0.9 + Math.sin(t / 90) * 0.5 + now.xray * 0.8);
      } else {
        walking = true;
        setStatus("Walking route");
        strider.setVisor(0.9 + now.xray * 0.8);
        const prev = u;
        const step = (SPEED * pace * dt) / length;
        u = (u + step) % 1;
        walked = Math.min(1, walked + step);
        const hit = roomsU.findIndex(
          (su) =>
            (prev < su && u >= su) || (prev > u && (su > prev || su <= u)),
        );
        if (hit >= 0) {
          pause = PAUSE;
          room = STOP_ROOM[ROOM_STOPS[hit]];
          ringT = 0;
          ringAt = curve.getPointAt(u).add(v.copy(right).multiplyScalar(side));
        }
      }
      // The walk eases up to speed and down to a stop, instead of starting and halting at once.
      pace += ((walking ? 1 : 0) - pace) * (1 - Math.exp(-dt * 3));
      moving = pace > 0.04 || Math.abs(sideVel) > 0.05;
      if (walking) {
        base.copy(curve.getPointAt(u));
        const tan = curve.getTangentAt(u);
        faceTo = Math.atan2(tan.x, tan.z);
      }
      // Turning is a damped spring toward where it wants to face: it speeds into a turn and settles,
      // rather than snapping, whether that's the route ahead or your cursor.
      const turnWant = wrap(faceTo - root.rotation.y);
      const stiff = walking ? 22 : crossing ? 14 : 9;
      turnVel += (turnWant * stiff - turnVel * 2 * Math.sqrt(stiff)) * dt;
      root.rotation.y += turnVel * dt;
      strider.update(reduced ? 0 : dt, moving);
      strider.setXray(now.xray);
      strider.setExplode(now.explode);
      // The hop: a quick lift, the legs reaching back to their planted feet.
      if (hopT < 1) {
        hopT = Math.min(1, hopT + dt / 0.6);
        const e = Math.sin(Math.PI * hopT);
        root.position.y = e * e * 0.22;
      } else if (root.position.y !== 0) {
        root.position.y = 0;
      }

      // The robot stands beside its route point, as far along the camera's right as it has walked.
      root.position.x = base.x + right.x * side;
      root.position.z = base.z + right.z * side;

      // The as-built paints in behind it.
      const plan = worldToPlan(root.position);
      mctx.beginPath();
      mctx.arc(plan[0], plan[1], 120, 0, Math.PI * 2);
      mctx.fill();
      stage.textures.mask.needsUpdate = true;

      // The scan ring: a hairline that spreads across the floor from where it scanned.
      ringT = Math.min(1, ringT + dt / 1.4);
      stage.ring.position.set(ringAt.x, 0.01, ringAt.z);
      stage.ring.scale.setScalar(0.6 + ringT * 3.6);
      (stage.ring.material as THREE.MeshBasicMaterial).opacity =
        ringT < 1 ? (1 - ringT) * 0.45 : 0;

      // Camera: orbit the robot (or rise over the plan), then slide the picture so the robot sits on
      // its side of the screen, clear of the section's copy.
      // The camera holds still while you're hovering the robot, so the floor point under your cursor
      // doesn't drift as it turns; otherwise it follows the robot's heading slowly.
      camHeading +=
        wrap(root.rotation.y - camHeading) *
        (1 - Math.exp(-dt * (hovering || hopT < 1 || crossing ? 0 : 0.7)));
      const top = now.top;
      const az = now.az + camHeading * (1 - top);
      const dist = now.dist * Math.max(1, 1.3 / stage.camera.aspect);
      const rp = root.position;
      right.set(Math.cos(az), 0, -Math.sin(az));
      look.set(base.x * (1 - top) + PLAN_X * top, now.lift, base.z * (1 - top));
      stage.camera.position.set(
        look.x + Math.sin(az) * Math.cos(now.el) * dist,
        look.y + Math.sin(now.el) * dist,
        look.z + Math.cos(az) * Math.cos(now.el) * dist,
      );
      if (introW < 1) {
        introW += (1 - introW) * (1 - Math.exp(-dt * 2.6));
        if (introW > 0.999) introW = 1;
        stage.camera.position.lerpVectors(
          introPos,
          stage.camera.position,
          introW,
        );
        look.lerpVectors(introLook, look, introW);
      }
      stage.camera.lookAt(look);
      // where the robot actually is across the screen, for the floor fade
      const shift = viewW > 0 ? side / viewW : 0;
      // Copy waits for the robot: a side's copy shows only once the robot has walked clear of that
      // half (measured from where it really lands on screen, -1 … 1), so it never walks over words.
      // Stacked (tall) frames keep the robot centred above the copy, so both sides stay clear there.
      const wide = stage.camera.aspect > 1;
      v.set(root.position.x, 0.6, root.position.z).project(stage.camera);
      page.toggleAttribute("data-clear-left", !wide || v.x > 0.14);
      page.toggleAttribute("data-clear-right", !wide || v.x < -0.14);
      // the floor fades out under the copy column, on whichever side the robot isn't: positive clears
      // the left, negative the right
      stage.floorMat.uniforms.uClear.value =
        Math.sign(shift) * Math.min(1, Math.abs(shift) / 0.16) * 0.3;
      stage.floorMat.uniforms.uWidth.value = gl.width;
      stage.camera.setViewOffset(w, h, 0, 0, w, h);
      stage.floorMat.uniforms.uCam.value.copy(stage.camera.position);
      stage.followKey(rp);
      stage.sweep.position.set(rp.x, 0.012, rp.z);
      stage.sweep.rotation.z -= dt * 2.4;
      (stage.sweep.material as THREE.MeshBasicMaterial).opacity =
        0.1 + now.xray * 0.4 + (pause > 0 ? 0.12 : 0);
      stage.renderer.render(stage.scene, stage.camera);

      // The status tag floats over the robot's back, hidden while it's opened up or seen from above.
      const tag = tagRef.current;
      if (tag) {
        v.set(rp.x, 1.9, rp.z).project(stage.camera);
        tag.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px, 0)`;
        tag.style.opacity = Math.max(
          0,
          1 - now.explode * 3 - now.top * 3,
        ).toFixed(2);
        tag.toggleAttribute("data-on", hovering || hopT < 1);
      }

      // Callouts ride their parts while it's opened up.
      const show = Math.max(0, now.explode * 1.5 - 0.5);
      CALLOUTS.forEach((c, k) => {
        const el = calloutRefs.current[k];
        const g = leaderRefs.current[k];
        if (!el || !g) return;
        strider.anchors[c.key].getWorldPosition(v);
        v.project(stage.camera);
        const x = (v.x * 0.5 + 0.5) * w;
        const y = (-v.y * 0.5 + 0.5) * h;
        const r = (c.angle * Math.PI) / 180;
        const ex = x + Math.cos(r) * c.reach;
        const ey = y + Math.sin(r) * c.reach;
        const line = g.children[0] as SVGLineElement;
        line.setAttribute("x1", x.toFixed(1));
        line.setAttribute("y1", y.toFixed(1));
        line.setAttribute("x2", ex.toFixed(1));
        line.setAttribute("y2", ey.toFixed(1));
        const dot = g.children[1] as SVGCircleElement;
        dot.setAttribute("cx", x.toFixed(1));
        dot.setAttribute("cy", y.toFixed(1));
        g.style.opacity = show.toFixed(2);
        el.style.transform = `translate3d(${ex.toFixed(1)}px, ${ey.toFixed(1)}px, 0)`;
        el.style.opacity = show.toFixed(2);
      });

      // The hero's live numbers, from the same walk.
      readClock += dt;
      if (readClock > 0.15) {
        readClock = 0;
        if (coverRef.current)
          coverRef.current.textContent = `${Math.round(walked * 100)}%`;
        if (areaRef.current)
          areaRef.current.textContent = String(Math.round(walked * SITE_AREA));
        if (barRef.current)
          barRef.current.style.transform = `scaleX(${walked.toFixed(3)})`;
        if (speedRef.current)
          speedRef.current.textContent = `${moving ? (0.42 + Math.sin(t / 900) * 0.03).toFixed(2) : "0.00"} m/s`;
      }
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      page.removeEventListener("pointermove", onMove);
      page.removeEventListener("pointerleave", onLeave);
      page.removeEventListener("pointerdown", onDown);
      stage.dispose();
    };
  }, []);

  return (
    <div
      ref={pageRef}
      className={`sl ${switzer.variable} ${geistMono.variable} ${silkscreen.variable}`}
    >
      {/* The one stage, pinned behind every section. */}
      <div ref={stageRef} className="sl-stage" aria-hidden>
        <motion.div className="sl-pixel" style={{ opacity: pixelFade }}>
          <span className="sl-px-a">STRIDER</span>
          <span className="sl-px-b">S04</span>
        </motion.div>
        {/* the big chapter number stands behind the robot, on its side; each one slides up into place */}
        <motion.div style={{ opacity: tourIn }}>
          <AnimatePresence initial={false}>
            <motion.div
              key={chapter}
              className="sl-pixel-num"
              data-side={chapterSide(chapter)}
              initial={{ opacity: 0, y: 60 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -60 }}
              transition={{ type: "spring", bounce: 0, duration: 0.7 }}
            >
              <span>{String(chapter + 1).padStart(2, "0")}</span>
            </motion.div>
          </AnimatePresence>
        </motion.div>
        <canvas ref={glRef} className="sl-gl" />
        <div ref={tagRef} className="sl-tag-float">
          <span>
            <b>STR-04</b>
            <span ref={statusRef}>Walking route</span>
          </span>
        </div>
        <svg className="sl-leaders">
          {CALLOUTS.map((c, k) => (
            <g
              key={c.key}
              ref={(el) => {
                leaderRefs.current[k] = el;
              }}
            >
              <line />
              <circle r="4" />
            </g>
          ))}
        </svg>
        {CALLOUTS.map((c, k) => (
          <div
            key={c.key}
            ref={(el) => {
              calloutRefs.current[k] = el;
            }}
            className="sl-call"
            data-side={
              Math.cos((c.angle * Math.PI) / 180) < 0 ? "left" : "right"
            }
          >
            <span>
              <b>{c.title}</b>
              {c.spec}
            </span>
          </div>
        ))}
        <motion.span
          className="sl-progress"
          style={{ scaleY: scrollYProgress }}
        />
      </div>

      <div ref={contentRef} className="sl-content">
        <nav className="sl-nav">
          <span className="sl-brand">
            strider<sup>&deg;</sup>
          </span>
          <span className="sl-links">
            <a href="#how">How it works</a>
            <a href="#drawings">Drawings</a>
            <a href="#book">Book a walk</a>
          </span>
          <a href="#signin">Sign in</a>
        </nav>

        <section
          ref={(el) => {
            sectionRefs.current.hero = el;
          }}
          className="sl-screen sl-hero"
          aria-label="Strider S-04"
        >
          <div className="sl-copy">
            {/* OriginKit Rolling Letters: the product name rolls in from below. */}
            <RollingLetters
              text="STRIDER S-04™"
              tag="h1"
              color="#141414"
              font={HEAD_FONT}
              transition={ROLL}
              startFrom="bottom"
              staggerFrom="start"
            />
            {/* OriginKit Text Colour Sweep: a red pass runs through the line as it rises in. */}
            <TextColourSweep
              text="Walks the site. Draws the as-built."
              tag="p"
              color="#5e5e5e"
              waveColor={ACCENT}
              colorSpread={90}
              startY={14}
              stagger={0.018}
              transition={SWEEP}
              font={SUB_FONT}
            />
            <p className="sl-lede">
              Set it down after the crew leaves. It walks every room overnight
              and leaves a measured drawing in your inbox by morning, accurate
              to 3&nbsp;mm.
            </p>
            <Book />
          </div>
          <aside className="sl-live" aria-label="Live survey status">
            <i />
            <span>
              Live survey
              <br />
              Level 2, tonight
              <br />
              <span ref={speedRef}>0.00 m/s</span>
            </span>
          </aside>
          <aside className="sl-read" aria-label="Live survey readout">
            <div>
              <b ref={coverRef}>0%</b>
              <span>of the floor drawn</span>
              <span className="sl-bar">
                <span ref={barRef} />
              </span>
            </div>
            <div>
              <b>
                <span ref={areaRef}>0</span>
                <small> m²</small>
              </b>
              <span>of {SITE_AREA} m², &plusmn;3&nbsp;mm</span>
            </div>
          </aside>
          <motion.div
            className="sl-hint"
            style={{ opacity: hintFade }}
            aria-hidden
          >
            <span>Hover the robot · scroll to take it apart</span>
            <motion.i
              animate={{ scaleY: [0.3, 1, 0.3], originY: 0 }}
              transition={{
                duration: 1.8,
                repeat: Infinity,
                ease: "easeInOut",
              }}
            />
          </motion.div>
        </section>

        {/* The tour: four screens, one per chapter. Each chapter's copy sits in its own screen on the
            side the robot isn't on and simply scrolls up with the page; the screen is the chapter's stop. */}
        <section
          ref={tourRef}
          className="sl-tour"
          id="how"
          aria-label="How Strider works"
        >
          {CHAPTERS.map((c, k) => (
            <div
              key={c.key}
              className="sl-mark sl-chapter"
              data-side={chapterSide(k)}
              ref={(el) => {
                sectionRefs.current[c.key] = el;
              }}
            >
              <div className="sl-tour-copy">
                {/* appears as it scrolls in: rises with a soft blur clearing, as in the first version */}
                <motion.div
                  initial={{ opacity: 0, y: 28, filter: "blur(6px)" }}
                  whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  viewport={{ root: pageRef, amount: 0.5 }}
                  transition={{ type: "spring", bounce: 0, duration: 0.8 }}
                >
                  <span className="sl-step">
                    <b>{String(k + 1).padStart(2, "0")}</b>
                    <i />
                    {c.tag}
                  </span>
                  <h2>{c.title}</h2>
                  <p>{c.body}</p>
                  <dl className="sl-facts">
                    {c.facts.map(([value, label]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </motion.div>
              </div>
            </div>
          ))}
        </section>

        {/* What arrives in the morning: the drawing from tonight's walk and what's changed. */}
        <section
          ref={(el) => {
            sectionRefs.current.output = el;
            outputRef.current = el;
          }}
          className="sl-screen sl-output"
          id="drawings"
          aria-label="The morning drawing"
        >
          <div className="sl-output-note">
            <motion.div
              className="sl-rise"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ root: pageRef, amount: 0.6 }}
              transition={REVEAL}
            >
              <span className="sl-step">
                <b>07:00</b>
                <i />
                In your inbox
              </span>
              <h2 className="sl-h">The drawing, and what moved.</h2>
              <p>
                Every morning, a measured plan of what was built and a short
                list of where it differs from the design.
              </p>
            </motion.div>
          </div>
          {/* the drawing card tilts up into place as it scrolls in */}
          <motion.div
            className="sl-card"
            style={{ rotateX: cardTilt, y: cardY, transformPerspective: 1200 }}
          >
            <header>
              <div>
                <b>Level 2 · As-built</b>
                <span>Rev A · walked 18:20–03:40</span>
              </div>
              <span className="sl-pill">Ready 07:00</span>
            </header>
            <div className="sl-drawing">
              <canvas
                ref={drawingRef}
                aria-label="The measured as-built plan of level 2, with the route Strider walked dotted in red"
                role="img"
              />
              <span className="sl-dim sl-dim-x">15.74 m</span>
              <span className="sl-dim sl-dim-y">12.62 m</span>
            </div>
            <div className="sl-changes">
              <span className="sl-changes-h">3 changes from design</span>
              <ul>
                {CHANGES.map((c) => (
                  <li key={c.room}>
                    <b>{c.room}</b>
                    {c.note}
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        </section>

        {/* Specs: the robot walks high in the frame, the figures run in a band across the bottom. */}
        <section
          ref={(el) => {
            sectionRefs.current.specs = el;
          }}
          className="sl-screen sl-specs"
          aria-label="Specifications"
        >
          <h2 className="sl-h sl-specs-h">
            <motion.span
              style={{ display: "block" }}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ root: pageRef, amount: 0.6 }}
              transition={REVEAL}
            >
              Built for sites,
              <br />
              not showrooms.
            </motion.span>
          </h2>
          <div className="sl-band">
            {SPECS.map((sp, k) => (
              <Count key={sp.label} spec={sp} root={pageRef} delay={k * 0.12} />
            ))}
          </div>
        </section>

        {/* One night on site: two screens of scroll; the clock runs from 18:00 to 07:00 and each step
            lights as the clock passes it. */}
        <section
          ref={(el) => {
            sectionRefs.current.night = el;
            nightRef.current = el;
          }}
          className="sl-night"
          data-side="right"
          aria-label="One night on site"
        >
          <div className="sl-night-pin">
            <div className="sl-night-copy">
              <h2 className="sl-h">One night on site.</h2>
              <motion.span className="sl-clock" aria-hidden>
                {clock}
              </motion.span>
              <span className="sl-clock-bar">
                <motion.span style={{ scaleX: nightFill }} />
              </span>
            </div>
            <ol className="sl-timeline">
              {NIGHT.map((n, k) => (
                <li key={n.time} data-on={k < step || undefined}>
                  <time>{n.time}</time>
                  <b>{n.title}</b>
                  <span>{n.body}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          ref={(el) => {
            sectionRefs.current.cta = el;
          }}
          className="sl-screen sl-cta"
          id="book"
          aria-label="Book a site walk"
        >
          <div className="sl-copy">
            {/* OriginKit Rolling Letters: the closing line rolls in. */}
            <RollingLetters
              text="Walk your site tonight."
              tag="h2"
              color="#141414"
              font={BIG_FONT}
              transition={ROLL_CTA}
              startFrom="bottom"
              staggerFrom="start"
            />
            <p>
              We bring a Strider to your next site, walk one level with you, and
              send the drawing the next morning.
            </p>
            <Book />
          </div>
          <footer className="sl-foot">
            <span>Strider S-04 · Survey robotics</span>
            <span>Made for construction teams</span>
          </footer>
        </section>
      </div>
    </div>
  );
}
