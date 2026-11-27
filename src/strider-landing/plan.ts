// Level 2 of a small office floor, in the 1600×900 frame's own units. The SVG draws it as the
// graphite drawing; the reveal canvas draws the walls and doors again in amber wherever Strider
// has walked, so both layers come from this one source.

export type Pt = [number, number];

export const VIEW = { w: 1600, h: 900 };

// Each wall is a polyline; the breaks between them are the openings.
export const WALLS: Pt[][] = [
  [[900, 820], [660, 820], [660, 90], [1560, 90], [1560, 820], [980, 820]],
  [[980, 90], [980, 300]],
  [[980, 360], [980, 430]],
  [[660, 430], [760, 430]],
  [[830, 430], [1180, 430]],
  [[1250, 430], [1380, 430]],
  [[1450, 430], [1560, 430]],
  [[1260, 430], [1260, 600]],
  [[1260, 660], [1260, 820]],
  [[1300, 90], [1300, 280]],
  [[1300, 280], [1400, 280]],
  [[1460, 280], [1560, 280]],
];

// A door hangs on `hinge`, its leaf drawn open to `open`, its swing arcing back to `shut`.
export type Door = { hinge: Pt; open: Pt; shut: Pt };
export const DOORS: Door[] = [
  { hinge: [760, 430], open: [760, 500], shut: [830, 430] },
  { hinge: [980, 300], open: [1040, 300], shut: [980, 360] },
  { hinge: [1250, 430], open: [1250, 360], shut: [1180, 430] },
  { hinge: [1260, 660], open: [1200, 660], shut: [1260, 600] },
  { hinge: [1460, 280], open: [1460, 340], shut: [1400, 280] },
  { hinge: [900, 820], open: [900, 750], shut: [980, 820] },
];

export const ROOMS: { at: Pt; code: string; name: string; area: number }[] = [
  { at: [820, 170], code: "L2-01", name: "Studio", area: 96 },
  { at: [1140, 150], code: "L2-02", name: "Meeting", area: 84 },
  { at: [1430, 180], code: "L2-03", name: "Stair core", area: 31 },
  { at: [1410, 500], code: "L2-05", name: "Workshop", area: 118 },
  { at: [960, 520], code: "L2-04", name: "Open office", area: 214 },
];

// Structural grid: column lines A–D, row lines 1–3.
export const GRID_X = [660, 980, 1260, 1560];
export const GRID_Y = [90, 430, 820];

// Strider's walk, a closed loop through every doorway. Stops are indices it pauses at to scan.
export const ROUTE: Pt[] = [
  [760, 690], [795, 560], [795, 430], [820, 330], [900, 300], [980, 330], [1060, 300],
  [1140, 220], [1250, 300], [1360, 360], [1415, 430], [1420, 540], [1380, 640], [1260, 630],
  [1150, 700], [1000, 730], [860, 740],
];
export const STOPS = [3, 7, 11, 15];
export const STOP_ROOM: Record<number, string> = { 3: "L2-01", 7: "L2-02", 11: "L2-05", 15: "L2-04" };

export function doorArc(d: Door) {
  const [hx, hy] = d.hinge;
  const r = Math.hypot(d.open[0] - hx, d.open[1] - hy);
  const ax = d.open[0] - hx, ay = d.open[1] - hy;
  const bx = d.shut[0] - hx, by = d.shut[1] - hy;
  const cw = ax * by - ay * bx > 0;
  return { r, a0: Math.atan2(ay, ax), a1: Math.atan2(by, bx), cw };
}

export function doorPath(d: Door) {
  const { r, cw } = doorArc(d);
  return `M${d.hinge[0]} ${d.hinge[1]}L${d.open[0]} ${d.open[1]}A${r} ${r} 0 0 ${cw ? 1 : 0} ${d.shut[0]} ${d.shut[1]}`;
}

export const wallPath = (w: Pt[]) => "M" + w.map((p) => p.join(" ")).join("L");

// ------------------------------------------------------------------ canvas renderings for the 3D floor

// Studio: fine graphite lines on the light grey floor.
const INK = "#1c1c1c";
export const PAPER = "#ececec";

/** The graphite drawing, painted once into a texture that lies on the 3D floor. */
export function drawPlan(ctx: CanvasRenderingContext2D, scale: number, mono: string) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  ctx.lineCap = "butt";

  // The unscanned plan stays faint, so the scanned as-built clearly draws in over it.
  const DIM = 0.3;
  const line = (d: string, width: number, alpha: number, dash: number[] = []) => {
    ctx.globalAlpha = alpha * DIM;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.strokeStyle = INK;
    ctx.stroke(new Path2D(d));
  };
  const text = (t: string, x: number, y: number, size: number, alpha: number, weight = 400) => {
    ctx.globalAlpha = alpha * 0.7;
    ctx.fillStyle = INK;
    ctx.font = `${weight} ${size}px ${mono}`;
    ctx.textAlign = "center";
    ctx.fillText(t, x, y);
  };

  // Structural grid with its bubbles.
  GRID_X.forEach((x, i) => {
    line(`M${x} 58V872`, 1, 0.2, [14, 4, 2, 4]);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.arc(x, 40, 13, 0, Math.PI * 2);
    ctx.fill();
    line(`M${x + 13} 40A13 13 0 1 0 ${x + 13} 40.01`, 1, 0.45);
    text("ABCD"[i], x, 44.5, 12, 0.6);
  });
  GRID_Y.forEach((y, i) => {
    line(`M642 ${y}H1580`, 1, 0.2, [14, 4, 2, 4]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.arc(630, y, 12, 0, Math.PI * 2);
    ctx.fill();
    line(`M642 ${y}A12 12 0 1 0 642 ${y + 0.01}`, 1, 0.45);
    text(String(i + 1), 630, y + 4.5, 12, 0.6);
  });

  // Stair treads and a hatched riser shaft.
  for (let i = 0; i < 11; i++) line(`M${1330 + i * 18} 130V236`, 1, 0.5);
  line("M1330 183H1528M1510 172l18 11-18 11", 1, 0.5);
  ctx.save();
  ctx.beginPath();
  ctx.rect(1004, 112, 38, 38);
  ctx.clip();
  for (let i = -40; i < 80; i += 8) line(`M${1004 + i} 112l38 38`, 1, 0.22);
  ctx.restore();
  line("M1004 112h38v38h-38z", 1, 0.4);

  // Walls as a dark band with a paper core, then the doors.
  for (const w of WALLS) {
    ctx.lineJoin = "miter";
    line(wallPath(w), 9, 0.82);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 6;
    ctx.stroke(new Path2D(wallPath(w)));
  }
  for (const d of DOORS) line(doorPath(d), 1, 0.5);

  ctx.globalAlpha = 0.75 * DIM;
  ctx.fillStyle = INK;
  for (const x of GRID_X) for (const y of GRID_Y) ctx.fillRect(x - 7, y - 7, 14, 14);

  // Dimension string and room tags.
  line("M660 70H1560", 1, 0.45);
  for (const x of GRID_X) line(`M${x - 5} 75l10 -10`, 1, 0.45);
  ([[820, "9 600"], [1120, "8 400"], [1410, "9 000"]] as const).forEach(([x, t]) => text(t, x, 64, 11, 0.55));
  for (const r of ROOMS) {
    text(r.code, r.at[0], r.at[1], 11, 0.75, 500);
    text(r.name.toUpperCase(), r.at[0], r.at[1] + 16, 10, 0.45);
    text(`${r.area} m²`, r.at[0], r.at[1] + 30, 10, 0.45);
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}

/** The as-built copy of the walls and doors plus the walked route, clipped by the reveal mask. */
export function drawArt(ctx: CanvasRenderingContext2D, scale: number, trail: Pt[], amber: string, cyan: string) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  ctx.lineJoin = "miter";
  ctx.strokeStyle = amber;
  ctx.lineWidth = 7;
  for (const w of WALLS) ctx.stroke(new Path2D(wallPath(w)));
  ctx.lineWidth = 1.8;
  for (const d of DOORS) ctx.stroke(new Path2D(doorPath(d)));
  ctx.setLineDash([3, 7]);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = cyan;
  ctx.beginPath();
  trail.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
}
