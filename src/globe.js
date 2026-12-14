import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { ROUTE, DAYS, ACTIVE_DAY } from "./data.js";

// The trip globe, engraved like a banknote: a deep navy sphere, land as fine cream hatching,
// a faint graticule underneath and a thin cream rim. The travelled route glows orange above the
// surface, the rest of the trip is a cream dotted line, a small plane flies the travelled legs.
// Land mask: Natural Earth 1:50m via world-atlas (public domain), filled into an equirect canvas.
// Everything is built at unit radius; the caller scales the group to world size.

const SEA = new THREE.Color("#0d1b3a");
const INK = new THREE.Color("#efe6d2");
const ROUTE_ORANGE = new THREE.Color("#ff9a3c");
const MASK_W = 2048; // equirect land mask, px (2:1)
const HATCH_PERIOD = 3.2; // CSS px between engraving lines
const HATCH_WIDTH = 0.9; // CSS px line width
const HATCH_ANGLE = 30; // degrees from horizontal
const GRID_STEP = 15; // degrees between meridians/parallels
const GRID_ALPHA = 0.12;
const DOT_R = 0.011; // city dot radius, globe radii
const PLANE_LEN = 0.1; // plane length, globe radii
const PLANE_SPEED = 0.16; // globe radii per second along the travelled legs
const TURN_EASE = 2.2; // 1/s, how quickly the globe settles on the chosen city

const srgb = (c) => new THREE.Vector3(...c.clone().convertLinearToSRGB().toArray());
const toVec = ([lon, lat], r = 1) => {
  const la = THREE.MathUtils.degToRad(lat), lo = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)).multiplyScalar(r);
};

// great-circle legs lifted off the surface: long hops arc higher, like flight paths
function arcPoints(stops) {
  const pts = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = toVec(stops[i]), b = toVec(stops[i + 1]);
    const ang = a.angleTo(b);
    const n = Math.max(8, Math.ceil(ang * 160));
    for (let s = i ? 1 : 0; s <= n; s++) {
      const t = s / n;
      const v = new THREE.Vector3().copy(a).lerp(b, t).normalize();
      pts.push(v.multiplyScalar(1.012 + Math.sin(Math.PI * t) * (0.02 + ang * 0.35)));
    }
  }
  return pts;
}

function landMask() {
  const c = document.createElement("canvas");
  c.width = MASK_W;
  c.height = MASK_W / 2;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, c.width, c.height);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.generateMipmaps = false; // the lon seam would pick a tiny mip and draw a line
  tex.minFilter = THREE.LinearFilter;
  fetch("/land.json").then((r) => r.json()).then((polys) => {
    const sx = c.width / 360, sy = c.height / 180;
    ctx.fillStyle = "#fff";
    // each polygon on its own path: one shared even-odd path would cancel where copies overlap
    for (const off of [-360, 0, 360]) {
      for (const poly of polys) {
        ctx.beginPath();
        for (const ring of poly) {
          // unwrap across the antimeridian so Chukotka and Fiji stay whole
          let prev = ring[0][0], shift = 0;
          ring.forEach(([lon, lat], i) => {
            if (i && Math.abs(lon - prev) > 180) shift += lon < prev ? 360 : -360;
            prev = lon;
            const x = (lon + shift + 180 + off) * sx, y = (90 - lat) * sy;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          });
          ctx.closePath();
        }
        ctx.fill("evenodd");
      }
    }
    tex.needsUpdate = true;
  }).catch(() => { /* no land: the sea and graticule still read as a globe */ });
  return tex;
}

function engravedMaterial(land) {
  const rad = THREE.MathUtils.degToRad(HATCH_ANGLE);
  return new THREE.ShaderMaterial({
    transparent: true,
    toneMapped: false, // exact navy and cream, not filmic
    uniforms: {
      uLand: { value: land },
      uOpacity: { value: 1 },
      uPx: { value: 1 },
      // mixed in sRGB on purpose: a 12 % cream line should look 12 %, like ink on paper
      uSea: { value: srgb(SEA) },
      uInk: { value: srgb(INK) },
      uWarm: { value: srgb(ROUTE_ORANGE) },
      uHatchN: { value: new THREE.Vector2(-Math.sin(rad), Math.cos(rad)) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObj;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWN;
      void main() {
        vObj = position;
        vN = normalize(normalMatrix * normal);
        vWN = normalize(mat3(modelMatrix) * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      #define PI 3.141592653589793
      uniform sampler2D uLand;
      uniform float uOpacity, uPx;
      uniform vec3 uSea, uInk, uWarm;
      uniform vec2 uHatchN;
      varying vec3 vObj;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWN;
      void main() {
        vec3 p = normalize(vObj);
        float lat = asin(clamp(p.y, -1.0, 1.0));
        float lon = atan(p.x, p.z);
        float land = texture2D(uLand, vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5)).r;

        float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        // matte: only a gentle darkening toward the limb, no highlight
        vec3 col = uSea * mix(0.62, 1.0, pow(ndv, 0.7));

        // graticule as an underlay, 1 px wide
        vec2 g = vec2(lon, lat) / radians(${GRID_STEP.toFixed(1)});
        vec2 gd = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-4));
        float grid = 1.0 - min(min(gd.x, gd.y), 1.0);
        float polar = 1.0 - smoothstep(radians(70.0), radians(78.0), abs(lat)); // no meridian star at the pole
        col = mix(col, uInk, grid * polar * ${GRID_ALPHA.toFixed(2)} * smoothstep(0.0, 0.25, ndv));

        // land: parallel engraving lines at a fixed screen angle, constant pitch in CSS px
        float h = dot(gl_FragCoord.xy / uPx, uHatchN) / ${HATCH_PERIOD.toFixed(2)};
        float d = abs(fract(h) - 0.5) * ${HATCH_PERIOD.toFixed(2)};
        float aa = 0.5 / uPx + 0.25;
        float line = 1.0 - smoothstep(${(HATCH_WIDTH / 2).toFixed(3)} - aa, ${(HATCH_WIDTH / 2).toFixed(3)} + aa, d);
        float landA = smoothstep(0.3, 0.7, land);
        col = mix(col, uInk, line * landA * mix(0.5, 0.85, ndv));

        // a hairline coast keeps small islands and Italy's boot readable
        float coast = 1.0 - clamp(abs(land - 0.5) / max(fwidth(land), 1e-4) - 0.6, 0.0, 1.0);
        col = mix(col, uInk, coast * 0.35 * ndv);

        // warm bounce from the glow under the globe
        float below = smoothstep(0.1, -0.9, normalize(vWN).y);
        col = mix(col, uWarm, below * pow(1.0 - ndv, 2.0) * 0.35);

        // thin cream rim (fresnel)
        float rim = smoothstep(0.86, 0.99, 1.0 - ndv);
        col = mix(col, uInk, rim * 0.75);

        // mixed in sRGB on purpose; back to linear so three's output step (screen or composer) encodes it once
        gl_FragColor = vec4(sRGBTransferEOTF(vec4(col, 1.0)).rgb, uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}

function planeShape() {
  // top-down airliner, nose on +y, unit length
  const s = new THREE.Shape();
  const P = [
    [0, 0.5], [0.05, 0.42], [0.055, 0.12], [0.46, -0.06], [0.46, -0.13], [0.055, -0.03],
    [0.045, -0.32], [0.17, -0.42], [0.17, -0.48], [0, -0.44],
  ];
  s.moveTo(0, 0.5);
  for (let i = 1; i < P.length; i++) s.lineTo(P[i][0], P[i][1]);
  for (let i = P.length - 2; i > 0; i--) s.lineTo(-P[i][0], P[i][1]);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

function labelSprite(city, date) {
  const k = 4, w = 132 * k, h = 40 * k;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  const r = h / 2;
  ctx.fillStyle = "rgba(5,7,13,0.86)";
  ctx.strokeStyle = "rgba(239,230,210,0.28)";
  ctx.lineWidth = 1.2 * k;
  ctx.beginPath();
  ctx.roundRect(ctx.lineWidth, ctx.lineWidth, w - 2 * ctx.lineWidth, h - 2 * ctx.lineWidth, r);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ff9a3c";
  ctx.beginPath();
  ctx.arc(19 * k, h / 2, 4 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#efe6d2";
  ctx.font = `600 ${17 * k}px "Familjen Grotesk", system-ui, sans-serif`;
  ctx.fillText(city, 31 * k, h / 2 + 0.5 * k);
  const cw = ctx.measureText(city).width;
  ctx.fillStyle = "rgba(239,230,210,0.6)";
  ctx.font = `500 ${11 * k}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText(date, 31 * k + cw + 8 * k, h / 2 + 1 * k);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const sp = new THREE.Sprite(mat);
  sp.center.set(0.5, 1.6); // hangs below the city, clear of the route that runs north and east
  sp.renderOrder = 12;
  return { sp, aspect: w / h };
}

function glowSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(255,154,60,0.9)");
  g.addColorStop(0.35, "rgba(255,140,50,0.35)");
  g.addColorStop(1, "rgba(255,120,40,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  return new THREE.Sprite(mat);
}

export function createGlobe({ reducedMotion }) {
  const group = new THREE.Group(); // world-aligned by the caller; scaled to world radius
  const spin = new THREE.Group(); // turns the chosen city toward the viewer
  group.add(spin);

  const sphereMat = engravedMaterial(landMask());
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), sphereMat);
  sphere.renderOrder = 10;
  spin.add(sphere);

  // the trip: Berlin → … → current city travelled (orange), the rest ahead (cream dots)
  const stops = ROUTE;
  const cur = ACTIVE_DAY + 1; // ROUTE[0] is the Berlin departure, DAYS start in Lisbon
  const pastPts = arcPoints(stops.slice(0, cur + 1));
  const nextPts = arcPoints(stops.slice(cur));
  const flat = (pts) => pts.flatMap((v) => [v.x, v.y, v.z]);

  const pastGeo = new LineGeometry();
  pastGeo.setPositions(flat(pastPts));
  const pastSegs = pastPts.length - 1;
  const glowMat = new LineMaterial({
    color: ROUTE_ORANGE, linewidth: 3.6, transparent: true, opacity: 0.22, depthWrite: false,
  });
  const coreMat = new LineMaterial({ color: ROUTE_ORANGE, linewidth: 1.4, transparent: true, depthWrite: false });
  const pastGlow = new Line2(pastGeo, glowMat);
  const pastCore = new Line2(pastGeo, coreMat);
  pastGlow.renderOrder = pastCore.renderOrder = 11;
  spin.add(pastGlow, pastCore);

  const nextGeo = new LineGeometry();
  nextGeo.setPositions(flat(nextPts));
  const dashMat = new LineMaterial({
    color: INK, linewidth: 1.5, transparent: true, opacity: 0.9, depthWrite: false,
    dashed: true, dashSize: 0.04, gapSize: 0.028,
  });
  // engraver's knock-out: a navy casing under cream marks keeps them readable over the hatching
  const caseMat = new LineMaterial({ color: SEA, linewidth: 3.8, transparent: true, depthWrite: false });
  const nextCase = new Line2(nextGeo, caseMat);
  nextCase.renderOrder = 10.5;
  spin.add(nextCase);
  const next = new Line2(nextGeo, dashMat);
  next.computeLineDistances();
  next.renderOrder = 11;
  spin.add(next);
  const lineMats = [glowMat, coreMat, dashMat, caseMat];

  // cities: one small dot each, the same size; the current one in the route colour
  const dotGeo = new THREE.CircleGeometry(DOT_R, 20);
  const inkDot = new THREE.MeshBasicMaterial({ color: INK, transparent: true, toneMapped: false });
  const curDot = new THREE.MeshBasicMaterial({ color: ROUTE_ORANGE, transparent: true, toneMapped: false });
  const caseGeo = new THREE.CircleGeometry(DOT_R * 1.75, 20);
  const caseDot = new THREE.MeshBasicMaterial({ color: SEA, transparent: true, toneMapped: false, depthWrite: false });
  const seen = new Set();
  const z = new THREE.Vector3(0, 0, 1);
  stops.forEach((c, i) => {
    const key = c.join();
    if (seen.has(key)) return;
    seen.add(key);
    const v = toVec(c);
    const dot = new THREE.Mesh(dotGeo, i === cur ? curDot : inkDot);
    dot.position.copy(v).multiplyScalar(1.004);
    dot.quaternion.setFromUnitVectors(z, v);
    dot.renderOrder = 11.5;
    const ring = new THREE.Mesh(caseGeo, caseDot);
    ring.position.copy(v).multiplyScalar(1.003);
    ring.quaternion.copy(dot.quaternion);
    ring.renderOrder = 11.2;
    spin.add(ring, dot);
  });

  // the plane flies the travelled legs, Berlin → current city, then fades and starts over
  const planeMat = new THREE.MeshBasicMaterial({ color: INK, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
  const plane = new THREE.Mesh(planeShape(), planeMat);
  plane.scale.setScalar(PLANE_LEN);
  plane.renderOrder = 13;
  const planeCase = new THREE.Mesh(plane.geometry, new THREE.MeshBasicMaterial({ color: SEA, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
  planeCase.scale.setScalar(1.55);
  planeCase.position.z = -0.002;
  planeCase.renderOrder = 12.9; // just before the plane
  plane.add(planeCase);
  spin.add(plane);
  const cum = [0];
  for (let i = 1; i < pastPts.length; i++) cum.push(cum[i - 1] + pastPts[i].distanceTo(pastPts[i - 1]));
  const pathLen = cum[cum.length - 1];
  const at = (d) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return { i, p: new THREE.Vector3().lerpVectors(pastPts[i - 1], pastPts[i], THREE.MathUtils.clamp(t, 0, 1)) };
  };
  const basis = new THREE.Matrix4(), fx = new THREE.Vector3(), fy = new THREE.Vector3(), fz = new THREE.Vector3();

  // label of the current city only
  const day = DAYS[ACTIVE_DAY];
  const { sp: label, aspect: labelAspect } = labelSprite(day.city, day.date);
  const LABEL_H = 0.15; // globe radii
  label.scale.set(LABEL_H * labelAspect, LABEL_H, 1);
  const curVec = toVec(stops[cur]);
  label.position.copy(curVec).multiplyScalar(1.03);
  spin.add(label);

  // soft orange light pooling under the globe
  const glow = glowSprite();
  glow.position.set(0, -1.18, 0);
  glow.scale.set(2.9, 1.0, 1);
  glow.renderOrder = 9;
  group.add(glow);

  // facing: rotate a city to +z with north up, then aim +z at the viewer
  const cityQ = (c) => new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(c[1]), -THREE.MathUtils.degToRad(c[0]), 0, "XYZ"));
  const curQ = cityQ(stops[cur]);
  const qWorld = new THREE.Quaternion(), qTarget = new THREE.Quaternion(), qAim = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion(), qParent = new THREE.Quaternion();
  const gPos = new THREE.Vector3(), dir = new THREE.Vector3(), cityW = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  let first = true;

  function update({ g, dayMix, time, dt, camera }) {
    const fade = Math.min(1, g * 1.6);
    sphereMat.uniforms.uOpacity.value = fade;
    // the travelled arc draws itself in as the globe rises, ending on the current city
    const reveal = THREE.MathUtils.smoothstep(g, 0.25, 1);
    pastGeo.instanceCount = Math.max(1, Math.round(pastSegs * reveal));
    glowMat.opacity = 0.22 * fade;
    coreMat.opacity = fade;
    dashMat.opacity = 0.9 * fade;
    caseMat.opacity = caseDot.opacity = fade;
    inkDot.opacity = curDot.opacity = fade;
    glow.material.opacity = 0.55 * fade;

    // plane
    const d = reducedMotion ? pathLen * 0.6 : (time * PLANE_SPEED) % pathLen;
    const { i, p } = at(d);
    fy.subVectors(pastPts[i], pastPts[i - 1]).normalize();
    fz.copy(p).normalize();
    fx.crossVectors(fy, fz).normalize();
    fy.crossVectors(fz, fx);
    basis.makeBasis(fx, fy, fz);
    plane.quaternion.setFromRotationMatrix(basis);
    plane.position.copy(p).multiplyScalar(1.006);
    const u = d / pathLen;
    planeMat.opacity = fade * THREE.MathUtils.smoothstep(reveal, 0.9, 1) *
      THREE.MathUtils.smoothstep(u, 0, 0.06) * (1 - THREE.MathUtils.smoothstep(u, 0.9, 0.995));
    planeCase.material.opacity = planeMat.opacity;

    // turn: drifts slowly while the list is browsed, settles on the chosen day's city
    group.getWorldPosition(gPos);
    dir.subVectors(camera.position, gPos).normalize();
    qAim.setFromEuler(new THREE.Euler(-Math.asin(dir.y), Math.atan2(dir.x, dir.z), 0, "YXZ"));
    const drift = reducedMotion ? -0.4 : -0.45 + 0.3 * Math.sin(time * 0.15);
    const yaw = (1 - dayMix) * (drift - 0.9 * (1 - g));
    qYaw.setFromAxisAngle(yAxis, yaw);
    qTarget.copy(qAim).multiply(qYaw).multiply(curQ);
    if (first || reducedMotion) qWorld.copy(qTarget);
    else qWorld.slerp(qTarget, 1 - Math.exp(-dt * TURN_EASE));
    first = false;
    group.getWorldQuaternion(qParent).invert();
    spin.quaternion.copy(qParent).multiply(qWorld);

    // label: only once the day is picked and while Madrid faces us
    cityW.copy(curVec).applyQuaternion(qWorld);
    label.material.opacity = fade * dayMix * THREE.MathUtils.smoothstep(cityW.dot(dir), 0.45, 0.75);
  }

  function resize(w, h, pixelRatio) {
    lineMats.forEach((m) => m.resolution.set(w, h));
    sphereMat.uniforms.uPx.value = pixelRatio;
  }

  return { group, update, resize };
}
