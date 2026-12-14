import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { STAMPS, DAYS, ENTRY_STAMP } from "./data.js";
import {
  loadFonts, loadLand, loadPhotos, makeCanvas, stampCanvas, arrivalStamp,
  outerBoarding, outerHome, outerLanded, outerAod, outerHomeSpots, isPages, innerView, innerSpot, innerDetailU, innerPanelsU, innerTitleBox, drawFlapTitle, drawTouch, drawRing, drawBanner, drawCard,
} from "./screens.js";
import { ui, viewKey } from "./store.js";
import { createGlobe } from "./globe.js";
import { createTable } from "./table.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// Procedural iPhone Duo, built around ONE variable: hingeAngle (0 closed … 180 flat).
//
// Axes inside `root` (before the phone is tilted/turned for the camera):
//   spine = the Z axis at x = 0, y = T
//   base half  lies at x ∈ [0, W], screen up (+y)
//   cover half pivots around the spine; at 180° it lies at x ∈ [-W, 0], at 0° it rests on top of the base
// The cover direction from the spine is (cos a, sin a), so the light leak sits on the bisector a / 2.

// sizes measured from the open copy in the GLB (model units)
const MODEL = {
  half: 0.823, height: 1.178, thick: 0.052,
  // inner screen: one sheet across the fold, sunk below the frame lip; only its 4 outer corners are round
  inner: [0.774, 1.0806], innerZ: 0.0237, innerR: 0.0785,
  // outer screen on the back of the cover: big corners on the outer edge, tight ones at the spine
  outer: [0.7908, 1.1458], outerX: -0.4115, outerZ: -0.0248, outerR: 0.1092, outerSpineR: 0.0277,
};
const MODEL_URL = "/models/iphone-duo.glb"; // "Apple iPhone Duo" by zhe_kan, Sketchfab, CC BY-NC-SA 4.0
export const W = 0.88; // half width (one passport page)
const S = W / MODEL.half;
export const H = MODEL.height * S; // height
export const T = MODEL.thick * S; // thickness of one half
const SPINE_GAP = 0; // the model's inner screen runs straight across the fold
const PX_PER_UNIT = 1200; // canvas resolution of the screens
const SWAY_AMP = 2.2; // rad, hero sway: enough to show the back
const SWAY_EASE = 1.4; // 1/s, how fast the sway settles when the hero is left
const SPINE_LIP = 0.04; // model units from the spine: frame lip that is sunk under the inner display
const LIP_Z = 0.0222; // model units, just under the inner display (0.0237)
const GLOBE_R = 0.25; // world units: diameter ~37% of the open phone's visible width at 90°
const SHOW_GLOBE = false; // the hovering globe read as decoration, not product: off
const USE_DOF = false; // depth of field blurred the screen UI: off
const DAY_SLIDE = 0.035; // share of the screen height the day detail travels when it scrolls to a new day
const GLOBE_GAP = 0.1; // world units of air between the phone's top edge and the globe
const GLOBE_FORWARD = 0.05; // nudges the hovering globe over the open V, toward the viewer
const SPLIT_AT = [155, 165]; // °: the list narrows / the detail widens past 165°, back below 155° (hysteresis)
const SPLIT_MS = 450; // the split's resize, in real time
const AOD_ON_S = 0.6; // s, the Always-On Display fades in (slower than a wake: it is the screen going to rest)
const AOD_LEVEL = 0.35; // brightness of the Always-On Display
const OUTER_ON_S = 0.25; // s, the outer screen lights up after the halves meet (finale)
const HINT_PERIOD = 1.8; // s, one ping of the "try it" hints
const HINT_IDLE = 6; // s without a tap before the hints come back (they show at once on entering free play)
const FLEX_HALF = 0.05; // half width of the bending strip of the inner screen
const BLUR_PX = 64; // max transition blur radius, canvas pixels
const STAMP_SIZE = 0.3; // world units, as baked into the passport page
const ENTRY_SIZE = 0.34; // the BER entry stamp on the outer screen, world units
const TOUCH_SIZE = 0.085; // world units ≈ 44 pt on a phone this size
const CARD_W = 1.02, CARD_H = 0.64; // memory card, world units
const BANNER_W = 0.74, BANNER_H = 0.092; // island notification, world units
const OVERLAY_Y = 0.0025; // overlays float this far above the glass
const WARM = new THREE.Color("#ffb070");
const BG = new THREE.Color("#0b0a09"); // near-black, a touch warm

export async function createScene(canvas, { reducedMotion, small }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // cap resolution so the scene stays smooth on weaker GPUs and phones
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.25 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = BG;
  scene.fog = new THREE.Fog(BG, 4, 9);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7; // the metal band needs something to reflect

  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight("#d9dcff", "#1a120c", 0.35);
  scene.add(hemi);
  // studio key for the hero; the desk lamp (table.js) takes over once the desk is there
  const key = new THREE.DirectionalLight("#fff2e2", 1.6);
  key.position.set(1.8, 3.2, 1.6);
  key.castShadow = true;
  key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -1.6;
  key.shadow.camera.right = key.shadow.camera.top = 1.6;
  key.shadow.radius = 6;
  key.shadow.bias = -0.0005;
  scene.add(key);
  const rim = new THREE.DirectionalLight("#8fa6ff", 0.9);
  rim.position.set(-2.5, 1.2, -2.5);
  scene.add(rim);

  // ---------- desk (surface, lamp, contact shadow, the paper passport) ----------
  const desk = await createTable({ renderer, scene, small });
  if (import.meta.env.DEV) window.__desk = desk;
  // the hero's studio light stays for the whole story: the warm lamp and the hotel-room HDRI
  // tinted the metal frame gold/orange as the chapters went on
  const KEEP_HERO_LIGHT = true;
  if (!KEEP_HERO_LIGHT) scene.environment = desk.envMap;

  // depth of field at the 90° shot, desktop only
  let composer = null, bokeh = null;
  if (!small) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 }));
    composer.addPass(new RenderPass(scene, camera));
    bokeh = new BokehPass(scene, camera, { focus: 3, aperture: 0, maxblur: 0.006 });
    composer.addPass(bokeh);
    // the bokeh depth pass overrides every material, so it can't see the inner sheet's bend (a vertex
    // shader): it would put the folded half where the flat sheet is and blur it. Hide the sheet there;
    // the model's glass right under it gives the true depth.
    const bokehRender = bokeh.render.bind(bokeh);
    bokeh.render = (...args) => {
      const v = planes.inner.visible;
      planes.inner.visible = false;
      bokehRender(...args);
      planes.inner.visible = v;
    };
    composer.addPass(new OutputPass());
  }
  let dofNow = 0;

  // ---------- phone hierarchy ----------
  const wrapper = new THREE.Group(); // hero float + spin
  const phone = new THREE.Group(); // tilt (upright → lying) and turn (tent faces camera)
  // three key poses, blended by state.pose (0 → 1 → 2):
  //   0 hero   upright, outer screen to the camera
  //   1 book   standing on its bottom edge, spine vertical, the open V facing the camera
  //   2 flat   lying on the table, seen from above
  // book: root -z (top of the pages) → world up, the V's bisector (x + y) → toward the camera
  const POSE = [
    new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
    new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(
      Math.SQRT1_2, -Math.SQRT1_2, 0, 0,
      0, 0, -1, 0,
      Math.SQRT1_2, Math.SQRT1_2, 0, 0,
      0, 0, 0, 1,
    )),
    new THREE.Quaternion(),
  ];
  const root = new THREE.Group(); // shifts so the visible shape stays centred
  scene.add(wrapper);
  wrapper.add(phone);
  phone.add(root);

  // ---------- body: the GLB model, split at the fold so it can hinge ----------
  // The file holds a closed and an open copy and no rig. We take the open copy (spine on its y axis,
  // screen toward +z), drop what can't fold or isn't ours to show, and sort every part into the
  // half it belongs to by which side of the spine it sits on.
  const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
  let open = null;
  gltf.scene.traverse((o) => { if (!open && /Duo_2/.test(o.name)) open = o; });
  if (!open) throw new Error("open copy of the phone not found in the model");

  const baseParts = new THREE.Group();
  const coverParts = new THREE.Group();
  for (const g of [baseParts, coverParts]) {
    g.rotation.x = -Math.PI / 2; // model +z (screen) → +y, model +y (top) → -z
    g.scale.setScalar(S);
  }
  baseParts.position.y = T / 2; // back of the base on y = 0
  coverParts.position.y = -T / 2; // inside the pivot, which sits on the inner surface
  root.add(baseParts);

  const pivot = new THREE.Group();
  pivot.position.set(0, T, 0);
  root.add(pivot);
  pivot.add(coverParts);

  // hidden: Apple logos (fictional concept, no brand marks on the body), the model's own screen
  // images (ours are live canvases), the inner panel + spine block that span the fold as one mesh
  const HIDE_MATS = new Set(["Screen.001", "Screen.002", "Glass_screen"]);
  const HIDE_NODES = /Apple_logo|Cube/;
  const meshes = [];
  open.traverse((o) => { if (o.isMesh) meshes.push(o); });
  let frameMat = null;
  const box = new THREE.Box3();
  const centre = new THREE.Vector3();
  for (const m of meshes) {
    const parentName = m.parent?.name ?? "";
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox;
    const spansFold = bb.min.x < -0.05 && bb.max.x > 0.05; // one piece across both halves can't bend
    if (HIDE_MATS.has(m.material.name) || HIDE_NODES.test(parentName) || spansFold) continue;
    // the model's glass uses transmission, which costs a full extra render pass: fake it cheaply
    if (m.material.transmission > 0) {
      m.material.transmission = 0;
      m.material.transparent = true;
      m.material.opacity = Math.min(m.material.opacity, 0.35);
      m.material.depthWrite = false;
    }
    if (m.material.name === "Frame_Night_Sky") frameMat = m.material;
    // the inner display is one flexible sheet across the fold: the frame lip and the dark bezel each half
    // has along the spine would stand up as ridges between the pages, so sink them under the glass
    if (/^(Frame_Night_Sky|Dark)$/.test(m.material.name)) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getX(i)) < SPINE_LIP && pos.getZ(i) > LIP_Z) pos.setZ(i, LIP_Z);
      }
      pos.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
    m.castShadow = m.receiveShadow = true;
    box.copy(bb).getCenter(centre);
    m.position.set(0, 0, 0);
    m.rotation.set(0, 0, 0);
    m.scale.set(1, 1, 1);
    (centre.x < 0 ? coverParts : baseParts).add(m);
  }
  if (import.meta.env.DEV) window.__duo = { root, pivot, baseParts, coverParts, THREE };
  frameMat ??= new THREE.MeshStandardMaterial({ color: "#1c1c26", metalness: 0.7, roughness: 0.2 });

  // rounded spine visible when closed; sinks under the screens as the phone opens flat
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, H - 0.03, 40), frameMat);
  hinge.rotation.x = Math.PI / 2;
  hinge.castShadow = true;
  root.add(hinge);

  // wireframe for the process chapter: outline of the two metal frames
  // neutral, like a drafting line: the device itself never takes the warm accent
  const edgeMat = new THREE.LineBasicMaterial({ color: "#d9dde4", transparent: true, opacity: 0, depthWrite: false });
  for (const m of [...baseParts.children, ...coverParts.children]) {
    if (m.material === frameMat) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 35), edgeMat));
  }

  // ---------- screens ----------
  await Promise.all([loadFonts(), loadLand(), loadPhotos()]);
  const scale = small ? 0.7 : 1;
  const [SW, SH] = [MODEL.inner[0] * S - SPINE_GAP, MODEL.inner[1] * S];
  const [OW, OH] = [MODEL.outer[0] * S, MODEL.outer[1] * S];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const px = (v) => v * S * PX_PER_UNIT * scale; // model units → canvas pixels

  // corners: [top-left, top-right, bottom-right, bottom-left] in canvas space, model units
  function paint(c, draw, corners) {
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    draw(c);
    ctx.globalCompositeOperation = "destination-in";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000"; // opaque mask: the last fill of the drawing may be a translucent text colour
    ctx.beginPath();
    ctx.roundRect(0, 0, c.width, c.height, corners.map(px));
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  function screenTexture(w, h, draw, corners) {
    const c = makeCanvas(w * PX_PER_UNIT * scale, h * PX_PER_UNIT * scale);
    paint(c, draw, corners);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    tex.userData.repaint = (d) => { paint(c, d, corners); tex.needsUpdate = true; };
    return tex;
  }
  // ---------- screen shader: flexible fold + transition blur/darken ----------
  // Adapted from chuspeeism/iphone-duo (MIT, see THIRD_PARTY_NOTICES.md):
  //  · the inner screen is ONE sheet across the fold; near the spine it bends along a Hermite
  //    curve instead of being two hard planes, so there is no seam, gap or overlap at any angle
  //  · while a half folds, its image blurs and darkens toward its outer edge (and the outer
  //    screen does the same while the phone opens), which is what sells the motion
  const foldU = {
    uFold: { value: 0 }, // cover rotation about the spine, = pivot.rotation.z
    uPivotY: { value: 0 }, // spine height in the screen's own space
    uHalf: { value: FLEX_HALF }, // half width of the bending strip
  };
  const FOLD_GLSL = /* glsl */ `
    uniform float uFold; uniform float uPivotY; uniform float uHalf;
    vec2 rotHinge(vec2 p) {
      float c = cos(uFold), s = sin(uFold);
      p.y -= uPivotY;
      return vec2(c * p.x - s * p.y, s * p.x + c * p.y + uPivotY);
    }
    vec2 bendStrip(vec2 p) {
      if (p.x >= uHalf) return p;                // base half: fixed
      if (p.x <= -uHalf) return rotHinge(p);     // cover half: rigid rotation
      float t = (p.x + uHalf) / (2.0 * uHalf), t2 = t * t, t3 = t2 * t;
      vec2 a = rotHinge(vec2(-uHalf, p.y)), b = vec2(uHalf, p.y);
      vec2 ta = 2.0 * uHalf * vec2(cos(uFold), sin(uFold)), tb = vec2(2.0 * uHalf, 0.0);
      return (2.0*t3 - 3.0*t2 + 1.0) * a + (t3 - 2.0*t2 + t) * ta + (-2.0*t3 + 3.0*t2) * b + (t3 - t2) * tb;
    }`;
  const BLUR_GLSL = /* glsl */ `
    uniform float uMotion; uniform vec2 uGrad; uniform vec2 uTexel;
    vec4 screenSample(vec2 uv) {
      float edge = clamp((uv.x - uGrad.x) / (uGrad.y - uGrad.x), 0.0, 1.0);
      float m = smoothstep(0.0, 1.0, uMotion);
      float radius = ${BLUR_PX.toFixed(1)} * m * pow(edge, 1.35);
      float darken = min(1.0, 2.0 * m * pow(clamp((edge - 0.2) / 0.8, 0.0, 1.0), 1.35));
      vec4 c = texture2D(map, uv);
      if (radius > 0.75) {
        float lod = log2(radius);
        vec3 acc = vec3(0.0);
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
          float wx = x == 0 ? 6.0 : (abs(x) == 1 ? 4.0 : 1.0);
          float wy = y == 0 ? 6.0 : (abs(y) == 1 ? 4.0 : 1.0);
          vec2 o = vec2(float(x), float(y)) * uTexel * radius * 0.5;
          acc += textureLod(map, clamp(uv + o, 0.0, 1.0), lod).rgb * wx * wy / 256.0;
        }
        c.rgb = acc;
      }
      c.rgb *= 1.0 - darken;
      return c;
    }`;

  // MeshBasicMaterial + patched shader: keeps three's colour management, fog and alpha handling
  // dual: two views + transitionProgress. Fade mixes them; page mode reveals what a turning page uncovers
  // (see the page mesh below), and the paper ripples where a stamp presses in.
  const dualU = {
    mapB: { value: null }, uProg: { value: 0 }, uMode: { value: 0 }, uDir: { value: 1 },
    uPage: { value: new THREE.Vector2(0.5, 0.9) },
    uPress: { value: new THREE.Vector4(0, 0, 0, 0) }, uAspect: { value: 1 },
    uDetail: { value: 0.5 }, uTouch: { value: new THREE.Vector4(0, 0, 1, 0) }, uScreen: { value: new THREE.Vector2(1, 1) },
    // layout morph (mode 2): panel edges [list left, list right, detail left, detail right] of the old (A)
    // and new (B) split, the panels' vertical span and the detail's content-scale cap, all in uv
    uL0: { value: new THREE.Vector4() }, uL1: { value: new THREE.Vector4() },
    uPanelV: { value: new THREE.Vector2(0, 1) }, uCapR: { value: 1 },
    // "try it" hints: up to three tappable spots (u, v, phase, alpha) ripple until the visitor taps
    uHint: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uHintT: { value: 0 },
    // day change: the selected row's highlight glides (old row v, new row v, half height, on) across
    // the list band (x0, x1, corner radius in screen units); the city name box handed to the split-flap
    uRow: { value: new THREE.Vector4() }, uBand: { value: new THREE.Vector3() },
    uTitle: { value: new THREE.Vector4() }, uFlap: { value: 0 },
  };
  const DUAL_GLSL = /* glsl */ `
    uniform sampler2D mapB; uniform float uProg, uMode, uDir, uAspect;
    uniform vec2 uPage, uScreen; uniform vec4 uPress, uTouch; uniform float uDetail;
    uniform vec4 uL0, uL1; uniform vec2 uPanelV; uniform float uCapR;
    uniform vec4 uHint[3]; uniform float uHintT;
    uniform vec4 uRow, uTitle; uniform vec3 uBand; uniform float uFlap;
    // rounded-rect mask of the moving row highlight, in screen units for round corners
    float bandMask(vec2 uv, float vc) {
      vec2 c = vec2((uBand.x + uBand.y) * 0.5, vc), hs = vec2((uBand.y - uBand.x) * 0.5, uRow.z);
      vec2 q = abs((uv - c) * uScreen) - hs * uScreen + uBand.z;
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uBand.z;
      return 1.0 - smoothstep(-0.0008, 0.0008, d);
    }
    // a ring that grows out of each tappable spot and fades, like a radar ping, over a faint glow
    float hintA(vec2 uv) {
      float a = 0.0;
      for (int i = 0; i < 3; i++) {
        vec4 h = uHint[i];
        if (h.w <= 0.0) continue;
        float r = length((uv - h.xy) * uScreen) / ${(TOUCH_SIZE / 2).toFixed(4)};
        float ph = fract(uHintT / ${HINT_PERIOD.toFixed(2)} + h.z);
        float ring = (1.0 - smoothstep(0.0, 0.08, abs(r - (0.5 + ph * 0.85)))) * pow(1.0 - ph, 1.5);
        float glow = (1.0 - smoothstep(0.35, 0.62, r)) * 0.16;
        a = max(a, (ring * 0.85 + glow) * h.w);
      }
      return a;
    }
    // where a pixel of a panel resized to [x0t, x1t] comes from in a layout whose panel is [x0k, x1k]:
    // content scales with the panel's unit (its width, capped), anchored to the panel's left and right
    // ends (right-aligned text, card edges) and, below ySplit of its height, to its bottom (cards)
    vec2 layoutMap(vec2 uv, float x0t, float x1t, float x0k, float x1k, float cap, float ySplit) {
      float Wt = x1t - x0t, Wk = x1k - x0k;
      float sc = min(Wk, cap) / min(Wt, cap);
      float dx = uv.x - x0t;
      float xs = dx < Wt * 0.5 ? x0k + dx * sc : x1k - (x1t - uv.x) * sc;
      float H = uPanelV.y - uPanelV.x, dTop = uPanelV.y - uv.y;
      float ys = dTop < H * ySplit ? uPanelV.y - dTop * sc : uPanelV.x + (uv.y - uPanelV.x) * sc;
      return vec2(clamp(xs, x0k + 0.001, x1k - 0.001), clamp(ys, uPanelV.x + 0.002, uPanelV.y - 0.002));
    }
    // touch indicator (44 pt): soft fill, a bright rim, fades out past it — same stops as drawTouch
    float touchA(vec2 uv) {
      if (uTouch.w <= 0.0) return 0.0;
      float r = length((uv - uTouch.xy) * uScreen) / (${(TOUCH_SIZE / 2).toFixed(4)} * uTouch.z);
      if (r >= 1.0) return 0.0;
      float a = r < 0.62 ? mix(0.42, 0.22, r / 0.62)
              : r < 0.8 ? mix(0.22, 0.5, (r - 0.62) / 0.18)
              : r < 0.86 ? mix(0.5, 0.12, (r - 0.8) / 0.06)
              : mix(0.12, 0.0, (r - 0.86) / 0.14);
      return a * uTouch.w;
    }
    // Page turn drawn on the glass, seen from above: the page (spine → control column) rolls over a
    // cylinder whose fold line moves from the free edge to the spine. Nothing leaves the screen.
    // Forward the right page turns to the left; back it is the same, mirrored (x → 1 − x).
    vec4 pageCurl(vec2 uv, vec4 A, float hi) {
      bool fwd = uDir > 0.5;
      float x = fwd ? uv.x : 1.0 - uv.x;            // page space: spine at 0.5, free edge at hi
      float W = hi - 0.5;
      float q = uProg;
      float R = 0.045 * sin(3.14159 * q) + 0.002;   // the curl is widest mid-turn, flat at both ends
      float f = mix(hi + R, 0.5, q) + (uv.y - 0.5) * 0.05 * sin(3.14159 * q); // fold line, slightly diagonal
      float a = f - 0.5;                             // flat length still lying on the right
      #define TEX(t, px) texture2D(t, vec2(fwd ? (px) : 1.0 - (px), uv.y))
      // the back is the new view's page half only: past the column's edge it is plain page background
      #define BACK(sv) TEX(mapB, 0.5 - (fwd ? (sv) : min(sv, uPage.y - 0.503)))
      // back of the page = the new view's facing half; it lands mirrored on the other side of the spine
      float s;
      // 1 · the rolled-over part lying on top (back side up)
      s = a + 3.14159 * R + (f - x);
      if (x <= f && s <= W && s >= a + 3.14159 * R) {
        vec4 b = BACK(s);
        return vec4(b.rgb * 0.97, 1.0);
      }
      // 2 · the curl itself (back side outside), shaded across the cylinder
      if (x > f && x < f + R) {
        float k = (x - f) / R;
        float phi = 3.14159 - asin(k);
        s = a + R * phi;
        if (s > W) { phi = asin(k); s = a + R * phi; }
        if (s <= W) {
          vec4 b = BACK(s);
          return vec4(b.rgb * (0.72 + 0.28 * sqrt(1.0 - k * k)), 1.0);
        }
      }
      // 3 · the part of the old page still lying flat
      if (x <= f && x >= 0.5) {
        vec4 o = A;
        o.rgb *= 1.0 - 0.25 * smoothstep(f - 0.03, f, x) * step(0.004, R); // it bends up into the fold
        return o;
      }
      // 4 · uncovered: the new page beyond the curl (in its shadow), the old one under the approaching page
      vec4 n = x >= 0.5 ? TEX(mapB, x) : A;
      if (x >= 0.5) n.rgb *= 1.0 - 0.35 * exp(-max(x - f - R, 0.0) * 60.0) * step(0.004, R);
      else {
        float edge = f - (W - a - 3.14159 * R);    // where the free edge lies on top, left of the spine
        n.rgb *= 1.0 - 0.3 * exp(-max(edge - x, 0.0) * 60.0) * step(0.004, R) * step(x, edge + 0.0001);
      }
      return n;
      #undef TEX
      #undef BACK
    }
    vec4 dualSample(vec2 uv) {
      float ring = 0.0;
      if (uPress.w > 0.0) {
        // paper gives under the stamp, then a ring wave runs out from it (the haptic, made visible)
        vec2 d = (uv - uPress.xy) * vec2(uAspect, 1.0);
        float r = length(d), front = uPress.z * 0.32;
        ring = sin((r - front) * 110.0) * exp(-pow((r - front) * 16.0, 2.0)) * (1.0 - uPress.z);
        float dent = exp(-r * r * 700.0) * uPress.w;
        uv -= normalize(d + 1e-5) / vec2(uAspect, 1.0) * (ring * 0.0035 + dent * 0.0025);
      }
      vec4 A = screenSample(uv);
      vec4 c = A;
      if (uProg > 0.0 && uMode > 1.5) {
        // the split resizes on the GPU from two painted layouts: panels slide to their new edges, content
        // re-scales with them, and the old layout hands over to the new one mid-way (they nearly match)
        float p = smoothstep(0.0, 1.0, uProg);
        vec4 Lt = mix(uL0, uL1, p);
        float w = smoothstep(0.3, 0.7, p);
        // above and below the panels is plain screen background: no panel sampling there, or the
        // clamped edge row of the panels smears into streaks
        bool inRow = uv.y >= uPanelV.x && uv.y <= uPanelV.y;
        if (!inRow) { if (uv.x < Lt.w) c = texture2D(map, vec2((uL0.y + uL0.z) * 0.5, 0.5)); }
        else if (uv.x >= Lt.x && uv.x <= Lt.y) {
          c = mix(texture2D(map, layoutMap(uv, Lt.x, Lt.y, uL0.x, uL0.y, 10.0, 2.0)),
                  texture2D(mapB, layoutMap(uv, Lt.x, Lt.y, uL1.x, uL1.y, 10.0, 2.0)), w);
        } else if (uv.x >= Lt.z && uv.x <= Lt.w) {
          c = mix(texture2D(map, layoutMap(uv, Lt.z, Lt.w, uL0.z, uL0.w, uCapR, 0.73)),
                  texture2D(mapB, layoutMap(uv, Lt.z, Lt.w, uL1.z, uL1.w, uCapR, 0.73)), w);
        } else if (uv.x < Lt.w) {
          c = texture2D(map, vec2((uL0.y + uL0.z) * 0.5, uv.y)); // the gap: plain screen background
        }
        // the control column (right of the detail) is the same in both layouts: A as is
      }
      else if (uProg > 0.0) {
        vec4 B = texture2D(mapB, uv);
        if (uMode < 0.5) {
          // the detail scrolls: old content slides up and out, the new day rises in from below.
          // Whatever both views share (panel, rail, labels like "Today") stays put; only what changed moves.
          // Fades through the panel background (the darker of the two), so never a double exposure.
          vec4 bg = min(A, B);
          if (uv.x < uDetail) {
            if (uRow.w > 0.5) {
              // the list: the highlight leaves the old day's row, glides, and lands on the new one
              float inOld = step(abs(uv.y - uRow.x), uRow.z), inNew = step(abs(uv.y - uRow.y), uRow.z);
              c = inOld > 0.5 ? mix(A, B, smoothstep(0.0, 0.3, uProg))
                : inNew > 0.5 ? mix(A, B, smoothstep(0.7, 1.0, uProg)) : mix(A, B, uProg);
              float travel = smoothstep(0.12, 0.88, uProg);
              float bandA = smoothstep(0.0, 0.3, uProg) * (1.0 - smoothstep(0.7, 1.0, uProg));
              c.rgb = mix(c.rgb, vec3(1.0), 0.06 * bandA * bandMask(uv, mix(uRow.x, uRow.y, travel)));
            } else c = B;
          }
          else {
            // cascade: lower blocks start later, so the day reads top → bottom (title, weather, plan, cards)
            float dv = clamp((uPanelV.y - uv.y) / (uPanelV.y - uPanelV.x), 0.0, 1.0);
            float p = clamp((uProg - dv * 0.3) / 0.7, 0.0, 1.0);
            vec2 uvOld = uv - vec2(0.0, ${DAY_SLIDE.toFixed(3)} * p);           // moving up
            vec2 uvNew = uv + vec2(0.0, ${DAY_SLIDE.toFixed(3)} * (1.0 - p));   // coming up from below
            vec4 Ao = screenSample(uvOld), Bn = texture2D(mapB, uvNew);
            vec4 Bo = texture2D(mapB, uvOld), An = screenSample(uvNew);
            float diff = max(max(length(A.rgb - B.rgb), length(Ao.rgb - Bo.rgb)), length(An.rgb - Bn.rgb));
            if (diff < 0.02) c = A;
            else {
              float aOld = 1.0 - smoothstep(0.0, 0.5, p);
              float aNew = smoothstep(0.45, 1.0, p);
              c = mix(mix(bg, Ao, aOld), Bn, aNew);
            }
            // the city name is the split-flap overlay's: keep the panel plain under it
            if (uFlap > 0.5 && uv.x > uTitle.x && uv.x < uTitle.y && uv.y > uTitle.z && uv.y < uTitle.w)
            {
              // the panel's own colour at this x: the rows just above and below the name, darker of the
              // two (glyphs are light), so the patch matches the panel's gradient with no visible box
              vec4 up = texture2D(map, vec2(uv.x, uTitle.w + 0.006)), dn = texture2D(map, vec2(uv.x, uTitle.z - 0.006));
              c = min(up, dn);
            }
          }
        }
        else {
          float hi = uPage.y;
          // the turning page is a whole half of the screen (spine → edge), so its back covers the other half
          // exactly; the control column simply lies on top of it and changes colour on its own
          if (uv.x < hi) c = pageCurl(uv, A, 1.0);
          else {
            // the column (and the margin) changes colour with the tab: early on the right, as the page lands on the left
            c = mix(A, B, uv.x > 0.5 ? smoothstep(0.0, 0.12, uProg) : smoothstep(0.75, 1.0, uProg));
          }
        }
      }
      c.rgb *= 1.0 + ring * 0.06;
      c.rgb = mix(c.rgb, vec3(1.0, 0.69, 0.44), hintA(uv)); // the accent: orange means "act here"
      c.rgb = mix(c.rgb, vec3(1.0), touchA(uv));
      return c;
    }`;
  function screenMat(map, { overlay = false, bend = false, dual = false, grad }) {
    const m = new THREE.MeshBasicMaterial({
      map, toneMapped: false, transparent: overlay, opacity: overlay ? 0 : 1, depthWrite: !overlay,
      alphaTest: overlay ? 0 : 0.5, polygonOffset: overlay, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    });
    const u = {
      uMotion: { value: 0 },
      uGrad: { value: new THREE.Vector2(...grad) },
      uTexel: { value: new THREE.Vector2(1 / map.image.width, 1 / map.image.height) },
    };
    m.userData.u = u;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u, bend ? foldU : {}, dual ? dualU : {});
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <map_pars_fragment>", `#include <map_pars_fragment>\n${BLUR_GLSL}\n${dual ? DUAL_GLSL : ""}`)
        .replace("#include <map_fragment>", dual ? "diffuseColor *= dualSample(vMapUv);" : "diffuseColor *= screenSample(vMapUv);");
      if (bend) {
        sh.vertexShader = `${FOLD_GLSL}\n${sh.vertexShader}`.replace(
          "#include <begin_vertex>",
          "vec2 folded = bendStrip(position.xy);\nvec3 transformed = vec3(folded, position.z);",
        );
      }
    };
    m.customProgramCacheKey = () => `screen-${bend ? "bend" : "rigid"}${dual ? "-dual" : ""}`;
    return m;
  }

  const ri = MODEL.innerR, ro = MODEL.outerR, rs = MODEL.outerSpineR;
  const INNER_CORNERS = [ri, ri, ri, ri]; // the sheet's four outer corners
  const OUTER_CORNERS = [rs, ro, ro, rs]; // closed: spine on the canvas left, outer edge on the right
  // screen sizes in world units: the UI places its control column by physical position (see screens.js)
  const OUTER_DIMS = { w: OW, h: OH }, INNER_DIMS = { w: SW * 2, h: SH };
  if (import.meta.env.DEV) window.__inner = { dims: INNER_DIMS, split: () => splitNow };
  const tex = {
    boarding: screenTexture(OW, OH, (c) => outerBoarding(c, OUTER_DIMS), OUTER_CORNERS),
    home: screenTexture(OW, OH, (c) => outerHome(c, OUTER_DIMS), OUTER_CORNERS),
    landed: screenTexture(OW, OH, (c) => outerLanded(c, OUTER_DIMS), OUTER_CORNERS),
    aod: screenTexture(OW, OH, (c) => outerAod(c, OUTER_DIMS), OUTER_CORNERS),
  };
  // the inner screen: two slots, the current view and the one it is turning or fading into
  const slots = [0, 1].map(() => ({ tex: screenTexture(SW * 2, SH, () => {}, INNER_CORNERS), key: null }));
  // inner: the cover half (u < 0.5) blurs toward its outer edge (u = 0); outer: away from the spine
  const INNER_GRAD = [0.5, 0], OUTER_GRAD = [0, 1];
  const mats = {
    inner: screenMat(slots[0].tex, { bend: true, dual: true, grad: INNER_GRAD }),
    boarding: screenMat(tex.boarding, { grad: OUTER_GRAD }),
    landed: screenMat(tex.landed, { overlay: true, grad: OUTER_GRAD }),
    aod: screenMat(tex.aod, { overlay: true, grad: OUTER_GRAD }),
    home: screenMat(tex.home, { overlay: true, grad: OUTER_GRAD }),
  };
  if (import.meta.env.DEV) Object.assign(window.__duo, { mats, slots });

  // the sheet lies where the model's glass is, just under the frame lip; plenty of columns for the bend
  const innerY = MODEL.innerZ * S + T / 2; // model z → root y for the base half
  foldU.uPivotY.value = T - innerY;
  function sheet(mat, lift) {
    const g = new THREE.PlaneGeometry(SW * 2, SH, 120, 1);
    g.rotateX(-Math.PI / 2); // canvas top → -z, canvas left → -x (cover side)
    const m = new THREE.Mesh(g, mat);
    m.position.y = innerY + lift;
    m.frustumCulled = false; // the shader moves vertices outside the plane's bounds
    m.renderOrder = mat.transparent ? 3 : 0;
    root.add(m);
    return m;
  }
  const planes = { inner: sheet(mats.inner, 0.0004) };
  if (import.meta.env.DEV) window.__duo.planes = planes;
  // black backing under the sheet, out to the frame's inner wall: the sheet stops short of the frame,
  // and through that gap the model's insides (USB-C port, hinge parts) showed as light bits at the edge.
  // It bends with the sheet (same fold shader) and stays inside the frame's outer bounds.
  {
    const PAD = 0.035; // world units each side; the frame's outer edge is ~0.05 beyond the sheet
    // rounded like the frame's corners, so no square black corner pokes past the body
    const BW = SW * 2 + 2 * PAD, BH = SH + 2 * PAD, BPX = 512 / BW;
    const bc = makeCanvas(512, BH * BPX), bx = bc.getContext("2d");
    bx.fillStyle = "#000"; bx.beginPath(); bx.roundRect(0, 0, bc.width, bc.height, (ri + PAD) * BPX); bx.fill();
    const backing = sheet(screenMat(new THREE.CanvasTexture(bc), { bend: true, grad: INNER_GRAD }), 0);
    backing.geometry.dispose();
    // the drop below the sheet goes into the geometry, not the mesh position: the fold shader rotates
    // local positions, so the gap then follows each half's normal instead of staying world-vertical
    backing.geometry = new THREE.PlaneGeometry(BW, BH, 120, 1).rotateX(-Math.PI / 2).translate(0, -0.0015, 0);
  }
  let globeDay = 0; // eased 0 (no day chosen) … 1 (turned to the chosen city)
  let splitNow = 0; // inner split: 0 equal panels (partly folded) or 1 list + wide detail (flat)
  let splitMorph = null, splitReady = false; // a running GPU resize between the two layouts
  // screen fraction (u → right, v → down) → root position on the flat spread
  const onScreen = (u, v, lift = OVERLAY_Y) => new THREE.Vector3((u - 0.5) * SW * 2, innerY + lift, (v - 0.5) * SH);

  // outer screen sits on the back of the cover; flipped so it reads upright once the cover is closed
  for (const [key, off] of [["boarding", 0.0008], ["landed", 0.0012], ["aod", 0.0014], ["home", 0.0016]]) {
    const g = new THREE.PlaneGeometry(OW, OH);
    g.rotateZ(Math.PI);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, mats[key]);
    m.position.set(MODEL.outerX * S, MODEL.outerZ * S - T / 2 - off, 0);
    m.renderOrder = mats[key].transparent ? (key === "home" ? 4 : 3) : 0;
    planes[key] = m;
    pivot.add(m);
  }
  // finale overlays on the outer home screen (children of it, so they fade and fold with it):
  // the touch on "Close the trip", the BER entry stamp in the accent ink, and its haptic ring.
  // Canvas fraction (u → right, v → down) → the plane's local space (it is turned so it reads upright)
  const outerSpot = (o, u, v, lift) => o.position.set((0.5 - u) * OW, -lift, (v - 0.5) * OH);
  function outerOverlay(size, canvas, order) {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    const g = new THREE.PlaneGeometry(size, size);
    g.rotateZ(Math.PI);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
    m.renderOrder = order;
    m.visible = false;
    planes.home.add(m);
    return m;
  }
  const homeSpots = outerHomeSpots(OUTER_DIMS);
  const homeTouch = outerOverlay(TOUCH_SIZE, (() => { const c = makeCanvas(256, 256); drawTouch(c); return c; })(), 7);
  const homeStamp = outerOverlay(ENTRY_SIZE, stampCanvas("entry", "#ff9a3c"), 5);
  const homeRing = outerOverlay(ENTRY_SIZE, (() => { const c = makeCanvas(256, 256); drawRing(c); return c; })(), 6);
  homeStamp.rotation.y = THREE.MathUtils.degToRad(ENTRY_STAMP.rot);
  let outerLit = 0, aodLit = 0, homePressed = false;

  // ---------- warm light leaking from the fold ----------
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uI: { value: 0 }, uColor: { value: WARM } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uI; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float along = exp(-vUv.x * 3.2);                       // bright at the spine, fading outwards
        float ends = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        gl_FragColor = vec4(uColor * along * ends * uI, 1.0);
      }`,
  });
  const GLOW_L = 0.9;
  const glowGeo = new THREE.PlaneGeometry(GLOW_L, H * 1.05);
  glowGeo.rotateX(Math.PI / 2);
  glowGeo.translate(GLOW_L / 2, 0, 0);
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(0, T, 0);
  root.add(glow);
  const foldLight = new THREE.PointLight(WARM, 0, 2.2, 1.6);
  root.add(foldLight);

  // ---------- globe rising from the fold, hovering over the open book ----------
  const globe = createGlobe({ reducedMotion });
  root.add(globe.group);

  // ---------- overlays on the spread: touch, island banner, arrival stamp + ring, memory card ----------
  function overlay(w, h, cw, ch, draw, order) {
    const c = makeCanvas(cw, ch);
    draw?.(c);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
    m.renderOrder = order;
    m.visible = false;
    root.add(m);
    return { m, c, t };
  }
  const cursorO = overlay(TOUCH_SIZE, TOUCH_SIZE, 256, 256, drawTouch, 31);
  const ringO = overlay(STAMP_SIZE, STAMP_SIZE, 256, 256, drawRing, 12);
  const bannerO = overlay(BANNER_W, BANNER_H, Math.round(BANNER_W / BANNER_H * 160), 160, null, 25);
  const dimO = overlay(SW * 2, SH, 4, 4, (c) => { const x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, 4, 4); }, 20);
  // split-flap city name: a small canvas over the title box (sized per frame by scale), repainted only while flipping
  const FLAP_W = 0.6, FLAP_H = 0.11;
  const flapO = overlay(FLAP_W, FLAP_H, 1200, Math.round(1200 * FLAP_H / FLAP_W), null, 26);
  const cardO = overlay(CARD_W, CARD_H, 1600, Math.round(1600 * CARD_H / CARD_W), null, 21);
  const arrivalIdx = arrivalStamp();
  const stampO = overlay(STAMP_SIZE, STAMP_SIZE, 384, 384, (c) => c.getContext("2d").drawImage(stampCanvas(arrivalIdx), 0, 0), 11);
  stampO.m.rotation.y = THREE.MathUtils.degToRad(-STAMPS[arrivalIdx].rot);
  let bannerP = -1, cardIdx = null, pressedOnce = false;
  const cursor = { on: false, u: 0, v: 0 };

  // ---------- per-frame update from the timeline state ----------
  const look = new THREE.Vector3();
  let shake = 0;
  const sway = { y: 0, z: 0, bob: 0 };
  let onStamp = () => {};

  // paint a view into a slot unless it is already there (or in the other slot: then swap)
  function showSlot(i, v, split = splitNow) {
    const key = `${viewKey(v)}|${isPages(v.tab) ? "" : split}`;
    if (slots[i].key === key) return;
    const j = 1 - i;
    if (slots[j].key === key) [slots[i], slots[j]] = [slots[j], slots[i]];
    else {
      slots[i].tex.userData.repaint((c) => innerView(c, INNER_DIMS, v, split));
      slots[i].key = key;
    }
    mats.inner.map = slots[0].tex;
  }

  const hint = { key: null, idle: 99, k: 0 };
  function place(o, u, v, lift) { o.m.position.copy(onScreen(u, v, lift)); }
  function updateOverlays(st, flat, time, dt) {
    const view = st.to;
    // touch indicator: appears, breathes, presses (shrinks), lets go
    const tt = st.touch;
    // drawn by the screen shader, so it sits on the glass at any hinge angle (90° list taps too)
    if (tt) {
      const e = THREE.MathUtils.smoothstep;
      const pulse = tt.t < 0.7 ? 1 + 0.07 * Math.sin(time * 5) : 1 - 0.22 * e(tt.t, 0.7, 0.78) + 0.35 * e(tt.t, 0.78, 1);
      const op = e(tt.t, 0, 0.2) * (1 - e(tt.t, 0.82, 1)) * (tt.t > 0.7 && tt.t < 0.8 ? 1.25 : 1);
      dualU.uTouch.value.set(tt.u, 1 - tt.v, pulse, op); // texture v runs bottom-up
    } else dualU.uTouch.value.w = 0;

    // "try it": until the visitor taps, ping what can be tapped; after a tap, quiet, and back when idle
    const hk = viewKey(view);
    if (hk !== hint.key) { if (st.free && hint.key) hint.idle = 0; hint.key = hk; }
    hint.idle += dt;
    const hintOn = st.free && flat && hint.idle > HINT_IDLE && !(st.transitionProgress < 1);
    hint.k += ((hintOn ? 1 : 0) - hint.k) * (1 - Math.exp(-dt * 4));
    const spots = view.tab === "stamps"
      ? [{ tab: "trip" }, { stamp: 1 }, { tab: "map" }]
      : [{ tab: view.tab === "map" ? "trip" : "map" }, { tab: "stamps" }, { day: view.day >= 0 ? (view.day + 1) % 8 : 3 }];
    spots.forEach((w, i) => {
      const p = innerSpot(INNER_DIMS, view, splitNow, w);
      dualU.uHint.value[i].set(p.u, 1 - p.v, i / 3, hint.k);
    });
    dualU.uHintT.value = time;
    cursorO.m.visible = flat && cursor.on;
    if (cursor.on) { place(cursorO, cursor.u, cursor.v, 0.0045); cursorO.m.material.opacity = 0.55; cursorO.m.scale.setScalar(0.85); }

    // island → banner, anchored on the column top where the under-display camera is
    const colU = innerSpot(INNER_DIMS, view, splitNow, { tab: "trip" }).u;
    const bp = Math.round(st.banner * 60) / 60;
    bannerO.m.visible = flat && bp > 0;
    if (bp !== bannerP) { drawBanner(bannerO.c, bp); bannerO.t.needsUpdate = true; bannerP = bp; }
    if (bp > 0) {
      bannerO.m.position.copy(onScreen(colU, 0.5 - 0.53 / SH, 0.005));
      bannerO.m.position.x += BANNER_H / 2 - BANNER_W / 2;
      bannerO.m.material.opacity = 1;
    }

    // arrival stamp: pressed in from 1.15× to 1×, then baked into the page (view.arrived)
    const sp = innerSpot(INNER_DIMS, view, splitNow, { stamp: arrivalIdx });
    const pr = st.press;
    stampO.m.visible = flat && pr > 0 && pr < 1 && !view.arrived;
    if (stampO.m.visible) {
      place(stampO, sp.u, sp.v, 0.002);
      stampO.m.scale.setScalar(1.15 - 0.15 * THREE.MathUtils.smoothstep(pr, 0, 0.35));
      stampO.m.material.opacity = THREE.MathUtils.smoothstep(pr, 0, 0.2) * 0.92;
    }
    if (pr > 0.3 && !pressedOnce) { pressedOnce = true; shake = 0.6; onStamp(arrivalIdx); }
    if (pr < 0.3) pressedOnce = false;
    const rp = st.ripple;
    ringO.m.visible = flat && rp > 0 && rp < 1;
    if (ringO.m.visible) {
      place(ringO, sp.u, sp.v, 0.003);
      ringO.m.scale.setScalar(0.5 + rp * 1.6);
      ringO.m.material.opacity = 0.7 * (1 - rp);
    }
    dualU.uPress.value.set(sp.u, 1 - sp.v, rp, rp > 0 && rp < 1 ? 1 - rp : 0); // map uv: v points up

    // memory card grows out of the tapped stamp; the spread dims behind it
    const cp = st.card;
    const idx = st.openedStamp;
    cardO.m.visible = dimO.m.visible = flat && cp > 0.001 && idx != null;
    if (cardO.m.visible) {
      if (idx !== cardIdx) { drawCard(cardO.c, idx); cardO.t.needsUpdate = true; cardIdx = idx; }
      const from = innerSpot(INNER_DIMS, view, splitNow, { stamp: idx });
      const a = onScreen(from.u, from.v, 0.006), b = onScreen(0.47, 0.5, 0.006);
      cardO.m.position.lerpVectors(a, b, cp);
      cardO.m.scale.setScalar(THREE.MathUtils.lerp(STAMP_SIZE / CARD_W, 1, cp));
      cardO.m.rotation.y = THREE.MathUtils.degToRad(-STAMPS[idx].rot) * (1 - cp);
      cardO.m.material.opacity = THREE.MathUtils.smoothstep(cp, 0, 0.25);
      place(dimO, 0.5, 0.5, 0.0055);
      dimO.m.material.opacity = 0.38 * cp;
    }
  }

  // "Close the trip": the touch presses, the BER entry stamp is pressed in, the haptic ring spreads
  function updateHome(s, lit, time) {
    const e = THREE.MathUtils.smoothstep;
    const t = s.hTap;
    homeTouch.visible = t > 0 && t < 1;
    if (homeTouch.visible) {
      const pulse = t < 0.7 ? 1 + 0.07 * Math.sin(time * 5) : 1 - 0.22 * e(t, 0.7, 0.78) + 0.35 * e(t, 0.78, 1);
      outerSpot(homeTouch, homeSpots.button.u, homeSpots.button.v, 0.0012);
      homeTouch.scale.setScalar(pulse);
      homeTouch.material.opacity = e(t, 0, 0.2) * (1 - e(t, 0.82, 1)) * 0.9 * lit;
    }
    const pr = s.hPress;
    homeStamp.visible = pr > 0;
    if (homeStamp.visible) {
      outerSpot(homeStamp, homeSpots.stamp.u, homeSpots.stamp.v, 0.0006);
      homeStamp.scale.setScalar(1.15 - 0.15 * e(pr, 0, 0.35));
      homeStamp.material.opacity = e(pr, 0, 0.2) * 0.92 * lit;
    }
    if (pr > 0.3 && !homePressed) { homePressed = true; shake = 0.6; onStamp("entry"); }
    if (pr < 0.3) homePressed = false;
    const rp = s.hRipple;
    homeRing.visible = rp > 0 && rp < 1;
    if (homeRing.visible) {
      outerSpot(homeRing, homeSpots.stamp.u, homeSpots.stamp.v, 0.0009);
      homeRing.scale.setScalar(0.5 + rp * 1.6);
      homeRing.material.opacity = 0.7 * (1 - rp) * lit;
    }
  }

  // raycast: pointer (NDC) → screen fraction on the flat spread, or null
  const raycaster = new THREE.Raycaster();
  function pick(x, y) {
    if (!planes.inner.visible) return null;
    raycaster.setFromCamera({ x, y }, camera);
    const hit = raycaster.intersectObject(planes.inner, false)[0];
    return hit?.uv ? { u: hit.uv.x, v: 1 - hit.uv.y } : null;
  }

  function update(s, dt, time, pointer, aspect) {
    const a = THREE.MathUtils.degToRad(s.angle);

    // hinge
    pivot.rotation.z = -(Math.PI - a);
    // the round spine fills the outside of the fold when closed; as the phone opens it shrinks under the
    // display so it never pokes up between the pages (top stays below the glass at every angle ≥ 80°)
    const sink = THREE.MathUtils.smoothstep(s.angle, 20, 80);
    hinge.scale.set(T * (1 - sink * 0.55), 1, T * (1 - sink * 0.55));
    hinge.position.set(0, T * (1 - sink * 0.5), 0);
    // keep the visible shape centred: closed/tent centre is half a page to the right
    root.position.set(s.ox, s.oy, 0); // keeps the visible shape centred in each pose

    // fold light peaks while the gap is narrow, then softens as the phone opens wide
    const gap = Math.sin(Math.min(a, Math.PI * 0.999));
    // light only while the gap is narrow: 0 → 60°, fully off by 60° (and so at 90°)
    const leak = THREE.MathUtils.smoothstep(s.angle, 2, 22) * (1 - THREE.MathUtils.smoothstep(s.angle, 30, 60));
    glow.rotation.z = a / 2;
    glow.scale.x = 0.25 + gap * 0.75;
    glowMat.uniforms.uI.value = leak * (0.55 + 0.45 * (1 - gap * 0.5));
    foldLight.position.set(Math.cos(a / 2) * 0.12, T + Math.sin(a / 2) * 0.12, 0);
    foldLight.intensity = leak * 2.4;

    // flexible sheet follows the hinge; transition blur/darken as in the reference:
    // the cover's half of the sheet is sharp from 90° up and fully soft when closed,
    // the outer screen softens away from the spine while the phone opens and is off when flat
    foldU.uFold.value = pivot.rotation.z;
    // finale: the inner screen keeps full brightness and contrast while it closes, then switches off
    // over the last 20° like a display going to sleep (and wakes the same way when it opens again)
    // ...except the archive opening, which opens exactly like the first unfold (blur and all)
    const reopen = s.reopen > 0.5;
    const fin = s.fin > 0.5 && !reopen;
    const innerMotion = fin ? 0 : 1 - THREE.MathUtils.clamp(s.angle / 90, 0, 1);
    const innerOn = fin ? THREE.MathUtils.smoothstep(s.angle, 2, 20) : 1;
    const outerMotion = THREE.MathUtils.clamp(s.angle / 90, 0, 1);
    mats.inner.userData.u.uMotion.value = innerMotion;
    mats.boarding.userData.u.uMotion.value = mats.home.userData.u.uMotion.value = outerMotion;
    const dim = 1 - s.wire * 0.65;
    const outerOn = s.angle >= 179.5 ? 0 : 1;
    mats.inner.color.setScalar(dim * innerOn);
    mats.boarding.color.setScalar(s.fin > 0.5 ? 0 : outerOn); // finale: the pass is gone, the screen is off until it lands
    mats.home.color.setScalar(outerOn);
    mats.landed.color.setScalar(outerOn);
    mats.landed.userData.u.uMotion.value = outerMotion;
    // HIG split: equal panels with a reserved region at the fold while partly folded, list narrows
    // and the detail widens only as the phone lies flat. This is layout, the only thing the angle decides.
    // two layouts, not a reflow per angle step: each repaint of the 2K screen costs 35–110 ms on the CPU,
    // so 12 steps read as a stutter. The split flips once (with hysteresis) and the GPU morphs between
    // the two painted layouts in real time.
    const wantSplit = s.angle > SPLIT_AT[1] ? 1 : s.angle < SPLIT_AT[0] ? 0 : splitNow;
    const st = ui.getState();
    let prog = st.transitionProgress, A = st.from, B = st.to;
    if (prog >= 1) { A = B; prog = 0; }
    const morphable = prog === 0 && !isPages(A.tab);
    if (!splitMorph && wantSplit !== splitNow) {
      if (morphable && splitReady) splitMorph = { to: wantSplit, t: 0, painted: false };
      else splitNow = wantSplit; // mid UI transition or first frame: just take the new layout
    }
    if (splitMorph && !morphable) { splitNow = splitMorph.to; splitMorph = null; }
    splitReady = true;
    showSlot(0, A);
    if (splitMorph) {
      showSlot(1, A, splitMorph.to);
      // the one repaint lands on this frame; the motion starts from the next one
      if (splitMorph.painted) splitMorph.t = Math.min(1, splitMorph.t + dt / SPLIT_MS * 1000);
      splitMorph.painted = true;
      dualU.uL0.value.fromArray(innerPanelsU(INNER_DIMS, splitNow));
      dualU.uL1.value.fromArray(innerPanelsU(INNER_DIMS, splitMorph.to));
      dualU.uCapR.value = 1.1 / 1.4 / (SW * 2);
      if (splitMorph.t >= 1) { splitNow = splitMorph.to; splitMorph = null; showSlot(0, A); }
    }
    else if (prog > 0) showSlot(1, B);
    const flat = s.angle >= 179;
    const fwd = B.tab === "stamps";
    dualU.mapB.value = slots[1].tex;
    dualU.uPanelV.value.set(0.5 - 0.55 / SH, 0.5 + 0.55 / SH);
    // a day change in the same tab: glide the list highlight, and (flat) flip the city name
    const dayChange = !splitMorph && prog > 0 && st.mode !== "page" && A.tab === B.tab && !isPages(A.tab)
      && A.day >= 0 && B.day >= 0 && A.day !== B.day;
    dualU.uRow.value.w = 0;
    dualU.uFlap.value = 0;
    flapO.m.visible = false;
    if (dayChange) {
      const so = innerSpot(INNER_DIMS, A, splitNow, { day: A.day }), sn = innerSpot(INNER_DIMS, B, splitNow, { day: B.day });
      const s1 = innerSpot(INNER_DIMS, B, splitNow, { day: Math.min(B.day + 1, 7) }), s0 = innerSpot(INNER_DIMS, B, splitNow, { day: Math.min(B.day + 1, 7) - 1 });
      const L = innerPanelsU(INNER_DIMS, splitNow), pw = L[1] - L[0];
      dualU.uRow.value.set(1 - so.v, 1 - sn.v, Math.abs(s1.v - s0.v) * 0.42, 1);
      dualU.uBand.value.set(L[0] + 0.03 * pw, L[0] + 0.97 * pw, 0.03 * pw * SW * 2);
      if (A.tab === "trip" && s.angle >= 179) {
        const tb = innerTitleBox(INNER_DIMS, splitNow);
        dualU.uTitle.value.set(tb.u0, tb.u1, 1 - tb.v1, 1 - tb.v0);
        dualU.uFlap.value = 1;
        const fk = `${A.day}>${B.day}|${prog.toFixed(3)}`;
        if (flapO.key !== fk) { drawFlapTitle(flapO.c, DAYS[A.day].city, DAYS[B.day].city, prog); flapO.t.needsUpdate = true; flapO.key = fk; }
        // uniform scale to the box height (the canvas is 20 u tall), left edge on the box's left edge
        const k = ((tb.v1 - tb.v0) * SH) / FLAP_H;
        const cu = tb.u0 + (FLAP_W * k) / (SW * 2) / 2, cv = (tb.v0 + tb.v1) / 2;
        flapO.m.position.copy(onScreen(cu, cv, OVERLAY_Y));
        flapO.m.scale.set(k, 1, k);
        flapO.m.material.opacity = 1;
        flapO.m.visible = true;
      }
    }
    dualU.uProg.value = splitMorph ? Math.max(splitMorph.t, 1e-4) : prog;
    dualU.uMode.value = splitMorph ? 2 : st.mode === "page" ? 1 : 0;
    dualU.uDir.value = fwd ? 1 : 0;
    const colU = innerSpot(INNER_DIMS, B, splitNow, { tab: "trip" }).u - (0.13 / 2 + 0.01) / (SW * 2);
    dualU.uPage.value.set(0.5, colU);
    dualU.uDetail.value = innerDetailU(INNER_DIMS, splitNow);
    dualU.uScreen.value.set(SW * 2, SH);
    dualU.uAspect.value = (SW * 2) / SH;
    // the outer screen wakes in real time (~250 ms) once the halves have met, not stretched over the scroll
    const wantLit = (fin && s.outer > 0.5 && s.angle < 0.5) || (reopen && s.outer > 0.5);
    outerLit = THREE.MathUtils.clamp(outerLit + ((wantLit ? 1 : -1) * dt) / OUTER_ON_S, 0, 1);
    const lit = THREE.MathUtils.smoothstep(outerLit, 0, 1);
    planes.landed.visible = lit > 0.001;
    mats.landed.opacity = lit;
    planes.home.visible = lit * s.home > 0.001;
    mats.home.opacity = lit * s.home;
    // the stamp and touch sit on the glass as meshes: they soften away with the screen as it opens
    updateHome(s, lit * (1 - THREE.MathUtils.smoothstep(s.angle, 0, 25)), time);
    // Always-On Display after the last close: low brightness (~35 %) that breathes ±5 %
    const wantAod = s.fin > 0.5 && s.aod > 0.5 && s.angle < 0.5;
    aodLit = THREE.MathUtils.clamp(aodLit + ((wantAod ? 1 : -1) * dt) / AOD_ON_S, 0, 1);
    planes.aod.visible = aodLit > 0.001;
    mats.aod.opacity = THREE.MathUtils.smoothstep(aodLit, 0, 1);
    mats.aod.color.setScalar(AOD_LEVEL * (1 + 0.05 * Math.sin(time * 1.6)));
    updateOverlays(st, flat, time, dt);
    edgeMat.opacity = s.wire * 0.35;

    // phone pose
    const pk = Math.min(s.pose, 1.999);
    phone.quaternion.slerpQuaternions(POSE[Math.floor(pk)], POSE[Math.floor(pk) + 1], pk - Math.floor(pk));
    const heroT = reducedMotion ? 0 : time;
    // wide sway: the back with the camera plateau turns into view, then the boarding pass again.
    // The sway follows its target with inertia in time, not in scroll, so leaving the hero
    // while the phone shows its back turns it home calmly instead of whipping it round.
    const ease = 1 - Math.exp(-dt * SWAY_EASE);
    sway.y += (Math.sin(heroT * 0.32) * SWAY_AMP * s.hero - sway.y) * ease;
    sway.z += (Math.sin(heroT * 0.3) * 0.05 * s.hero - sway.z) * ease;
    sway.bob += (Math.sin(heroT * 0.9) * 0.025 * s.hero - sway.bob) * ease;
    wrapper.rotation.y = sway.y;
    wrapper.rotation.z = sway.z;
    wrapper.position.y = s.lift + sway.bob;

    // table
    // desk: out of the dark with the lamp; hero is a black void with the rim light only
    const lampK = KEEP_HERO_LIGHT ? 0 : s.lamp;
    desk.update({ fade: s.table, lampK, day: globeDay, phone: wrapper, angle: s.angle, aura: s.aura });
    key.intensity = 0.35 + 0.5 * (1 - lampK);
    key.castShadow = lampK < 0.01;
    hemi.intensity = 0.12 + 0.18 * lampK;
    scene.environmentIntensity = 0.35 + 0.3 * lampK;
    dofNow = USE_DOF ? s.dof : 0;

    // globe: rises out of the fold at the top of the spine and hovers above the phone with a clear gap
    const g = s.globe;
    const ge = THREE.MathUtils.smoothstep(g, 0, 1);
    globe.group.visible = SHOW_GLOBE && g > 0.001;
    globe.group.scale.setScalar(GLOBE_R * THREE.MathUtils.lerp(0.25, 1, ge));
    const d = GLOBE_FORWARD * ge;
    globe.group.position.set(d, T + d, THREE.MathUtils.lerp(-H / 2 + 0.12, -(H / 2 + GLOBE_GAP + GLOBE_R), ge));
    globe.group.quaternion.copy(POSE[1]).invert(); // axes level with the world while the book stands
    const st2 = ui.getState();
    // the globe turns to the chosen city at its own pace: the screen swaps in 250 ms, a globe doesn't
    const dayTarget = st2.to.day >= 0 ? 1 : 0;
    globeDay += (dayTarget - globeDay) * (1 - Math.exp(-dt * 2.6));
    const dayMix = THREE.MathUtils.smoothstep(globeDay, 0, 1);
    globe.update({ g, dayMix, time: reducedMotion ? 0 : time, dt, camera });

    // camera
    const k = Math.max(1, THREE.MathUtils.lerp(0.62, 0.95, Math.abs(s.upZ)) / aspect);
    look.set(s.tx, s.ty, s.tz);
    camera.position.set(s.cx, s.cy, s.cz).sub(look).multiplyScalar(k).add(look);
    // fog follows the camera distance, so a pulled-back phone view doesn't sink into the dark
    scene.fog.near = 4 * k;
    scene.fog.far = 9 * k;
    camera.position.x += pointer.x * 0.06;
    camera.position.y += pointer.y * 0.04;
    if (!reducedMotion && shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * 0.012 * shake;
      camera.position.z += (Math.random() - 0.5) * 0.012 * shake;
      shake *= Math.exp(-dt * 14);
    }
    camera.up.set(0, s.upY, s.upZ).normalize();
    camera.lookAt(look);
  }

  function resize(w, h, shiftRight) {
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    // depth of field softens the frame anyway: cap its resolution so the 90° shot keeps 60 fps on 2x screens
    composer?.setPixelRatio(Math.min(renderer.getPixelRatio(), 1.25));
    camera.aspect = w / h;
    // on wide screens the copy sits left, so the phone lives in the right part of the frame
    if (shiftRight) camera.setViewOffset(w, h, -w * 0.19, 0, w, h);
    // on tall screens the copy sits at the bottom, so lift the phone into the top part
    else if (w / h < 0.8) camera.setViewOffset(w, h, 0, h * 0.13, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    globe.resize(w, h, renderer.getPixelRatio());
  }

  return {
    renderer, update, resize, pick,
    innerDims: INNER_DIMS,
    arrival: arrivalIdx,
    get split() { return splitNow; },
    spot: (v, what) => innerSpot(INNER_DIMS, v, splitNow, what),
    setCursor(on, u = 0, v = 0) { Object.assign(cursor, { on, u, v }); },
    render: () => {
      desk.prerender(camera);
      if (composer && dofNow > 0.01) {
        // focus on the phone: the open V is the subject, the globe and the desk's far edge go soft
        bokeh.uniforms.focus.value = camera.position.distanceTo(desk.focus);
        bokeh.uniforms.aperture.value = 0.0012 * dofNow;
        composer.render();
      } else renderer.render(scene, camera);
    },
    set onStamp(fn) { onStamp = fn; },
  };
}
