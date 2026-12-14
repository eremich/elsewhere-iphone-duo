import * as THREE from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { HorizontalBlurShader } from "three/addons/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/addons/shaders/VerticalBlurShader.js";

// The hotel desk the phone is put down on. It exists only in the story's middle: it fades up out of
// the dark with the lamp as the phone opens, and sinks back into it at the end.
// Textures (CC0): ambientCG Travertine004, Poly Haven smoked_walnut_veneer → KTX2 (scripts/build-textures.mjs).
// Light: Poly Haven "hotel_room" HDRI (CC0), dimmed, plus one warm desk lamp.

export const TABLE_SURFACE = "travertine"; // "travertine" | "walnut"
// "studio": no desk, a soft coloured light behind the phone (default) | "desk": the textured table
export const BACKDROP = "studio";
// light spot behind the phone, colours in sRGB: navy (boarding, morning) → amber (Madrid, arrival) → neutral (home)
const AURA = { navy: [0.16, 0.25, 0.52], amber: [0.62, 0.40, 0.17], neutral: [0.42, 0.41, 0.39], strength: 0.10, radius: 0.42 }; // radius in screen heights
const GUILLOCHE = 0.035; // opacity of the guilloche lines
const GLASS_R = [0.2, 0.85]; // studio: the reflection under the phone fades out between these (world units)
export const LIGHT_BY_DAY = true; // lamp colour follows the chosen day: cool morning → warm Madrid evening
const TILE = 1.05; // world units per texture tile (≈ a 40 cm stone slab under a ~15 cm phone half)
const FADE_R = [0.95, 2.1]; // world units from the phone: the desk dissolves into black between these
const REFLECT = 0.06; // mix of the mirror image: a hint of polish on honed stone / oiled wood
const LAMP_COLOR = { neutral: new THREE.Color("#ffc58a"), morning: new THREE.Color("#cfdcff"), evening: new THREE.Color("#ff9a4d") };
const SURFACES = {
  travertine: { tint: "#b9aa96", rough: 1, normal: 0.6 }, // honed, not polished: no hot spot
  walnut: { tint: "#d8c8b8", rough: 1, normal: 0.8 },
};

export async function createTable({ renderer, scene, small }) {
  const group = new THREE.Group();
  scene.add(group);
  const surf = SURFACES[TABLE_SURFACE];

  // ---------- textures ----------
  const ktx2 = new KTX2Loader().setTranscoderPath("/basis/").detectSupport(renderer);
  const base = `/textures/${TABLE_SURFACE}/`;
  const [map, normalMap, roughnessMap, hdr] = await Promise.all([
    ktx2.loadAsync(base + "color.ktx2"), ktx2.loadAsync(base + "normal.ktx2"), ktx2.loadAsync(base + "rough.ktx2"),
    new HDRLoader().loadAsync("/env/hotel_room_1k.hdr"),
  ]);
  map.colorSpace = THREE.SRGBColorSpace;
  const SIZE = 8;
  for (const t of [map, normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(SIZE / TILE, SIZE / TILE);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }
  // interior light for reflections in the metal band and on the desk, kept low: the lamp leads
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(hdr).texture;
  hdr.dispose();
  pmrem.dispose();

  // ---------- desk surface ----------
  const u = {
    uFade: { value: 0 }, uCenter: { value: new THREE.Vector2() }, uFadeR: { value: new THREE.Vector2(...FADE_R) },
    uBg: { value: new THREE.Color("#0b0a09") },
    tReflect: { value: null }, uReflectM: { value: new THREE.Matrix4() }, uReflect: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap, color: surf.tint, roughness: surf.rough, metalness: 0,
    normalScale: new THREE.Vector2(surf.normal, surf.normal), envMapIntensity: 0.3,
  });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vWorld; uniform float uFade, uReflect; uniform vec2 uCenter, uFadeR; uniform vec3 uBg;
        uniform sampler2D tReflect; uniform mat4 uReflectM;`)
      // honed surface: the map only varies the roughness between 0.78 and 1, never a glossy hot spot
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= mix(0.78, 1.0, texture2D(roughnessMap, vRoughnessMapUv).g);
        #endif`)
      .replace("#include <dithering_fragment>", `
        // a faint mirror image, only where the surface is smooth enough to hold one
        if (uReflect > 0.0) {
          vec4 rc = uReflectM * vec4(vWorld, 1.0);
          vec3 refl = texture2DProj(tReflect, rc).rgb;
          gl_FragColor.rgb += refl * uReflect * (1.0 - roughnessFactor * 0.6);
        }
        // edges never show: the desk sinks into the black around the lamp's pool
        float k = 1.0 - smoothstep(uFadeR.x, uFadeR.y, distance(vWorld.xz, uCenter));
        gl_FragColor.rgb = mix(uBg, gl_FragColor.rgb, k * uFade);
        #include <dithering_fragment>`);
  };
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), mat);
  desk.rotation.x = -Math.PI / 2;
  desk.receiveShadow = true;
  group.add(desk);

  // mirror camera for the polish: desktop only, half resolution
  let reflector = null;
  if (!small && BACKDROP === "desk") { // studio: no mirror image under the phone, only its shadow
    reflector = new Reflector(new THREE.PlaneGeometry(SIZE, SIZE), {
      textureWidth: 512, textureHeight: 512, clipBias: 0.003, color: 0x7f7f7f,
    });
    reflector.rotation.x = -Math.PI / 2;
    u.tReflect.value = reflector.getRenderTarget().texture;
    u.uReflectM.value = reflector.material.uniforms.textureMatrix.value;
  }

  // ---------- contact shadow (desktop): depth from below, blurred, laid on the desk ----------
  // as in three's webgl_shadow_contact example; mobile gets a baked soft blob instead
  const SH_W = 3.2, SH_H = 3.2, SH_DEPTH = 0.45, SH_RES = 512;
  const shadow = new THREE.Group();
  group.add(shadow);
  let contact = null;
  const shadowMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, color: 0x000000 });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(SH_W, SH_H).rotateX(-Math.PI / 2), shadowMat);
  shadowPlane.position.y = 0.0015;
  shadowPlane.renderOrder = 1;
  shadow.add(shadowPlane);
  if (!small) {
    const rt = new THREE.WebGLRenderTarget(SH_RES, SH_RES);
    const rtBlur = new THREE.WebGLRenderTarget(SH_RES, SH_RES);
    rt.texture.generateMipmaps = rtBlur.texture.generateMipmaps = false;
    shadowMat.map = rt.texture;
    shadowMat.color.set(0xffffff);
    shadowMat.onBeforeCompile = (sh) => {
      // the depth pass writes darkness into alpha; keep the shadow black
      sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>",
        "vec4 sc = texture2D(map, vMapUv); diffuseColor = vec4(0.0, 0.0, 0.0, sc.a * opacity);");
    };
    const cam = new THREE.OrthographicCamera(-SH_W / 2, SH_W / 2, SH_H / 2, -SH_H / 2, 0, SH_DEPTH);
    cam.rotation.x = Math.PI / 2; // look up from under the desk
    shadow.add(cam);
    const depthMat = new THREE.MeshDepthMaterial();
    depthMat.userData.darkness = { value: 1.4 };
    depthMat.onBeforeCompile = (sh) => {
      sh.uniforms.darkness = depthMat.userData.darkness;
      sh.fragmentShader = `uniform float darkness;\n${sh.fragmentShader.replace(
        "gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );",
        "gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );",
      )}`;
    };
    depthMat.depthTest = depthMat.depthWrite = false;
    const blurPlane = new THREE.Mesh(new THREE.PlaneGeometry(SH_W, SH_H));
    blurPlane.visible = false;
    const hBlur = new THREE.ShaderMaterial(HorizontalBlurShader);
    const vBlur = new THREE.ShaderMaterial(VerticalBlurShader);
    hBlur.depthTest = vBlur.depthTest = false;
    shadow.add(blurPlane);
    const blur = (amount) => {
      blurPlane.visible = true;
      blurPlane.material = hBlur;
      hBlur.uniforms.tDiffuse.value = rt.texture;
      hBlur.uniforms.h.value = amount / 256;
      renderer.setRenderTarget(rtBlur);
      renderer.render(blurPlane, cam);
      blurPlane.material = vBlur;
      vBlur.uniforms.tDiffuse.value = rtBlur.texture;
      vBlur.uniforms.v.value = amount / 256;
      renderer.setRenderTarget(rt);
      renderer.render(blurPlane, cam);
      blurPlane.visible = false;
    };
    contact = () => {
      const bg = scene.background, ov = scene.overrideMaterial, vis = group.visible;
      scene.background = null;
      scene.overrideMaterial = depthMat;
      group.visible = false;
      const clear = renderer.getClearAlpha();
      renderer.setClearAlpha(0);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, cam);
      blur(1.2);
      blur(0.5); // second, softer pass removes the blocky look
      renderer.setRenderTarget(null);
      renderer.setClearAlpha(clear);
      scene.overrideMaterial = ov;
      scene.background = bg;
      group.visible = vis;
    };
  } else {
    // baked: a soft dark ellipse, enough to sit the phone on the desk
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, "rgba(0,0,0,0.75)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    shadowMat.map = new THREE.CanvasTexture(c);
    shadowMat.color.set(0xffffff);
    shadowPlane.scale.set(0.75, 1, 0.55);
  }

  // ---------- the desk lamp: one warm key, soft shadow from the body ----------
  const lamp = new THREE.SpotLight(LAMP_COLOR.neutral, 0, 9, 0.75, 1, 1.6);
  lamp.position.set(-1.6, 2.6, -1.2);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024);
  lamp.shadow.radius = 8;
  lamp.shadow.bias = -0.0004;
  lamp.shadow.camera.near = 0.5;
  lamp.shadow.camera.far = 6;
  scene.add(lamp, lamp.target);

  // ---------- studio backdrop: a soft glow behind the phone in the colour of the chosen day ----------
  // drawn at the far plane, so it sits behind everything and costs one full-screen fill
  const auraU = {
    uCenter: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uTime: { value: 0 },
    uColor: { value: new THREE.Vector3(...AURA.navy) }, uRes: { value: new THREE.Vector2(1, 1) },
  };
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: auraU, depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: `varying vec2 vNdc; void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
    // composed in sRGB, so the opacities read as designed, then handed to three as linear
    fragmentShader: `varying vec2 vNdc; uniform float uAspect, uTime; uniform vec2 uCenter, uRes; uniform vec3 uColor;
      float lines(float f) { float d = abs(fract(f + 0.5) - 0.5); return 1.0 - smoothstep(0.0, fwidth(f), d); } // ~1 px
      void main(){
        vec3 col = vec3(0.0431, 0.0392, 0.0353);                  // #0b0a09
        vec2 p = (vNdc - uCenter) * vec2(uAspect, 1.0) * 0.5;     // screen heights from the phone
        col += uColor * ${AURA.strength.toFixed(3)} * exp(-dot(p, p) / ${(2 * AURA.radius * AURA.radius * 0.5).toFixed(4)});
        // guilloche: two families of fine waves crossing, drifting very slowly
        vec2 q = gl_FragCoord.xy / uRes.y;
        float t = uTime * 0.015;
        float f1 = q.y * 20.0 + 0.9 * sin(q.x * 5.0 + t) + 0.35 * sin(q.x * 11.0 - q.y * 3.0 - t * 1.3);
        float f2 = q.y * 20.0 - 0.9 * sin(q.x * 5.0 + 1.7 - t) + 0.35 * sin(q.x * 9.0 + q.y * 2.0 + t);
        float g = max(lines(f1), lines(f2));
        col = mix(col, vec3(0.94, 0.90, 0.82), ${GUILLOCHE.toFixed(3)} * g);
        // dither (interleaved gradient noise: stable, no pattern) so the dark gradient doesn't band
        col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        gl_FragColor = vec4(sRGBTransferEOTF(vec4(col, 1.0)).rgb, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  aura.frustumCulled = false;
  aura.renderOrder = -1000;
  aura.visible = BACKDROP === "studio";
  if (BACKDROP === "studio") scene.add(aura);
  const auraTmp = new THREE.Vector3();

  // studio: the surface itself is never seen, only a faint mirror image right under the phone
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vWorld; uniform float uFade, uReflect; uniform vec2 uCenter;
      uniform sampler2D tReflect; uniform mat4 uReflectM;
      void main(){
        float k = 1.0 - smoothstep(${GLASS_R[0].toFixed(2)}, ${GLASS_R[1].toFixed(2)}, distance(vWorld.xz, uCenter));
        vec3 refl = uReflect > 0.0 ? texture2DProj(tReflect, uReflectM * vec4(vWorld, 1.0)).rgb : vec3(0.0);
        gl_FragColor = vec4(refl * uReflect * k * k, 1.0);
      }`,
  }));
  glass.rotation.x = -Math.PI / 2;
  if (BACKDROP === "studio") desk.visible = false; // glass kept for reference, not added: the reflection read as noise
  const auraNdc = new THREE.Vector3();

  // ---------- one object: a fictional paper passport (closed), next to the phone ----------
  const passport = makePassport(renderer);
  group.add(passport);

  const tmpColor = new THREE.Color();
  let phone = null, angleNow = 0, lastAngle = -1;
  const lastM = new Float32Array(16);
  const box = new THREE.Box3(), tmpV = new THREE.Vector3(), center = new THREE.Vector2(), tmpV2 = new THREE.Vector2();
  return {
    group, envMap, lamp,
    focus: new THREE.Vector3(), // the phone's centre, for depth of field
    /**
     * fade 0…1: desk + lamp out of the dark; lamp 0…1 its intensity; day 0 morning … 1 Madrid evening
     * phone: the object the desk sits under; the lamp pool and the fade centre on it
     */
    update({ fade, lampK, day, phone: p, angle, aura: aura_ = 0 }) {
      phone = p;
      angleNow = angle;
      group.visible = fade > 0.001;
      passport.visible = BACKDROP === "desk";
      // aura 0 navy → 1 amber → 2 neutral
      const a = THREE.MathUtils.clamp(aura_, 0, 2);
      if (a <= 1) auraU.uColor.value.fromArray(AURA.navy).lerp(auraTmp.fromArray(AURA.amber), a);
      else auraU.uColor.value.fromArray(AURA.amber).lerp(auraTmp.fromArray(AURA.neutral), a - 1);
      auraU.uTime.value = performance.now() / 1000;
      lamp.visible = lampK > 0.001;
      lamp.intensity = lampK * 7;
      if (LIGHT_BY_DAY) {
        tmpColor.copy(LAMP_COLOR.morning).lerp(LAMP_COLOR.evening, day);
        lamp.color.copy(LAMP_COLOR.neutral).lerp(tmpColor, 0.85);
      }
      if (!group.visible && !lamp.visible && !aura.visible) return;
      // keep the desk under the phone's lowest point: it fades in while the phone is still landing
      phone.updateWorldMatrix(true, true);
      box.setFromObject(phone);
      box.getCenter(tmpV);
      this.focus.copy(tmpV);
      center.set(tmpV.x, tmpV.z);
      lamp.target.position.set(center.x, 0, center.y);
      lamp.position.set(center.x - 1.6, 2.6, center.y - 1.2);
      group.position.y = Math.min(0, box.min.y) - 0.002;
      u.uFade.value = fade;
      u.uCenter.value.copy(center);
      shadow.position.set(center.x, 0, center.y);
      shadowMat.opacity = fade * 0.9;
      if (reflector) {
        reflector.position.set(0, group.position.y, 0);
        reflector.updateMatrixWorld();
        u.uReflect.value = (BACKDROP === "studio" ? 0.18 : REFLECT) * fade;
      }
    },
    /** offscreen passes before the main render */
    prerender(camera) {
      if (aura.visible) {
        // centre the glow a little above the phone, on screen
        auraNdc.copy(this.focus).project(camera);
        auraU.uCenter.value.set(auraNdc.x, auraNdc.y + 0.08);
        const sz = renderer.getSize(tmpV2);
        auraU.uAspect.value = sz.x / sz.y;
        auraU.uRes.value.set(sz.x, sz.y);
      }
      if (!group.visible) return;
      // the contact shadow only changes when the phone moves: skip the depth pass on still frames
      if (contact) {
        phone.updateWorldMatrix(true, false);
        const m = phone.matrixWorld.elements, opened = lastAngle;
        let moved = opened !== angleNow;
        for (let i = 0; i < 16 && !moved; i++) moved = Math.abs(m[i] - lastM[i]) > 1e-5;
        if (moved) { contact(); lastM.set(m); lastAngle = angleNow; }
      }
      if (reflector && u.uReflect.value > 0) {
        const av = aura.visible;
        group.visible = false; aura.visible = false;
        reflector.onBeforeRender(renderer, scene, camera);
        group.visible = true; aura.visible = av;
      }
    },
  };
}

// Closed booklet: navy cloth cover with a foil emblem of the made-up Federation of Elsewhere
// (the compass rose the app uses), cream page block. No real arms, no real wording.
function makePassport(renderer) {
  const PW = 0.62, PH = 0.88, PT = 0.032; // world units: a passport beside a phone half of 0.88
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: "#14234a", roughness: 0.82, metalness: 0 });
  const paper = new THREE.MeshStandardMaterial({ color: "#efe6d2", roughness: 0.95 });
  const block = new THREE.Mesh(new RoundedBoxGeometry(PW - 0.012, PT - 0.006, PH - 0.016, 2, 0.004), paper);
  block.position.set(0.004, PT / 2, 0);
  const coverB = new THREE.Mesh(new RoundedBoxGeometry(PW, 0.004, PH, 2, 0.0018), cloth);
  coverB.position.y = 0.002;
  const coverT = coverB.clone();
  coverT.position.y = PT - 0.002;
  // spine wrap on the left edge
  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.012, PT, PH, 2, 0.005), cloth);
  spine.position.set(-PW / 2 + 0.004, PT / 2, 0);
  for (const m of [block, coverB, coverT, spine]) { m.castShadow = true; m.receiveShadow = true; }
  g.add(block, coverB, coverT, spine);

  // foil emblem + lettering: colour, metalness and a bump from one canvas
  const S = 1024, c = document.createElement("canvas");
  c.width = Math.round(S * PW / PH); c.height = S;
  const ctx = c.getContext("2d"), w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.font = `600 ${h * 0.034}px "Familjen Grotesk", "Inter", sans-serif`;
  ctx.fillText("FEDERATION OF ELSEWHERE", w / 2, h * 0.16);
  // compass rose crest
  const cx = w / 2, cy = h * 0.44, R = w * 0.22;
  ctx.lineWidth = h * 0.006;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = h * 0.003;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.86, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, long = i % 2 === 0 ? R * 0.8 : R * 0.5, wd = R * 0.11;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * long, cy + Math.sin(a) * long);
    ctx.lineTo(cx + Math.cos(a + Math.PI / 2) * wd, cy + Math.sin(a + Math.PI / 2) * wd);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a - Math.PI / 2) * wd, cy + Math.sin(a - Math.PI / 2) * wd);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = `600 ${h * 0.05}px "Familjen Grotesk", "Inter", sans-serif`;
  ctx.fillText("PASSPORT", w / 2, h * 0.74);
  ctx.font = `500 ${h * 0.022}px "JetBrains Mono", monospace`;
  ctx.fillText("TRAVEL DOCUMENT · NO. 07", w / 2, h * 0.79);
  // the chip mark at the bottom, as on biometric passports
  ctx.lineWidth = h * 0.004;
  ctx.strokeRect(w / 2 - h * 0.03, h * 0.86, h * 0.06, h * 0.035);

  const mask = new THREE.CanvasTexture(c);
  mask.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const foil = new THREE.MeshStandardMaterial({
    color: "#d8b46a", metalness: 0.9, roughness: 0.35, alphaMap: mask, transparent: true,
    bumpMap: mask, bumpScale: -1.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(PW * 0.98, PH * 0.98).rotateX(-Math.PI / 2), foil);
  face.position.y = PT + 0.0002;
  g.add(face);

  // above the open phone, turned sideways and running off the top of the 180° shot: inside the lamp's
  // pool, clear of the copy column; behind the standing book (out of shot) at 90°
  g.position.set(-0.32, 0, -1.02);
  g.rotation.y = Math.PI / 2 + 0.1;
  return g;
}
