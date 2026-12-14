import { PASSPORT, FLIGHT, DAYS, ACTIVE_DAY, DAY_INFO, STAMPS, MEMORIES, ARRIVAL, ROUTE, ENTRY_STAMP, HOME_FLIGHT } from "./data.js";

// All phone UI is drawn on 2D canvases, then mapped onto the screens as textures.
// Sizes are in "u" = 1% of the canvas width, so the layout survives a smaller canvas on phones.

let UI = '"Familjen Grotesk", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const NAVY = "#0c1226";
const NAVY_2 = "#16204a";
const CREAM = "#f1e8d4";
let CREAM_DIM = "rgba(241,232,212,0.55)";
const WARM = "#ffb070";
const INK = "#1f3266";
const BORDEAUX = "#7b1e2c";

// ---------- UI style: "classic" (live) | "premium" (proposal, compared on /compare.html) ----------
// premium: graphite ink instead of saturated navy, orange only for "now", mono only for document data,
// an SF-like grotesk, four text styles, brighter secondary text, cards lifted by a hairline instead of tint
export const UI_STYLE = "premium"; // "classic" | "premium"
let PRO = false;
const PRO_T = {
  ui: '"Inter", system-ui, sans-serif',
  dim: "rgba(241,236,226,0.62)", faint: "rgba(241,236,226,0.38)", fg: "#f3eee6",
  // three steps of depth: screen almost black → panel a touch lifted → card a touch more (OLED feel)
  bg: "#030405", listTop: "#0d1016", listBot: "#090b0f", dayIn: "#10131a", dayOut: "#08090d",
  card: "rgba(255,255,255,0.032)", hair: "rgba(255,255,255,0.07)", sel: "rgba(255,255,255,0.06)",
};
export function setUiStyle(name) {
  PRO = name === "premium";
  UI = PRO ? PRO_T.ui : '"Familjen Grotesk", system-ui, sans-serif';
  CREAM_DIM = PRO ? PRO_T.dim : "rgba(241,232,212,0.55)";
  BG = PRO ? PRO_T.bg : "#05070d";
}
// the one accent: labels that name a document (airline, "welcome home") and the primary button
const ACCENT = "#ff9a3c";
// passport pages and the archive spread use the paper layout (one page per half)
export const isPages = (tab) => tab === "stamps" || tab === "archive";

export async function loadFonts() {
  const faces = [`200 20px "Inter"`, `500 20px "Inter"`, `600 20px "Inter"`, `700 20px "Inter"`, `500 20px ${UI}`, `600 20px ${UI}`, `700 20px ${UI}`, `400 20px ${MONO}`, `500 20px ${MONO}`, `700 20px ${MONO}`];
  try {
    await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
  } catch { /* fall back to system fonts */ }
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

// deterministic randomness so textures look the same on every load
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(ctx, s, x, y, { font, color = CREAM, align = "left", base = "alphabetic", spacing = 0 }) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(s, x, y);
  ctx.letterSpacing = "0px";
}

// ---------- guilloche: the banknote line work, the signature texture of the concept ----------

function rosette(ctx, cx, cy, R, { color, lw = 1, loops = 3, petals = 24, amp = 0.18 }) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  for (let k = 0; k < loops; k++) {
    const r0 = R * (1 - k * 0.09);
    ctx.beginPath();
    for (let i = 0; i <= 720; i++) {
      const t = (i / 720) * Math.PI * 2;
      const r = r0 * (1 + amp * Math.sin(petals * t + k * 0.9) * Math.cos((petals / 3) * t));
      const x = cx + r * Math.cos(t), y = cy + r * Math.sin(t);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function waves(ctx, x0, y0, w, h, { color, lw = 1, rows = 24, freq = 3, amp = 0.35, phase = 0 }) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  const step = h / rows;
  for (let r = 0; r < rows; r++) {
    ctx.beginPath();
    for (let i = 0; i <= 200; i++) {
      const u = i / 200;
      const x = x0 + u * w;
      const y = y0 + r * step + Math.sin(u * Math.PI * 2 * freq + r * 0.35 + phase) * step * amp * 2
        + Math.sin(u * Math.PI * 2 * freq * 2.7 + r * 0.8) * step * amp * 0.6;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function paper(ctx, w, h, seed) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#f4ecda");
  g.addColorStop(1, "#ebe0c8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rand = rng(seed);
  for (let i = 0; i < w * h * 0.004; i++) {
    ctx.fillStyle = `rgba(80,60,30,${0.03 + rand() * 0.05})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 1.5, 1 + rand() * 1.5);
  }
}

// fictional coat of arms: compass star in a double ring
function emblem(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = r * 0.05;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = r * 0.025;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const len = i % 2 ? r * 0.45 : r * 0.72;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.lineTo(cx + Math.cos(a + 0.5) * r * 0.14, cy + Math.sin(a + 0.5) * r * 0.14);
    ctx.lineTo(cx + Math.cos(a - 0.5) * r * 0.14, cy + Math.sin(a - 0.5) * r * 0.14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function fakeQR(ctx, x, y, size, seed) {
  const n = 25, cell = size / n, rand = rng(seed);
  ctx.fillStyle = NAVY;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const finder = (i < 8 && j < 8) || (i > n - 9 && j < 8) || (i < 8 && j > n - 9);
    if (!finder && rand() > 0.5) ctx.fillRect(x + i * cell, y + j * cell, cell + 0.5, cell + 0.5);
  }
  for (const [fi, fj] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    ctx.fillRect(x + fi * cell, y + fj * cell, cell * 7, cell * 7);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x + (fi + 1) * cell, y + (fj + 1) * cell, cell * 5, cell * 5);
    ctx.fillStyle = NAVY;
    ctx.fillRect(x + (fi + 2) * cell, y + (fj + 2) * cell, cell * 3, cell * 3);
  }
}

// ---------- device chrome (Apple HIG · Designing for iPhone Duo) ----------
// Chrome is laid out in WORLD units (metres of the scene) measured from the screen's free edge and its
// vertical centre. The outer screen's free edge lies right over the base's free edge when the phone is
// closed, so a control drawn at the same offsets sits at the same physical spot on both screens:
// opening the phone never moves an action.

// Outer screen: punch-hole camera top-right (measured from the model's own screen texture).
// A Live Activity expands out of it as the Dynamic Island. The inner camera is under the display: never drawn.
export const OUTER_CAMERA = { x: 0.917, y: 0.067, r: 0.034 }; // fractions of canvas width/height, radius of width
const COL = { fromEdge: 0.07, width: 0.13, icon: 0.04 }; // control column on the trailing edge, centred on the camera
// top → bottom: (Dynamic Island) → status bar → toolbar (navigation, primary action, overflow) → pager → tab bar
const COL_Y = {
  time: -0.45, sys: -0.415,
  toolbar: [-0.37, -0.075], back: -0.32, primary: -0.222, more: -0.124,
  pager: [-0.025, 0, 0.025], next: 0.085,
  tabbar: [0.2, 0.55], tabs: [["trip", 0.255], ["map", 0.365], ["stamps", 0.475]],
};
let BG = "#05070d";
setUiStyle(UI_STYLE); // after BG exists; before the control column palette below reads the tokens
// every control is a symbol with a label: the label is what the overflow menu and VoiceOver use
const LABELS = { back: "Back", wallet: "Add to Wallet", share: "Share", more: "More", next: "Hotel", trip: "Trip", map: "Map", stamps: "Stamps" };

function icon(ctx, name, x, y, s, color) {
  const h = s / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = s * 0.09; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  if (name === "back") {
    ctx.moveTo(h * 0.3, -h * 0.75); ctx.lineTo(-h * 0.4, 0); ctx.lineTo(h * 0.3, h * 0.75); ctx.stroke();
  } else if (name === "wallet") {
    ctx.roundRect(-h * 0.85, -h * 0.6, h * 1.7, h * 1.2, h * 0.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-h * 0.85, -h * 0.15); ctx.lineTo(h * 0.85, -h * 0.15); ctx.stroke();
    ctx.beginPath(); ctx.arc(h * 0.45, h * 0.22, h * 0.13, 0, Math.PI * 2); ctx.fill();
  } else if (name === "share") {
    ctx.moveTo(0, -h * 0.85); ctx.lineTo(0, h * 0.2);
    ctx.moveTo(-h * 0.35, -h * 0.5); ctx.lineTo(0, -h * 0.85); ctx.lineTo(h * 0.35, -h * 0.5);
    ctx.moveTo(-h * 0.3, -h * 0.15); ctx.lineTo(-h * 0.7, -h * 0.15); ctx.lineTo(-h * 0.7, h * 0.85);
    ctx.lineTo(h * 0.7, h * 0.85); ctx.lineTo(h * 0.7, -h * 0.15); ctx.lineTo(h * 0.3, -h * 0.15); ctx.stroke();
  } else if (name === "more") {
    for (const dx of [-0.55, 0, 0.55]) { ctx.beginPath(); ctx.arc(dx * h, 0, h * 0.14, 0, Math.PI * 2); ctx.fill(); }
  } else if (name === "next") {
    ctx.moveTo(-h * 0.6, -h * 0.25); ctx.lineTo(0, h * 0.35); ctx.lineTo(h * 0.6, -h * 0.25); ctx.stroke();
  } else if (name === "trip") {
    ctx.roundRect(-h * 0.85, -h * 0.55, h * 1.7, h * 1.1, h * 0.15); ctx.stroke();
    ctx.beginPath(); ctx.setLineDash([h * 0.14, h * 0.14]); ctx.moveTo(h * 0.3, -h * 0.5); ctx.lineTo(h * 0.3, h * 0.5); ctx.stroke(); ctx.setLineDash([]);
  } else if (name === "map") {
    ctx.arc(0, 0, h * 0.8, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, h * 0.35, h * 0.8, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-h * 0.8, 0); ctx.lineTo(h * 0.8, 0); ctx.stroke();
  } else if (name === "stamps") {
    ctx.arc(0, 0, h * 0.8, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, h * 0.45, 0, Math.PI * 2); ctx.stroke();
  } else if (name === "search") {
    ctx.arc(-h * 0.15, -h * 0.15, h * 0.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(h * 0.22, h * 0.22); ctx.lineTo(h * 0.75, h * 0.75); ctx.stroke();
  } else if (name === "plus") {
    ctx.moveTo(-h * 0.7, 0); ctx.lineTo(h * 0.7, 0); ctx.moveTo(0, -h * 0.7); ctx.lineTo(0, h * 0.7); ctx.stroke();
  }
  ctx.restore();
}

// vertical control column; k = canvas px per world unit, (cx, cy) = column centre line, screen centre.
// light = the column sits on passport paper: ink instead of cream, a deeper orange for the selection
const DARK_COL = { fg: PRO ? PRO_T.fg : CREAM, dim: CREAM_DIM, faint: "rgba(241,232,212,0.25)", off: "rgba(241,232,212,0.3)", accent: WARM, capsule: "rgba(241,232,212,0.07)", pill: "rgba(255,176,112,0.16)" };
const LIGHT_COL = { fg: INK, dim: "rgba(31,50,102,0.6)", faint: "rgba(31,50,102,0.25)", off: "rgba(31,50,102,0.3)", accent: "#c8641c", capsule: "rgba(31,50,102,0.08)", pill: "rgba(200,100,28,0.15)" };
function controlColumn(ctx, k, cx, cy, { time, tab = "trip", primary = "wallet", back = true, pager = false, light = false }) {
  const P = light ? LIGHT_COL : DARK_COL;
  const Y = (v) => cy + v * k, s = COL.icon * k, cw = COL.width * k;
  const capsule = ([a, b]) => {
    rr(ctx, cx - cw * 0.4, Y(a), cw * 0.8, (b - a) * k, cw * 0.4);
    ctx.fillStyle = P.capsule; ctx.fill();
  };
  // status bar, stacked: time, then signal + battery
  text(ctx, time, cx, Y(COL_Y.time), { font: `600 ${0.024 * k}px ${UI}`, color: P.fg, align: "center", base: "middle" });
  const sy = Y(COL_Y.sys);
  ctx.fillStyle = P.fg;
  for (let i = 0; i < 4; i++) {
    const bh = (0.005 + i * 0.003) * k;
    ctx.fillRect(cx - 0.03 * k + i * 0.0065 * k, sy + 0.007 * k - bh, 0.0045 * k, bh);
  }
  rr(ctx, cx + 0.002 * k, sy - 0.006 * k, 0.024 * k, 0.013 * k, 0.003 * k);
  ctx.lineWidth = 0.0016 * k; ctx.strokeStyle = P.dim; ctx.stroke();
  rr(ctx, cx + 0.0045 * k, sy - 0.0035 * k, 0.015 * k, 0.008 * k, 0.0018 * k); ctx.fillStyle = P.fg; ctx.fill();

  // toolbar: navigation on top, then the primary action, then the system overflow menu
  capsule(COL_Y.toolbar);
  icon(ctx, "back", cx, Y(COL_Y.back), s, back ? P.fg : P.faint);
  icon(ctx, primary, cx, Y(COL_Y.primary), s, P.accent);
  icon(ctx, "more", cx, Y(COL_Y.more), s, P.fg);

  // pager of the trip's documents (pass · hotel · train) and the swipe to the next one
  if (pager) {
    COL_Y.pager.forEach((v, i) => {
      ctx.fillStyle = i === 0 ? P.fg : P.off;
      ctx.beginPath(); ctx.arc(cx, Y(v), 0.0042 * k, 0, Math.PI * 2); ctx.fill();
    });
    icon(ctx, "next", cx, Y(COL_Y.next), s * 0.8, P.dim);
    text(ctx, LABELS.next, cx, Y(COL_Y.next) + 0.033 * k, { font: `500 ${0.016 * k}px ${UI}`, color: P.dim, align: "center", base: "middle" });
  }

  // tab bar: symbol + label, selected tab on a warm pill
  capsule(COL_Y.tabbar);
  for (const [name, v] of COL_Y.tabs) {
    const on = name === tab;
    if (on) { rr(ctx, cx - cw * 0.33, Y(v) - 0.038 * k, cw * 0.66, 0.088 * k, cw * 0.3); ctx.fillStyle = P.pill; ctx.fill(); }
    icon(ctx, name, cx, Y(v), s, on ? P.accent : P.dim);
    text(ctx, LABELS[name], cx, Y(v) + 0.036 * k, { font: `${on ? 600 : 500} ${0.016 * k}px ${UI}`, color: on ? P.accent : P.dim, align: "center", base: "middle" });
  }
}

// draw a full-bleed panel function into a rounded rect of the screen
function panelInto(ctx, draw, x, y, w, h, r) {
  const tmp = makeCanvas(w, h);
  draw(tmp);
  ctx.save();
  rr(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.drawImage(tmp, x, y);
  ctx.restore();
}

// ---------- outer screen · compact width ----------
// dims = screen size in world units. Content keeps a safe area on the column side; the pass is the
// immersive, non-scrolling content and takes everything left of the column and below the island.
// live: null, or the Live Activity in the island: { title, sub, ring } (ring = progress 0…1, or "done")
const LIVE_BOARDING = { title: "Boarding in 12 min", sub: `Gate ${FLIGHT.gate} · on time`, ring: 0.62 };
const LIVE_LANDED = { title: "Landed in Berlin", sub: `Belt ${HOME_FLIGHT.belt} · ${HOME_FLIGHT.no}`, ring: "done" };
function drawOuter(c, dims, { panel, live = null, ...col }) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, k = w / dims.w;
  ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h);
  const camX = OUTER_CAMERA.x * w, camY = OUTER_CAMERA.y * h, camR = OUTER_CAMERA.r * w;
  const top = live ? camY + 0.06 * k : 0.028 * k;
  const x0 = 0.025 * k, x1 = w - (COL.fromEdge + COL.width / 2 + 0.01) * k;
  if (panel) panelInto(ctx, panel, x0, top, x1 - x0, h - 0.025 * k - top, 0.045 * k);
  controlColumn(ctx, k, w - COL.fromEdge * k, h / 2, col);

  // Live Activity: the Dynamic Island grows out of the camera towards the spine
  if (live) {
    const ih = camR * 2 + 0.018 * k, il = camX - 0.62 * k;
    rr(ctx, il, camY - ih / 2, camX + camR + 0.009 * k - il, ih, ih / 2);
    ctx.fillStyle = "#000"; ctx.fill();
    ctx.fillStyle = WARM;
    ctx.beginPath(); ctx.arc(il + 0.032 * k, camY, 0.008 * k, 0, Math.PI * 2); ctx.fill();
    text(ctx, live.title, il + 0.055 * k, camY - 0.004 * k, { font: `600 ${0.027 * k}px ${UI}` });
    text(ctx, live.sub, il + 0.055 * k, camY + 0.022 * k, { font: `500 ${0.019 * k}px ${UI}`, color: CREAM_DIM });
    const rx = camX - camR - 0.04 * k, ringR = 0.019 * k;
    ctx.lineWidth = 0.0045 * k;
    ctx.strokeStyle = live.ring === "done" ? WARM : "rgba(255,176,112,0.25)";
    ctx.beginPath(); ctx.arc(rx, camY, ringR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = WARM;
    if (live.ring === "done") { // a tick: the trip's last leg is complete
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(rx - 0.008 * k, camY + 0.0005 * k); ctx.lineTo(rx - 0.002 * k, camY + 0.0065 * k); ctx.lineTo(rx + 0.009 * k, camY - 0.006 * k); ctx.stroke();
      ctx.lineCap = "butt";
    } else { ctx.beginPath(); ctx.arc(rx, camY, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * live.ring); ctx.stroke(); }
  }
  // the camera itself: always visible
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.arc(camX, camY, camR, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#141826";
  ctx.beginPath(); ctx.arc(camX - camR * 0.25, camY - camR * 0.25, camR * 0.33, 0, Math.PI * 2); ctx.fill();
}

// ---------- inner screen · regular width, split arrangement ----------
// primary (list) on the leading side, secondary (detail) on the trailing side, controls on the trailing edge.
// t = 0 partly folded: equal panels, a reserved region straddles the fold. t = 1 flat: narrower list, wider detail.
const RESERVED = 0.05; // half width of the reserved region at the fold, world units (= the screen's bend strip)
function innerRects(dims, w, h, t, pages) {
  const k = w / dims.w, fold = w / 2, colL = w - (COL.fromEdge + COL.width / 2 + 0.01) * k;
  let lx0, lx1, rx0;
  if (pages) {
    // passport spread at 180°: one page per half, the spine is the gutter
    [lx0, lx1, rx0] = [0.03 * k, fold - 0.012 * k, fold + 0.012 * k];
  } else {
    const wp = colL - (fold + RESERVED * k); // equal panel width when partly folded
    const a = [fold - RESERVED * k - wp, fold - RESERVED * k, fold + RESERVED * k];
    const b = [0.03 * k, 0.55 * k, 0.57 * k];
    [lx0, lx1, rx0] = a.map((v, i) => v + (b[i] - v) * t);
  }
  const y0 = h / 2 - 0.55 * k, ph = 1.1 * k;
  return { k, fold, colL, lx0, lx1, rx0, y0, ph, colX: w - COL.fromEdge * k };
}
function drawInner(c, dims, { left, right, t = 0, pages = false, light = false, ...col }) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height;
  const R = innerRects(dims, w, h, t, pages);
  if (light) paper(ctx, w, h, 5);
  else { ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h); }
  const r = 0.035 * R.k;
  panelInto(ctx, left, R.lx0, R.y0, R.lx1 - R.lx0, R.ph, r);
  panelInto(ctx, right, R.rx0, R.y0, R.colL - R.rx0, R.ph, r);
  controlColumn(ctx, R.k, R.colX, h / 2, { light, ...col });
}

// ---------- panels (each fills the canvas it is given) ----------

// the boarding pass: same panel on the outer screen and as the inner secondary panel
function drawPassPanel(c) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height;
  const g = ctx.createLinearGradient(0, 0, w * 0.4, h);
  g.addColorStop(0, PRO ? PRO_T.dayIn : NAVY_2); // same depth step as the other panels
  g.addColorStop(1, PRO ? PRO_T.dayOut : NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // content column never gets wider than the pass's own proportions; QR is anchored to the bottom
  const cw = Math.min(w, h / 1.4), u = cw / 100;
  waves(ctx, 0, 0, w, h * 0.45, { color: PRO ? "rgba(241,236,226,0.05)" : "rgba(255,255,255,0.045)", rows: 30, lw: u * 0.12 });
  if (PRO) {
    // tear line: two half-circle notches cut into the pass, like a printed ticket
    const ny = h - 9 * u - 30 * u - 7 * u;
    ctx.save(); ctx.globalCompositeOperation = "destination-out";
    for (const nx of [0, w]) { ctx.beginPath(); ctx.arc(nx, ny, 3.2 * u, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.save();
  ctx.translate((w - cw) / 2, 0);
  const top = 4 * u;
  text(ctx, FLIGHT.airline, 8 * u, top + 5 * u, PRO ? { font: `600 ${3 * u}px ${MONO}`, color: ACCENT, spacing: 0.5 * u } : { font: `700 ${3 * u}px ${UI}`, color: CREAM_DIM, spacing: 0.5 * u });
  text(ctx, FLIGHT.from.code, 8 * u, top + 22 * u, { font: `${PRO ? 500 : 700} ${15 * u}px ${MONO}`, color: PRO ? PRO_T.fg : CREAM });
  text(ctx, FLIGHT.to.code, 92 * u, top + 22 * u, { font: `${PRO ? 500 : 700} ${15 * u}px ${MONO}`, color: PRO ? PRO_T.fg : CREAM, align: "right" });
  text(ctx, FLIGHT.from.city, 8 * u, top + 29 * u, { font: `500 ${3.6 * u}px ${UI}`, color: CREAM_DIM });
  text(ctx, FLIGHT.to.city, 92 * u, top + 29 * u, { font: `500 ${3.6 * u}px ${UI}`, color: CREAM_DIM, align: "right" });
  ctx.setLineDash([u, u]);
  ctx.strokeStyle = "rgba(241,232,212,0.4)";
  ctx.lineWidth = 0.3 * u;
  ctx.beginPath(); ctx.moveTo(38 * u, top + 16 * u); ctx.lineTo(62 * u, top + 16 * u); ctx.stroke();
  ctx.setLineDash([]);
  text(ctx, "✈", 50 * u, top + 17.4 * u, { font: `${5 * u}px ${UI}`, color: PRO ? CREAM_DIM : WARM, align: "center" });
  const cells = PRO ? [["Flight", FLIGHT.no], ["Gate", FLIGHT.gate], ["Seat", FLIGHT.seat], ["Boards", FLIGHT.boards]]
    : [["FLIGHT", FLIGHT.no], ["GATE", FLIGHT.gate], ["SEAT", FLIGHT.seat], ["BOARDS", FLIGHT.boards]];
  cells.forEach(([key, v], i) => {
    const x = 8 * u + (i % 2) * 44 * u, y = top + 40 * u + Math.floor(i / 2) * 13 * u;
    text(ctx, key, x, y, PRO ? { font: `600 ${3.2 * u}px ${UI}`, color: CREAM_DIM } : { font: `600 ${2.8 * u}px ${UI}`, color: CREAM_DIM, spacing: 0.4 * u });
    text(ctx, v, x, y + 8 * u, { font: `${PRO ? 500 : 700} ${7 * u}px ${MONO}`, color: PRO ? PRO_T.fg : i === 1 ? WARM : CREAM });
  });
  const qs = 30 * u, qx = 50 * u - qs / 2, qy = h - 9 * u - qs, py = qy - 7 * u;
  ctx.setLineDash([1.4 * u, 1.4 * u]);
  ctx.strokeStyle = "rgba(241,232,212,0.25)";
  ctx.beginPath(); ctx.moveTo(6 * u, py); ctx.lineTo(94 * u, py); ctx.stroke();
  ctx.setLineDash([]);
  rr(ctx, qx - 2.5 * u, qy - 2.5 * u, qs + 5 * u, qs + 5 * u, 3 * u);
  ctx.fillStyle = "#fff"; ctx.fill();
  fakeQR(ctx, qx, qy, qs, 7);
  ctx.restore();
}

// primary: the trip as a list. sel = -1 → the flight (its pass is the detail), else a day index.
// The list's own actions (search, add) sit in its header, next to the content they act on.
function drawTripList(c, sel) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = w / 100;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, PRO ? PRO_T.listTop : "#0f1631");
  g.addColorStop(1, PRO ? PRO_T.listBot : "#080c1a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  text(ctx, "Trip", 7 * u, 14 * u, { font: `${PRO ? 700 : 600} ${7 * u}px ${UI}`, spacing: PRO ? -0.15 * u : 0 });
  icon(ctx, "search", 80 * u, 11.5 * u, 5.5 * u, CREAM_DIM);
  icon(ctx, "plus", 91 * u, 11.5 * u, 5.5 * u, CREAM_DIM);
  text(ctx, "Berlin · 03 – 10 May · 8 days", 7 * u, 21 * u, { font: PRO ? `500 ${3.4 * u}px ${UI}` : `500 ${3.2 * u}px ${MONO}`, color: CREAM_DIM });

  const items = [
    { date: FLIGHT.no, title: `${FLIGHT.from.code} → ${FLIGHT.to.code}`, meta: FLIGHT.dep, flight: true },
    ...DAYS.map((d, i) => ({ date: d.date, title: d.city, meta: `Day ${i + 1}` })),
  ];
  const y0 = 28 * u, rowH = Math.min(14 * u, (h - y0 - 5 * u) / items.length), x = 10 * u;
  const selRow = sel + 1;
  ctx.lineWidth = 0.45 * u;
  ctx.strokeStyle = "rgba(241,232,212,0.18)";
  ctx.beginPath(); ctx.moveTo(x, y0 + rowH / 2); ctx.lineTo(x, y0 + rowH * (items.length - 0.5)); ctx.stroke();
  items.forEach((it, i) => {
    const y = y0 + i * rowH + rowH / 2, on = i === selRow, past = i < selRow;
    if (on) { rr(ctx, 3 * u, y - rowH * 0.42, 94 * u, rowH * 0.84, 3 * u); ctx.fillStyle = PRO ? PRO_T.sel : "rgba(255,176,112,0.12)"; ctx.fill(); }
    if (it.flight) {
      text(ctx, "✈", x, y + 1.3 * u, { font: `${4 * u}px ${UI}`, color: on ? WARM : CREAM_DIM, align: "center" });
    } else {
      ctx.beginPath(); ctx.arc(x, y, on ? 1.8 * u : 1.1 * u, 0, Math.PI * 2);
      const dot = PRO ? (on ? WARM : past ? PRO_T.dim : PRO_T.listBot) : (on || past ? WARM : "#0b1020");
      ctx.fillStyle = dot; ctx.fill();
      ctx.lineWidth = 0.4 * u; ctx.strokeStyle = PRO ? (on ? WARM : PRO_T.faint) : (on || past ? WARM : "rgba(241,232,212,0.5)"); ctx.stroke();
    }
    if (PRO) {
      // flight number and departure time are document data (mono); dates and days are prose
      const mono = it.flight;
      text(ctx, it.date, 17 * u, y + 1.2 * u, { font: `500 ${(mono ? 3.0 : 3.3) * u}px ${mono ? MONO : UI}`, color: CREAM_DIM });
      text(ctx, it.title, 37 * u, y + 1.5 * u, { font: `${on ? 600 : 500} ${4.4 * u}px ${UI}`, color: on ? PRO_T.fg : "rgba(241,236,226,0.86)" });
      text(ctx, it.meta, 94 * u, y + 1.2 * u, { font: `500 ${(mono ? 3.0 : 3.2) * u}px ${mono ? MONO : UI}`, color: CREAM_DIM, align: "right" });
      return;
    }
    text(ctx, it.date, 17 * u, y + 1.2 * u, { font: `500 ${3.1 * u}px ${MONO}`, color: on ? WARM : CREAM_DIM });
    text(ctx, it.title, 37 * u, y + 1.5 * u, { font: `${on ? 700 : 500} ${4.3 * u}px ${UI}`, color: on ? CREAM : "rgba(241,232,212,0.78)" });
    text(ctx, it.meta, 94 * u, y + 1.2 * u, { font: `500 ${2.9 * u}px ${MONO}`, color: CREAM_DIM, align: "right" });
  });
}

// secondary: the selected day
function drawDayPanel(c, day = ACTIVE_DAY) {
  const info = DAY_INFO[day];
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = Math.min(w, h / 1.4) / 100;
  const g = ctx.createRadialGradient(w * 0.2, h * 0.3, 0, w * 0.2, h * 0.3, h * 0.9);
  g.addColorStop(0, PRO ? PRO_T.dayIn : "#1b2650");
  g.addColorStop(1, PRO ? PRO_T.dayOut : "#070a14");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (!PRO) waves(ctx, 0, h * 0.8, w, h * 0.2, { color: "rgba(255,255,255,0.035)", rows: 14, lw: 0.15 * u });
  if (PRO) return drawDayPanelPro(ctx, w, h, u, day, info);
  const L = 8 * u, R = w - 8 * u, bw = R - L;
  text(ctx, `DAY ${day + 1} OF ${DAYS.length}`, L, 12 * u, { font: `500 ${4 * u}px ${MONO}`, color: WARM, spacing: 0.3 * u });
  text(ctx, DAYS[day].city, L, 29 * u, { font: `700 ${15 * u}px ${UI}`, spacing: -0.3 * u });
  text(ctx, info.weather, L, 37 * u, { font: `500 ${4 * u}px ${UI}`, color: CREAM_DIM });

  // trip progress along the route
  const p = (day + 0.5) / DAYS.length, y = 54 * u;
  text(ctx, `${Math.round(p * 100)}% of the trip`, L, y - 5 * u, { font: `500 ${3.4 * u}px ${MONO}`, color: CREAM_DIM });
  rr(ctx, L, y, bw, 1.1 * u, u); ctx.fillStyle = "rgba(241,232,212,0.15)"; ctx.fill();
  rr(ctx, L, y, bw * p, 1.1 * u, u); ctx.fillStyle = WARM; ctx.fill();
  const codes = ["BER", "LIS", "OPO", "MAD", "BCN", "MRS", "MIL", "BER"];
  codes.forEach((code, i) => {
    const ci = Math.max(1, day); // days 1–2 are both Lisbon
    const x = L + (i / (codes.length - 1)) * bw, now = i === ci, past = i < ci;
    ctx.fillStyle = now || past ? WARM : "rgba(241,232,212,0.35)";
    ctx.beginPath(); ctx.arc(x, y + 0.55 * u, now ? 1.7 * u : 0.9 * u, 0, Math.PI * 2); ctx.fill();
    text(ctx, code, x, y + 7 * u, { font: `${now ? 700 : 500} ${2.6 * u}px ${MONO}`, color: now ? CREAM : CREAM_DIM, align: "center" });
  });

  // today
  const plan = info.plan;
  text(ctx, "TODAY", L, 74 * u, { font: `600 ${2.8 * u}px ${UI}`, color: CREAM_DIM, spacing: 0.4 * u });
  plan.forEach(([t, s], i) => {
    const yy = 82 * u + i * 8 * u;
    text(ctx, t, L, yy, { font: `500 ${3.3 * u}px ${MONO}`, color: WARM });
    text(ctx, s, L + 15 * u, yy, { font: `500 ${4 * u}px ${UI}` });
  });

  // what's next, anchored to the bottom
  const cards = [info.stay, info.next];
  cards.forEach(([key, t1, t2], i) => {
    const cy = h - 34 * u + i * 16 * u;
    rr(ctx, L - 2 * u, cy, bw + 4 * u, 14 * u, 3.5 * u);
    ctx.fillStyle = "rgba(241,232,212,0.06)"; ctx.fill();
    text(ctx, key, L + 3 * u, cy + 5.4 * u, { font: `600 ${2.8 * u}px ${UI}`, color: WARM, spacing: 0.3 * u });
    text(ctx, t1, L + 3 * u, cy + 10.6 * u, { font: `600 ${4.2 * u}px ${UI}` });
    text(ctx, t2, R - 3 * u, cy + 10.6 * u, { font: `500 ${3.2 * u}px ${MONO}`, color: CREAM_DIM, align: "right" });
  });
}

// premium proposal of the day panel: four text styles, orange only for "now"
function drawDayPanelPro(ctx, w, h, u, day, info) {
  const L = 8 * u, R = w - 8 * u, bw = R - L, T = PRO_T;
  text(ctx, `Day ${day + 1} of ${DAYS.length}`, L, 12 * u, { font: `600 ${3.4 * u}px ${UI}`, color: CREAM_DIM }); // caption
  text(ctx, DAYS[day].city, L, 29 * u, { font: `700 ${15.5 * u}px ${UI}`, color: T.fg, spacing: -0.55 * u }); // large title
  text(ctx, info.weather, L, 37 * u, { font: `500 ${4 * u}px ${UI}`, color: CREAM_DIM }); // body, secondary

  const p = (day + 0.5) / DAYS.length, y = 54 * u;
  text(ctx, `${Math.round(p * 100)}% of the trip`, L, y - 5 * u, { font: `500 ${3.3 * u}px ${UI}`, color: CREAM_DIM });
  rr(ctx, L, y, bw, 0.8 * u, u); ctx.fillStyle = "rgba(255,255,255,0.1)"; ctx.fill();
  rr(ctx, L, y, bw * p, 0.8 * u, u); ctx.fillStyle = "rgba(241,236,226,0.55)"; ctx.fill();
  const codes = ["BER", "LIS", "OPO", "MAD", "BCN", "MRS", "MIL", "BER"];
  codes.forEach((code, i) => {
    const ci = Math.max(1, day);
    const x = L + (i / (codes.length - 1)) * bw, now = i === ci, past = i < ci;
    ctx.fillStyle = now ? WARM : past ? "rgba(241,236,226,0.7)" : "rgba(255,255,255,0.22)";
    ctx.beginPath(); ctx.arc(x, y + 0.4 * u, now ? 1.6 * u : 0.8 * u, 0, Math.PI * 2); ctx.fill();
    if (now) { ctx.lineWidth = 0.5 * u; ctx.strokeStyle = "rgba(255,176,112,0.35)"; ctx.beginPath(); ctx.arc(x, y + 0.4 * u, 2.8 * u, 0, Math.PI * 2); ctx.stroke(); }
    text(ctx, code, x, y + 7 * u, { font: `${now ? 700 : 500} ${2.6 * u}px ${MONO}`, color: now ? T.fg : "rgba(241,236,226,0.45)", align: "center" });
  });

  text(ctx, "Today", L, 74 * u, { font: `600 ${3.4 * u}px ${UI}`, color: CREAM_DIM });
  info.plan.forEach(([t, s], i) => {
    const yy = 82 * u + i * 8 * u;
    text(ctx, t, L, yy, { font: `500 ${3.3 * u}px ${MONO}`, color: CREAM_DIM });
    text(ctx, s, L + 15 * u, yy, { font: `500 ${4 * u}px ${UI}`, color: T.fg });
  });

  [info.stay, info.next].forEach(([key, t1, t2], i) => {
    const cy = h - 34 * u + i * 16 * u, x = L - 2 * u, cw = bw + 4 * u;
    rr(ctx, x, cy, cw, 14 * u, 3.5 * u); ctx.fillStyle = T.card; ctx.fill();
    // a hairline of light along the top edge: the card is lifted, not tinted
    ctx.save(); rr(ctx, x, cy, cw, 14 * u, 3.5 * u); ctx.clip();
    ctx.strokeStyle = T.hair; ctx.lineWidth = 0.35 * u; rr(ctx, x, cy + 0.15 * u, cw, 14 * u, 3.5 * u); ctx.stroke(); ctx.restore();
    const cap = key.charAt(0) + key.slice(1).toLowerCase();
    text(ctx, cap, L + 3 * u, cy + 5.4 * u, { font: `600 ${3.1 * u}px ${UI}`, color: CREAM_DIM });
    text(ctx, t1, L + 3 * u, cy + 10.6 * u, { font: `600 ${4.2 * u}px ${UI}`, color: T.fg });
    text(ctx, t2, R - 3 * u, cy + 10.6 * u, { font: `500 ${3.3 * u}px ${UI}`, color: CREAM_DIM, align: "right" });
  });
}

// final: the arrival pass, the mirror of the boarding pass (same tokens, grid and type)
const homeGeom = (w, h) => { const cw = Math.min(w, h / 1.4), u = cw / 100; return { cw, u, top: 4 * u, btnH: 11 * u, btnY: h - 9 * u - 11 * u }; };
function drawHomePanel(c) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height;
  const { cw, u, top, btnH, btnY } = homeGeom(w, h);
  const g = ctx.createLinearGradient(0, 0, w * 0.4, h);
  g.addColorStop(0, PRO_T.dayIn); g.addColorStop(1, PRO_T.dayOut);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  waves(ctx, 0, 0, w, h * 0.45, { color: "rgba(241,236,226,0.05)", rows: 30, lw: u * 0.12 });
  ctx.save();
  ctx.translate((w - cw) / 2, 0);
  text(ctx, "WELCOME HOME", 8 * u, top + 5 * u, { font: `600 ${3 * u}px ${MONO}`, color: ACCENT, spacing: 0.5 * u });
  text(ctx, "Berlin", 8 * u, top + 22 * u, { font: `700 ${15.5 * u}px ${UI}`, color: PRO_T.fg, spacing: -0.55 * u });
  text(ctx, "From Milan · MXP → BER", 8 * u, top + 29 * u, { font: `500 ${3.6 * u}px ${UI}`, color: CREAM_DIM });
  const cells = [["Flight", HOME_FLIGHT.no], ["Landed", HOME_FLIGHT.landed], ["Days", String(DAYS.length)], ["Stamps", String(STAMPS.length + 1)]];
  cells.forEach(([key, v], i) => {
    const x = 8 * u + (i % 2) * 44 * u, y = top + 40 * u + Math.floor(i / 2) * 13 * u;
    text(ctx, key, x, y, { font: `600 ${3.2 * u}px ${UI}`, color: CREAM_DIM });
    text(ctx, v, x, y + 8 * u, { font: `500 ${7 * u}px ${MONO}`, color: PRO_T.fg });
  });
  // a thin guilloche where the boarding pass had its QR: the page the last stamp lands on
  const oy = (top + 66 * u + btnY) / 2, oR = Math.min(26 * u, (btnY - top - 66 * u) * 0.46);
  // low amplitude, many loops: a woven ring like a banknote's, not a starburst
  rosette(ctx, 50 * u, oy, oR, { color: "rgba(241,236,226,0.15)", lw: 0.12 * u, loops: 9, petals: 40, amp: 0.06 });
  rosette(ctx, 50 * u, oy, oR * 0.62, { color: "rgba(241,236,226,0.1)", lw: 0.1 * u, loops: 6, petals: 30, amp: 0.05 });
  // primary action: a filled pill in the accent
  rr(ctx, 8 * u, btnY, 84 * u, btnH, btnH / 2); ctx.fillStyle = ACCENT; ctx.fill();
  text(ctx, "Close the trip", 50 * u, btnY + btnH / 2, { font: `600 ${4.2 * u}px ${UI}`, color: "#1a0f05", align: "center", base: "middle" });
  ctx.restore();
}
// where the touch and the stamp land on the outer home screen, in canvas fractions (u → right, v → down)
export function outerHomeSpots(dims) {
  const k = 1, w = dims.w, h = dims.h, x0 = 0.025 * k, top = 0.028 * k;
  const x1 = w - (COL.fromEdge + COL.width / 2 + 0.01) * k, pw = x1 - x0, ph = h - 0.025 * k - top;
  const { u, btnH, btnY } = homeGeom(pw, ph), oy = (4 * u + 66 * u + btnY) / 2;
  return { button: { u: (x0 + pw / 2) / w, v: (top + btnY + btnH / 2) / h }, stamp: { u: (x0 + pw / 2) / w, v: (top + oy) / h }, unit: u / w };
}
// ---------- the screens the scene uses ----------
// One app, two widths. Closed: the pass (detail). Open: the trip list + the same pass beside it.
// A day and the stamps are reached by navigation (list selection, Stamps tab), never by unfolding.

// one clock on both screens: the status bar is the same at every angle
const STATUS_TIME = "06:28";
export const outerBoarding = (c, dims) =>
  drawOuter(c, dims, { panel: drawPassPanel, live: LIVE_BOARDING, time: STATUS_TIME, tab: "trip", primary: "wallet", pager: true });
export const outerHome = (c, dims) =>
  drawOuter(c, dims, { panel: drawHomePanel, time: HOME_FLIGHT.status, tab: "trip", primary: "share", back: false });
// Always-On Display after the trip: black, a thin clock, one line, a tiny BER stamp; no controls.
// Drawn at full brightness; the scene dims it to ~35 % and lets it breathe.
export function outerAod(c, dims) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, k = w / dims.w;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
  const cx = w * 0.46;
  text(ctx, "23:14", cx, h * 0.36, { font: `200 ${0.25 * k}px "Inter", ${UI}`, color: CREAM, align: "center", base: "middle", spacing: -0.006 * k });
  text(ctx, "See you elsewhere.", cx, h * 0.36 + 0.17 * k, { font: `500 ${0.04 * k}px ${UI}`, color: CREAM, align: "center", base: "middle" });
  // the last stamp of the trip, small, in the accent ink, like the passport's round stamps
  const sx = w - 0.11 * k, sy = h - 0.1 * k, r = 0.028 * k; // ~32 px across at a 1440 px window
  ctx.save();
  ctx.translate(sx, sy); ctx.rotate(-0.18);
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 0.003 * k;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 0.0018 * k;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2); ctx.stroke();
  text(ctx, "BER", 0, -0.0015 * k, { font: `700 ${0.0135 * k}px ${MONO}`, color: ACCENT, align: "center", base: "middle" });
  text(ctx, "10.05", 0, 0.0105 * k, { font: `500 ${0.0058 * k}px ${MONO}`, color: ACCENT, align: "center", base: "middle" });
  ctx.restore();
  // worn ink on the stamp only
  const rand = rng(41);
  ctx.save(); ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 160; i++) { const a = rand() * Math.PI * 2, d = rand() * r * 1.1; ctx.globalAlpha = 0.3 + rand() * 0.6; ctx.fillRect(sx + Math.cos(a) * d, sy + Math.sin(a) * d, 0.0016 * k, 0.0016 * k); }
  ctx.restore();
  // the camera stays: it is hardware
  const camX = OUTER_CAMERA.x * w, camY = OUTER_CAMERA.y * h, camR = OUTER_CAMERA.r * w;
  ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(camX, camY, camR, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#141826"; ctx.beginPath(); ctx.arc(camX - camR * 0.25, camY - camR * 0.25, camR * 0.33, 0, Math.PI * 2); ctx.fill();
}
// just landed: only the Live Activity, the screen below it still empty
export const outerLanded = (c, dims) =>
  drawOuter(c, dims, { panel: null, live: LIVE_LANDED, time: HOME_FLIGHT.status, tab: "trip", primary: "share", back: false });

// the inner screen, drawn from UI state: v = { tab, day, arrived }, t = split (layout from the angle)
export function innerView(c, dims, v, t) {
  const sel = v.day;
  if (v.tab === "archive") {
    return drawInner(c, dims, {
      left: drawArchiveLeft, right: (p) => drawPassportRight(p, dims, true, { all: true, page: "12" }), pages: true, light: true,
      time: HOME_FLIGHT.status, tab: "stamps", primary: "share", back: false,
    });
  }
  if (v.tab === "stamps") {
    return drawInner(c, dims, {
      left: drawPassportLeft, right: (p) => drawPassportRight(p, dims, v.arrived), pages: true, light: true,
      time: STATUS_TIME, tab: "stamps", primary: "share", back: false,
    });
  }
  const right = v.tab === "map" ? (p) => drawMapPanel(p, sel) : sel >= 0 ? (p) => drawDayPanel(p, sel) : drawPassPanel;
  const trip = v.tab === "trip" && sel < 0;
  drawInner(c, dims, {
    left: (p) => drawTripList(p, sel), right, t, time: STATUS_TIME, tab: v.tab,
    primary: trip ? "wallet" : "share", back: sel >= 0, pager: trip,
  });
}

// ---------- hit zones, in fractions of the inner canvas (u → right, v → down) ----------
export function innerHit(dims, v, t, u, vv) {
  const w = dims.w, h = dims.h; // work in world units: k = 1
  const R = innerRects(dims, w, h, t, isPages(v.tab));
  const x = u * w, y = vv * h, cy = h / 2;
  // control column: tabs and the back button
  if (Math.abs(x - R.colX) < COL.width / 2) {
    for (const [name, yy] of COL_Y.tabs) if (Math.abs(y - (cy + yy)) < 0.05) return { type: "tab", name };
    if (Math.abs(y - (cy + COL_Y.back)) < 0.045) return { type: "back" };
    return null;
  }
  if (v.tab === "stamps") {
    // stamps on the right page
    const list = stampsFor(v.arrived);
    for (const st of list) {
      const sx = R.fold + st.u * (w / 2), sy = st.v * h;
      if (Math.hypot(x - sx, y - sy) < 0.13) return { type: "stamp", index: STAMPS.indexOf(st) };
    }
    return null;
  }
  // trip list rows (same maths as drawTripList, in the left panel)
  if (x > R.lx0 && x < R.lx1 && y > R.y0 && y < R.y0 + R.ph) {
    const pw = R.lx1 - R.lx0, uu = pw / 100, top = 28 * uu, n = DAYS.length + 1;
    const rowH = Math.min(14 * uu, (R.ph - top - 5 * uu) / n);
    const i = Math.floor((y - R.y0 - top) / rowH);
    if (i >= 0 && i < n) return { type: "day", index: i - 1 };
  }
  return null;
}
// screen position of a tab / stamp, for the touch indicator (fractions)
export function innerSpot(dims, v, t, what) {
  const w = dims.w, h = dims.h, R = innerRects(dims, w, h, t, isPages(v.tab));
  if (what.tab) {
    const yy = COL_Y.tabs.find(([n]) => n === what.tab)[1];
    return { u: R.colX / w, v: (h / 2 + yy) / h };
  }
  if (what.day !== undefined) {
    // centre of the row in the trip list (same maths as innerHit / drawTripList)
    const pw = R.lx1 - R.lx0, uu = pw / 100, top = 28 * uu, n = DAYS.length + 1;
    const rowH = Math.min(14 * uu, (R.ph - top - 5 * uu) / n);
    return { u: (R.lx0 + pw * 0.45) / w, v: (R.y0 + top + (what.day + 1.5) * rowH) / h };
  }
  const st = STAMPS[what.stamp];
  return { u: (R.fold + st.u * (w / 2)) / w, v: st.v };
}
// where the detail panel begins (fraction of the screen width): left of it is the list, which
// shows a new selection at once; only the detail cross-fades
// where the day panel's city name sits, in screen fractions (u → right, v → down), and its unit u in
// fractions of the screen height: the split-flap overlay draws over exactly this box
export function innerTitleBox(dims, t) {
  const R = innerRects(dims, dims.w, dims.h, t, false);
  const pw = R.colL - R.rx0, u = Math.min(pw, R.ph / 1.4) / 100;
  return {
    u0: (R.rx0 + 7 * u) / dims.w, u1: (R.colL - 4 * u) / dims.w,
    v0: (R.y0 + 14 * u) / dims.h, v1: (R.y0 + 34 * u) / dims.h, unit: u / dims.h,
  };
}
// the city name as a split-flap board: letters roll from the old name to the new, settling left → right.
// p 0…1; the canvas covers innerTitleBox; transparent around the glyphs
const FLAP_CHARS = "abcdefghiklmnoprstuvwyz";
export function drawFlapTitle(c, from, to, p) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = h / 20; // the box is 20 u tall
  ctx.clearRect(0, 0, w, h);
  ctx.font = `700 ${15.5 * u}px ${UI}`;
  ctx.letterSpacing = `${-0.55 * u}px`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const n = Math.max(from.length, to.length);
  const adv = (s, i) => ctx.measureText(s.slice(0, i)).width;
  const avg = ctx.measureText(to).width / Math.max(1, to.length);
  const x0 = 1 * u, base = 15 * u;
  for (let i = 0; i < n; i++) {
    const x = i < to.length ? x0 + adv(to, i) : x0 + adv(to, to.length) + (i - to.length) * avg;
    // each letter: 3 flips; the first starts at once, the last letter settles at p = 1
    const start = 0.05 + 0.5 * (n > 1 ? i / (n - 1) : 0);
    const q = Math.min(1, Math.max(0, (p - start) / 0.45));
    const steps = [from[i] ?? "", FLAP_CHARS[(i * 7 + 3) % FLAP_CHARS.length], FLAP_CHARS[(i * 11 + 5) % FLAP_CHARS.length], to[i] ?? ""];
    const k = q >= 1 ? 3 : Math.min(2, Math.floor(q * 3));
    let ch = steps[k];
    if (i === 0 && k > 0 && k < 3) ch = ch.toUpperCase();
    const sub = q >= 1 ? 1 : (q * 3) % 1;
    // a flip: the glyph drops in from above its cell, like the next flap falling
    const dy = q > 0 && q < 1 ? (sub - 1) * 0.35 * 15.5 * u : 0;
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 0.5 * u, 0, avg * 1.6, h); ctx.clip();
    ctx.globalAlpha = q > 0 && q < 1 ? 0.35 + 0.65 * sub : 1;
    ctx.fillStyle = PRO ? PRO_T.fg : CREAM;
    ctx.fillText(ch, x, base + dy);
    ctx.restore();
  }
  ctx.letterSpacing = "0px";
}
// panel edges of the inner split t in screen fractions: [list left, list right, detail left, detail right]
export function innerPanelsU(dims, t) {
  const R = innerRects(dims, dims.w, dims.h, t, false);
  return [R.lx0, R.lx1, R.rx0, R.colL].map((x) => x / dims.w);
}
export function innerDetailU(dims, t) {
  const R = innerRects(dims, dims.w, dims.h, t, false);
  return (R.lx1 + R.rx0) / 2 / dims.w;
}
// which stamps are on the page: past cities, plus the arrival once it has pressed in
const stampsFor = (arrived) => STAMPS.filter((s) => ["LIS", "OPO", "MAD", "BCN"].includes(s.code) || (arrived && s.code === ARRIVAL.code));
export const arrivalStamp = () => STAMPS.findIndex((s) => s.code === ARRIVAL.code);

// ---------- map tab: the route on an engraved map ----------
let LAND = null;
export async function loadLand() {
  try { LAND = await (await fetch("/land.json")).json(); } catch { LAND = []; }
}
const MAP_BOX = { lon: [-11, 17], lat: [35.5, 55] };
function drawMapPanel(c, sel) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = w / 100;
  const MAP_BG = PRO ? "#0e121b" : "#0d1b3a";
  ctx.fillStyle = MAP_BG; ctx.fillRect(0, 0, w, h);
  // keep the map's aspect (cos of mid latitude), centred in the panel
  const midLat = (MAP_BOX.lat[0] + MAP_BOX.lat[1]) / 2, kx = Math.cos((midLat * Math.PI) / 180);
  const spanX = (MAP_BOX.lon[1] - MAP_BOX.lon[0]) * kx, spanY = MAP_BOX.lat[1] - MAP_BOX.lat[0];
  const sc = Math.min((w * 0.94) / spanX, (h * 0.8) / spanY);
  const ox = (w - spanX * sc) / 2, oy = h * 0.14 + (h * 0.84 - spanY * sc) / 2;
  const P = ([lon, lat]) => [ox + (lon - MAP_BOX.lon[0]) * kx * sc, oy + (MAP_BOX.lat[1] - lat) * sc];
  // graticule underlay
  ctx.strokeStyle = "rgba(239,230,210,0.12)"; ctx.lineWidth = 0.2 * u;
  for (let lon = -10; lon <= 15; lon += 5) { ctx.beginPath(); ctx.moveTo(...P([lon, MAP_BOX.lat[0]])); ctx.lineTo(...P([lon, MAP_BOX.lat[1]])); ctx.stroke(); }
  for (let lat = 40; lat <= 55; lat += 5) { ctx.beginPath(); ctx.moveTo(...P([MAP_BOX.lon[0], lat])); ctx.lineTo(...P([MAP_BOX.lon[1], lat])); ctx.stroke(); }
  // land: engraving lines at 30° inside the coastline
  if (LAND?.length) {
    ctx.save();
    ctx.beginPath();
    for (const poly of LAND) for (const ring of poly) {
      if (!ring.some(([lon, lat]) => lon > -15 && lon < 25 && lat > 30 && lat < 60)) continue;
      ring.forEach((pt, i) => (i ? ctx.lineTo(...P(pt)) : ctx.moveTo(...P(pt))));
      ctx.closePath();
    }
    ctx.save(); ctx.clip("evenodd");
    ctx.strokeStyle = "rgba(239,230,210,0.75)"; ctx.lineWidth = 0.28 * u;
    const step = 1.15 * u, tan = Math.tan(Math.PI / 6);
    for (let x0 = -h; x0 < w + h; x0 += step / Math.cos(Math.PI / 6)) { ctx.beginPath(); ctx.moveTo(x0, h); ctx.lineTo(x0 + h / tan, 0); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = "rgba(239,230,210,0.5)"; ctx.lineWidth = 0.2 * u; ctx.stroke();
    ctx.restore();
  }
  // route: travelled in orange, ahead dashed cream; ROUTE[0] is the Berlin departure
  const ci = sel < 0 ? 0 : Math.max(1, sel); // route index of the selected day (days 1–2 are both Lisbon)
  const pts = ROUTE.map(P);
  ctx.lineCap = "round";
  ctx.setLineDash([1.6 * u, 1.3 * u]); ctx.strokeStyle = "rgba(239,230,210,0.85)"; ctx.lineWidth = 0.45 * u;
  ctx.beginPath(); pts.slice(ci).forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke();
  ctx.setLineDash([]);
  if (ci > 0) {
    ctx.beginPath(); pts.slice(0, ci + 1).forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    if (PRO) { ctx.strokeStyle = PRO_T.fg; ctx.lineWidth = 0.6 * u; ctx.stroke(); } // travelled: solid; only "now" is orange
    else {
      ctx.strokeStyle = "rgba(255,154,60,0.3)"; ctx.lineWidth = 2 * u; ctx.stroke();
      ctx.strokeStyle = "#ff9a3c"; ctx.lineWidth = 0.7 * u; ctx.stroke();
    }
  }
  pts.slice(0, -1).forEach((p, i) => {
    ctx.fillStyle = MAP_BG; ctx.beginPath(); ctx.arc(...p, 1.6 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = i === ci ? "#ff9a3c" : "#efe6d2"; ctx.beginPath(); ctx.arc(...p, 0.95 * u, 0, Math.PI * 2); ctx.fill();
  });
  const label = sel < 0 ? "Berlin" : DAYS[sel].city;
  const [lx, ly] = pts[ci];
  ctx.font = `600 ${3.6 * u}px ${UI}`;
  const tw = ctx.measureText(label).width;
  rr(ctx, lx - tw / 2 - 3 * u, ly + 2.4 * u, tw + 6 * u, 6.4 * u, 3.2 * u); ctx.fillStyle = "rgba(5,7,13,0.86)"; ctx.fill();
  text(ctx, label, lx, ly + 5.7 * u, { font: `600 ${3.6 * u}px ${UI}`, align: "center", base: "middle" });
  text(ctx, "Map", 7 * u, 9 * u, { font: `${PRO ? 700 : 600} ${6 * u}px ${UI}`, color: PRO ? PRO_T.fg : CREAM });
  text(ctx, "8 days · 7 cities · 4 680 km", 7 * u, 14.5 * u, { font: PRO ? `500 ${3.2 * u}px ${UI}` : `500 ${3 * u}px ${MONO}`, color: CREAM_DIM });
}

// ---------- overlays drawn on small canvases (touch, island banner, memory card, haptic ring) ----------
export function drawTouch(c) {
  const ctx = c.getContext("2d"), S = c.width, r = S / 2;
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, "rgba(255,255,255,0.42)");
  g.addColorStop(0.62, "rgba(255,255,255,0.22)");
  g.addColorStop(0.8, "rgba(255,255,255,0.5)");
  g.addColorStop(0.86, "rgba(255,255,255,0.12)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
}
export function drawRing(c) {
  const ctx = c.getContext("2d"), S = c.width;
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = "rgba(200,100,28,0.9)"; ctx.lineWidth = S * 0.025;
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2); ctx.stroke();
}
// the Dynamic Island grows out of the under-display camera at the top of the column into a banner.
// p: 0 a dot at the camera … 0.45 the pill reaches full width … 1 text in. Canvas: anchor on the right.
export function drawBanner(c, p) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = h / 100;
  ctx.clearRect(0, 0, w, h);
  if (p <= 0) return;
  const grow = Math.min(1, p / 0.45), e = 1 - Math.pow(1 - grow, 3);
  const camX = w - h / 2, bw = h + (w - h) * e;
  rr(ctx, camX + h / 2 - bw, 0, bw, h, h / 2);
  ctx.fillStyle = "#000"; ctx.fill();
  const a = Math.max(0, (p - 0.45) / 0.55);
  if (a <= 0) return;
  ctx.globalAlpha = a;
  const x = camX + h / 2 - bw + 0.5 * h;
  ctx.fillStyle = "#c8641c"; ctx.beginPath(); ctx.arc(x + 4 * u, h / 2, 9 * u, 0, Math.PI * 2); ctx.fill();
  text(ctx, "✈", x + 4 * u, h / 2 + 5 * u, { font: `${14 * u}px ${UI}`, color: "#fff", align: "center" });
  text(ctx, `Landed in ${ARRIVAL.city}`, x + 20 * u, h * 0.43, { font: `600 ${26 * u}px ${UI}`, color: CREAM });
  text(ctx, `PX 461 · ${ARRIVAL.time} · stamp added`, x + 20 * u, h * 0.75, { font: `500 ${17 * u}px ${UI}`, color: CREAM_DIM });
  ctx.globalAlpha = 1;
}
// memory card behind a stamp: photo, note, the day's spend
// real photos for the memory cards where we have one (generated for this concept, see THIRD_PARTY_NOTICES.md);
// loaded before the first paint, the procedural picture stays as the fallback
const photos = {};
export async function loadPhotos() {
  await Promise.all(Object.entries(MEMORIES).filter(([, m]) => m.photo).map(([code, m]) => new Promise((res) => {
    const img = new Image();
    img.onload = () => { photos[code] = img; res(); };
    img.onerror = () => res();
    img.src = m.photo;
  })));
}
export function drawCard(c, stampIndex) {
  const st = STAMPS[stampIndex], m = MEMORIES[st.code];
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = w / 100;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  rr(ctx, 0, 0, w, h, 4 * u); ctx.clip();
  paper(ctx, w, h, 31 + stampIndex);
  // photo: the place at golden hour (procedural)
  const px = 4 * u, py = 4 * u, pw = 52 * u, ph = h - 8 * u;
  const g = ctx.createLinearGradient(0, py, 0, py + ph);
  g.addColorStop(0, m.sky[0]); g.addColorStop(0.55, "#e8735a"); g.addColorStop(0.56, m.sky[1]); g.addColorStop(1, "#12233d");
  ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = "#ffe2a8"; ctx.beginPath(); ctx.arc(px + pw * 0.62, py + ph * 0.55, 5 * u, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "rgba(255,226,168,0.35)";
  for (let i = 0; i < 7; i++) ctx.fillRect(px + pw * 0.48 + i * 0.5 * u, py + ph * 0.58 + i * 2.2 * u, 12 * u - i * 1.5 * u, 0.4 * u);
  ctx.fillStyle = "rgba(10,20,35,0.8)";
  for (let i = 0; i < 5; i++) { const bx = px + 6 * u + i * 9 * u; ctx.fillRect(bx, py + ph * 0.7, 6 * u, 1.3 * u); ctx.fillRect(bx + 2.8 * u, py + ph * 0.7 - 6 * u, 0.4 * u, 6 * u); }
  const img = photos[st.code];
  if (img) {
    // cover-fit, anchored a little right of centre so the basilica on its hill stays in frame
    const s = Math.max(pw / img.width, ph / img.height), sw = pw / s, sh = ph / s;
    ctx.drawImage(img, (img.width - sw) * 0.62, (img.height - sh) * 0.5, sw, sh, px, py, pw, ph);
    // a print on paper: a touch warmer and softer than the screen
    ctx.fillStyle = "rgba(255,226,190,0.06)"; ctx.fillRect(px, py, pw, ph);
  }
  // the stamp, small, pressed onto the photo's corner
  const sc = stampCanvas(stampIndex);
  ctx.save(); ctx.translate(px + pw - 9 * u, py + ph - 10 * u); ctx.rotate((st.rot * Math.PI) / 180); ctx.globalAlpha = 0.9;
  ctx.drawImage(sc, -8 * u, -8 * u, 16 * u, 16 * u); ctx.restore();
  const x = 61 * u;
  text(ctx, st.city, x, 10 * u, { font: `700 ${4.6 * u}px ${UI}`, color: INK });
  text(ctx, m.place, x, 15 * u, { font: `500 ${2.6 * u}px ${MONO}`, color: BORDEAUX });
  // note, wrapped
  ctx.font = `500 ${3.1 * u}px ${UI}`;
  const words = m.note.split(" "); let line = "", ly = 24 * u;
  for (const wd of words) {
    if (ctx.measureText(line + wd).width > 34 * u) { text(ctx, line.trim(), x, ly, { font: ctx.font, color: INK }); line = ""; ly += 4.4 * u; }
    line += wd + " ";
  }
  text(ctx, line.trim(), x, ly, { font: `500 ${3.1 * u}px ${UI}`, color: INK });
  text(ctx, "SPENT THAT DAY", x, h - 23 * u, { font: `600 ${2.3 * u}px ${UI}`, color: "rgba(31,50,102,0.6)", spacing: 0.3 * u });
  let total = 0;
  m.spend.forEach(([k, v], i) => {
    const y = h - 17.5 * u + i * 4.2 * u; total += v;
    text(ctx, k, x, y, { font: `500 ${2.8 * u}px ${UI}`, color: INK });
    text(ctx, `€${v}`, 96 * u, y, { font: `500 ${2.8 * u}px ${MONO}`, color: INK, align: "right" });
  });
  ctx.fillStyle = "rgba(31,50,102,0.3)"; ctx.fillRect(x, h - 6.8 * u, 35 * u, 0.2 * u);
  text(ctx, "Total", x, h - 3.4 * u, { font: `700 ${2.8 * u}px ${UI}`, color: INK });
  text(ctx, `€${total}`, 96 * u, h - 3.4 * u, { font: `700 ${2.8 * u}px ${MONO}`, color: "#c8641c", align: "right" });
  ctx.restore();
}
const stampCache = new Map();
export function stampCanvas(i, ink) {
  const key = `${i}|${ink ?? ""}`;
  if (!stampCache.has(key)) {
    const c = makeCanvas(384, 384);
    const s = i === "entry" ? ENTRY_STAMP : STAMPS[i];
    drawStamp(c, ink ? { ...s, ink } : s, i === "entry" ? 99 : 100 + i);
    stampCache.set(key, c);
  }
  return stampCache.get(key);
}

// ---------- 180° · passport, left page ("visa" card of the trip) ----------

function drawPassportLeft(c) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = w / 100;
  paper(ctx, w, h, 11);
  waves(ctx, 0, 0, w, h, { color: "rgba(31,50,102,0.07)", rows: 70, lw: 0.12 * u, freq: 2 });
  rosette(ctx, w * 0.5, h * 0.47, 44 * u, { color: "rgba(123,30,44,0.09)", lw: 0.15 * u, loops: 7, petals: 36 });

  emblem(ctx, 50 * u, 11 * u, 5.5 * u, INK);
  text(ctx, PASSPORT.state, 50 * u, 22 * u, { font: `700 ${3.2 * u}px ${UI}`, color: INK, align: "center", spacing: 0.6 * u });
  text(ctx, "TRIP VISA · NO. 07", 50 * u, 27 * u, { font: `500 ${2.6 * u}px ${MONO}`, color: BORDEAUX, align: "center", spacing: 0.3 * u });

  // pasted photo, slightly crooked
  ctx.save();
  ctx.translate(8 * u + 20 * u, 33 * u + 26 * u);
  ctx.rotate(-0.035);
  ctx.shadowColor = "rgba(40,30,10,0.25)"; ctx.shadowBlur = 2 * u; ctx.shadowOffsetY = 0.6 * u;
  ctx.fillStyle = "#fbf7ee";
  ctx.fillRect(-20 * u, -26 * u, 40 * u, 52 * u);
  ctx.shadowColor = "transparent";
  const pg = ctx.createLinearGradient(0, -23 * u, 0, 16 * u);
  pg.addColorStop(0, "#f4a35f"); pg.addColorStop(0.55, "#e8735a"); pg.addColorStop(0.56, "#2e4a74"); pg.addColorStop(1, "#1b2c4a");
  ctx.fillStyle = pg;
  ctx.fillRect(-17 * u, -23 * u, 34 * u, 40 * u);
  ctx.fillStyle = "#ffe2a8";
  ctx.beginPath(); ctx.arc(4 * u, -3 * u, 5 * u, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "rgba(255,226,168,0.35)";
  for (let i = 0; i < 6; i++) ctx.fillRect(-2 * u + i * 0.6 * u, -1 * u + i * 2.6 * u, 12 * u - i * 1.6 * u, 0.4 * u);
  text(ctx, "Lisboa, 03.05", 0, 22.5 * u, { font: `500 ${2.6 * u}px ${MONO}`, color: "#5b4a33", align: "center" });
  ctx.restore();

  const fields = [["HOLDER", "You"], ["VALID", "03 – 10 MAY 2027"], ["ROUTE", "BER · LIS · OPO · MAD"], ["", "BCN · MRS · MIL · BER"], ["PURPOSE", "Curiosity"]];
  fields.forEach(([k, v], i) => {
    const y = 38 * u + i * 9 * u;
    if (k) text(ctx, k, 54 * u, y, { font: `600 ${2.4 * u}px ${UI}`, color: "rgba(31,50,102,0.6)", spacing: 0.3 * u });
    text(ctx, v, 54 * u, y + (k ? 4.4 * u : 0), { font: `600 ${3.4 * u}px ${MONO}`, color: INK });
  });

  // machine-readable zone
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(0, h - 22 * u, w, 22 * u);
  text(ctx, "V<ELSBER<LIS<OPO<MAD<BCN<MRS<<<", 6 * u, h - 12 * u, { font: `500 ${4.2 * u}px ${MONO}`, color: INK, spacing: 0.2 * u });
  text(ctx, "TRIP07<<2705032705108<<<<<<<04", 6 * u, h - 5 * u, { font: `500 ${4.2 * u}px ${MONO}`, color: INK, spacing: 0.2 * u });
}

// ---------- 180° · passport, right page (stamps land here as 3D decals) ----------

function drawPassportRight(c, dims, arrived, { all = false, page = "07" } = {}) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = w / 100;
  paper(ctx, w, h, 23);
  waves(ctx, 0, 0, w, h, { color: "rgba(31,50,102,0.06)", rows: 70, lw: 0.12 * u, freq: 2, phase: 1.3 });
  rosette(ctx, w * 0.5, h * 0.5, 40 * u, { color: "rgba(31,50,102,0.06)", lw: 0.15 * u, loops: 5, petals: 28 });
  text(ctx, "ENTRIES · EINREISEN · ENTRÉES", 50 * u, 7 * u, { font: `600 ${2.4 * u}px ${UI}`, color: "rgba(31,50,102,0.55)", align: "center", spacing: 0.5 * u });
  text(ctx, page, 50 * u, h - 4 * u, { font: `500 ${2.8 * u}px ${MONO}`, color: "rgba(31,50,102,0.55)", align: "center" });
  // stamps pressed into the paper; positions are world units from the spine (see data.js), page starts 0.012 past it
  const k = h / 1.1, size = 0.3 * k, top = (dims.h / 2 - 0.55) * k;
  ctx.globalCompositeOperation = "multiply";
  for (const st of all ? [...STAMPS, ENTRY_STAMP] : stampsFor(arrived)) {
    const i = st === ENTRY_STAMP ? "entry" : STAMPS.indexOf(st);
    ctx.save();
    ctx.translate((st.u * (dims.w / 2) - 0.012) * k, st.v * dims.h * k - top);
    ctx.rotate((st.rot * Math.PI) / 180);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(stampCanvas(i), -size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.globalCompositeOperation = "source-over";
}

// ---------- stamps ----------

function arcText(ctx, s, cx, cy, r, start, font, color) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const total = [...s].reduce((a, ch) => a + ctx.measureText(ch).width, 0) * 1.15;
  let a = start - total / r / 2;
  for (const ch of s) {
    const cw = ctx.measureText(ch).width * 1.15;
    a += cw / r / 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += cw / r / 2;
  }
}

export function drawStamp(c, s, seed) {
  const ctx = c.getContext("2d"), S = c.width, u = S / 100;
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = s.ink;
  ctx.fillStyle = s.ink;
  const cx = S / 2, cy = S / 2;

  if (s.shape === "circle") {
    ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(cx, cy, 44 * u, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.2 * u; ctx.beginPath(); ctx.arc(cx, cy, 30 * u, 0, Math.PI * 2); ctx.stroke();
    arcText(ctx, s.city, cx, cy, 37 * u, -Math.PI / 2, `700 ${9 * u}px ${UI}`, s.ink);
    arcText(ctx, "ARRIVAL", cx, cy, 37 * u, Math.PI / 2, `700 ${6.5 * u}px ${UI}`, s.ink);
    text(ctx, s.code, cx, cy - 2 * u, { font: `700 ${15 * u}px ${MONO}`, color: s.ink, align: "center", base: "middle" });
    text(ctx, s.date, cx, cy + 14 * u, { font: `500 ${6 * u}px ${MONO}`, color: s.ink, align: "center", base: "middle" });
  } else if (s.shape === "rect") {
    ctx.lineWidth = 3 * u; rr(ctx, 8 * u, 22 * u, 84 * u, 56 * u, 4 * u); ctx.stroke();
    ctx.lineWidth = 1 * u; rr(ctx, 12 * u, 26 * u, 76 * u, 48 * u, 2 * u); ctx.stroke();
    text(ctx, s.city, cx, 39 * u, { font: `700 ${11 * u}px ${UI}`, color: s.ink, align: "center", base: "middle" });
    text(ctx, `${s.code} · ${s.date}`, cx, 54 * u, { font: `500 ${6.5 * u}px ${MONO}`, color: s.ink, align: "center", base: "middle" });
    text(ctx, "ADMITTED", cx, 66 * u, { font: `700 ${5.5 * u}px ${UI}`, color: s.ink, align: "center", base: "middle", spacing: u });
  } else if (s.shape === "hex") {
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.lineTo(cx + Math.cos(a) * 45 * u, cy + Math.sin(a) * 45 * u);
    }
    ctx.closePath(); ctx.stroke();
    text(ctx, s.city, cx, cy - 8 * u, { font: `700 ${11 * u}px ${UI}`, color: s.ink, align: "center", base: "middle" });
    ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(18 * u, cy + 2 * u); ctx.lineTo(82 * u, cy + 2 * u); ctx.stroke();
    text(ctx, s.date, cx, cy + 12 * u, { font: `500 ${7 * u}px ${MONO}`, color: s.ink, align: "center", base: "middle" });
  } else {
    ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.ellipse(cx, cy, 46 * u, 32 * u, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.ellipse(cx, cy, 40 * u, 26 * u, 0, 0, Math.PI * 2); ctx.stroke();
    text(ctx, s.city, cx, cy - 4 * u, { font: `700 ${9 * u}px ${UI}`, color: s.ink, align: "center", base: "middle" });
    text(ctx, `✈ ${s.date}`, cx, cy + 10 * u, { font: `500 ${6 * u}px ${MONO}`, color: s.ink, align: "center", base: "middle" });
  }

  // worn ink: knock out specks and a few dry streaks
  const rand = rng(seed);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 900; i++) {
    ctx.globalAlpha = 0.3 + rand() * 0.7;
    ctx.fillRect(rand() * S, rand() * S, 0.4 * u + rand() * u, 0.4 * u + rand() * u);
  }
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 6; i++) ctx.fillRect(0, rand() * S, S, 0.5 * u + rand() * u);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

// ---------- the archive: page 12 of the passport, the whole trip on one line ----------
// straight-line distance of the route, so the number is computed, not made up
function routeKm() {
  const R = 6371, rad = Math.PI / 180;
  let km = 0;
  for (let i = 1; i < ROUTE.length; i++) {
    const [lo1, la1] = ROUTE[i - 1], [lo2, la2] = ROUTE[i];
    const a = Math.sin(((la2 - la1) * rad) / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(((lo2 - lo1) * rad) / 2) ** 2;
    km += 2 * R * Math.asin(Math.sqrt(a));
  }
  return Math.round(km / 10) * 10;
}
const ROUTE_CODES = ["BER", "LIS", "OPO", "MAD", "BCN", "MRS", "MIL", "BER"];
function drawArchiveLeft(c) {
  const ctx = c.getContext("2d"), w = c.width, h = c.height, u = w / 100;
  paper(ctx, w, h, 11);
  waves(ctx, 0, 0, w, h, { color: "rgba(31,50,102,0.07)", rows: 70, lw: 0.12 * u, freq: 2 });
  text(ctx, "TRIP ARCHIVED · PAGE 12", 8 * u, 10 * u, { font: `600 ${2.6 * u}px ${MONO}`, color: BORDEAUX, spacing: 0.3 * u });
  text(ctx, "03 – 10 May 2027", 8 * u, 19 * u, { font: `700 ${6.4 * u}px ${UI}`, color: INK, spacing: -0.2 * u });

  // the route on a plain equirectangular projection, fitted into the box
  const btnH = 10 * u, btnY = h - 8 * u - btnH, statsY = btnY - 30 * u;
  const bx0 = 10 * u, bx1 = 90 * u, by0 = 28 * u, by1 = statsY - 10 * u;
  const lat0 = 45 * Math.PI / 180, P = ROUTE.map(([lo, la]) => [lo * Math.cos(lat0), -la]);
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const [mx0, mx1, my0, my1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sc = Math.min((bx1 - bx0) / (mx1 - mx0), (by1 - by0) / (my1 - my0));
  const ox = (bx0 + bx1) / 2 - ((mx0 + mx1) / 2) * sc, oy = (by0 + by1) / 2 - ((my0 + my1) / 2) * sc;
  const pts = P.map(([x, y]) => [ox + x * sc, oy + y * sc]);
  ctx.strokeStyle = INK; ctx.lineWidth = 0.45 * u; ctx.lineJoin = "round";
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  pts.forEach(([x, y], i) => {
    if (i === pts.length - 1) return; // Berlin again: the loop closes on the first dot
    const home = i === 0;
    ctx.fillStyle = home ? ACCENT : "#f4efe3";
    ctx.beginPath(); ctx.arc(x, y, (home ? 1.8 : 1.3) * u, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 0.4 * u; ctx.strokeStyle = home ? "#c8641c" : INK; ctx.stroke();
    const right = x < (bx0 + bx1) / 2 || i === 0;
    text(ctx, ROUTE_CODES[i], x + (right ? 3 : -3) * u, y + 1 * u, { font: `600 ${2.8 * u}px ${MONO}`, color: INK, align: right ? "left" : "right" });
  });

  const cells = [["Days", String(DAYS.length)], ["Cities", String(new Set(DAYS.map((d) => d.city)).size)], ["Stamps", String(STAMPS.length + 1)], ["Distance", `${routeKm().toLocaleString("en-US")} km`]];
  cells.forEach(([key, v], i) => {
    const x = 8 * u + (i % 2) * 44 * u, y = statsY + Math.floor(i / 2) * 13 * u;
    text(ctx, key, x, y, { font: `600 ${2.8 * u}px ${UI}`, color: "rgba(31,50,102,0.6)" });
    text(ctx, v, x, y + 6.4 * u, { font: `600 ${4.6 * u}px ${MONO}`, color: INK });
  });
  // secondary action: tinted, not filled
  rr(ctx, 8 * u, btnY, 84 * u, btnH, btnH / 2); ctx.fillStyle = "rgba(255,154,60,0.16)"; ctx.fill();
  text(ctx, "Share trip", 50 * u, btnY + btnH / 2, { font: `600 ${3.8 * u}px ${UI}`, color: "#b4561a", align: "center", base: "middle" });
}
