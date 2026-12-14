import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { createScene, W, H, T } from "./scene.js";
import { ui, actions, view, modeFor, sameView } from "./store.js";
import { innerHit } from "./screens.js";
import { ACTIVE_DAY } from "./data.js";

gsap.registerPlugin(ScrollTrigger);

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const smallQuery = matchMedia("(max-width: 768px), (pointer: coarse)");
const small = smallQuery.matches;
const SCRUB = 0.7; // s of lag between scroll and scene; Lenis already smooths the wheel
const LENIS_LERP = 0.075; // wheel smoothing: lower = glidier
const FADE = 2.2; // % of the page a copy layer takes to cross-fade
const POINTER_EASE = 4;

// One state object, one timeline. Units of the timeline are % of the page, matching the brief.
// hingeAngle (state.angle) is the variable everything else hangs off.
const state = {
  p: 0,
  angle: 0, // hingeAngle, degrees
  pose: 0, // 0 upright hero → 1 standing open book → 2 lying flat (see scene.js POSE)
  ox: -W / 2, oy: 0, // shift so the closed phone, the book's spine or the flat spread sits centred
  lift: 0, // the standing book rests on its bottom edge, H / 2 below its centre
  hero: 1, // idle float/spin weight
  table: 0,
  lamp: 0, // the desk lamp (and the interior light with it)
  dof: 0, // depth of field, desktop only
  aura: 0, // backdrop light: 0 navy (boarding, morning) → 1 amber (Madrid, arrival) → 2 neutral (home)
  globe: 0,
  globeSpin: 0,
  wire: 0,
  home: 0, // finale: the arrival pass rises in on the outer screen (after the Live Activity)
  fin: 0, // finale mode: inner screen sleeps under 20°, outer screen wakes once closed
  outer: 1, // the outer screen may wake (off for the last close)
  hTap: 0, hPress: 0, hRipple: 0, // "Close the trip": touch, BER entry stamp, haptic ring
  end: 0, // the scene goes to black at the very end
  reopen: 0, // the archive opening: same blur-open as the first unfold (outer screen stays on and softens)
  aod: 0, // after the last close: the outer screen rests in Always-On Display
  cx: 0, cy: 0.05, cz: 3.6,
  tx: 0, ty: 0, tz: 0,
  upY: 1, upZ: 0,
};

const LINKEDIN_URL = ""; // TODO: your LinkedIn profile URL (the button is hidden while this is empty)
let lenisRef = null;
const OUTRO_AT = 123; // the outro appears here: ~0.5 screen of dark scroll after the scene has gone black
const TRY_CY = 2.95; // camera height over the flat spread in "Try it" (3.7 elsewhere): closer = bigger targets
const END = 123.7; // timeline length in % of the original page; the finale runs past 100 (spacer grows with it)
function buildTimeline() {
  const tl = gsap.timeline({ defaults: { ease: "power2.inOut" } });
  const at = (from, to, vars, ease) => tl.to(state, { ...vars, duration: to - from, ...(ease && { ease }) }, from);

  at(0, END, { p: END / 100 }, "none"); // pct = p · 100 = timeline position

  // 1 · hero (0–6): closed phone floats; a slow push-in
  at(0, 6, { cz: 3.3 }, "none");
  // 2 · on the way (6–15): fly up to the outer screen
  at(6, 15, { cx: 0.38, cy: 0.08, cz: 2.25, tx: 0.08, ty: 0 });
  at(4.5, 12, { hero: 0 }, "power1.inOut");
  // 3 · unfold (15–26): opens to 90° and stands on the table like an open book, spine vertical
  at(15, 26, { angle: 90, pose: 1, ox: 0, oy: -T, lift: H / 2, cx: 0.1, cy: 0.5, cz: 3.45, tx: 0.16, ty: 0.62, tz: 0.15 }, "sine.inOut"); // camera down to desk level
  at(16.5, 26, { table: 1, lamp: 1 });
  at(22, 28, { dof: 1 }); // camera at desk level: shallow focus on the open book
  at(38, 42, { dof: 0 });
  // 4 · book (26–40): globe rises out of the spine, the list picks Madrid, camera circles
  at(26, 31.6, { globe: 1 }, "power3.out");
  at(28, 40, { globeSpin: 1 }, "none");
  // pulled back and up so the globe hovering over the phone stays in frame
  at(26, 33, { cx: 0.95, cy: 0.62, cz: 3.8, tx: 0.12, ty: 0.92 });
  at(33, 40, { cx: -0.85, cy: 0.66, cz: 3.85 });
  // 5 · spread (40–47): lies down flat, the same Trip + Madrid just opens wider
  at(40, 42, { globe: 0 }, "power2.in");
  at(40, 47, { angle: 180, pose: 2, ox: 0, oy: 0, lift: 0, cx: 0, cy: 3.7, cz: 0.02, tx: 0, ty: 0, tz: 0, upY: 0.001, upZ: -1 }, "sine.inOut");
  // 6–11 · the app story at 180° (47–75) and free play (75–83) are UI state, see SCENARIO
  // 11 · try it (75–83): the camera comes closer so the screen is big enough to tap
  at(74.5, 76.5, { cy: TRY_CY, tx: 0.15 }, "power2.inOut"); // tx: keep the bigger spread clear of the right edge
  // 12 · finale (83–116), the mirror of the start: began with the boarding pass, ends with the arrival pass
  at(26.8, 32, { aura: 1 }); // Madrid evening
  at(83, 89, { aura: 2 }); // home: neutral light
  tl.set(state, { fin: 1 }, 83);
  at(83, 90.5, { angle: 0, ox: -W / 2, cy: 2.5, tx: 0 }, "sine.inOut"); // Madrid stays bright until 20°, then sleeps
  at(83, 89, { lamp: 0, table: 0 }, "power2.in");
  // closed: the outer screen wakes with "Landed in Berlin · Belt 4", then the arrival pass rises in
  at(91.8, 93.6, { home: 1 }, "power2.out");
  at(94, 98, { hTap: 1 }, "none"); // touch on "Close the trip", pressed at 97 (t = 0.75)
  at(97, 98.6, { hPress: 1 }, "none"); // BER · ENTRY pressed onto the screen
  at(97.2, 100, { hRipple: 1 }, "none");
  tl.set(state, { reopen: 1 }, 101);
  tl.set(state, { outer: 0, reopen: 0 }, 107); // flat again: from here on the outer screen stays dark
  // opens once more: the trip archived on page 12 (route + all seven stamps)
  at(101, 107, { angle: 180, ox: 0, cy: 3.7 }, "sine.inOut");
  // and closes for good; the scene goes to black
  at(110.5, 114.5, { angle: 0, ox: -W / 2, cy: 2.5 }, "sine.inOut");
  tl.set(state, { aod: 1 }, 110.5); // once closed: Always-On Display, ~0.5 screen of scroll
  at(118, 120.2, { end: 1 }, "power1.in");
  return tl;
}

// ---------- the app story, as UI state per % of scroll ----------
// The pose never changes the section: every change below is a tap (shown by the touch indicator).
const SC = {
  tapDay: [26.8, 28.6], // touch indicator over Madrid in the list, tap at the end; the detail swaps in real time
  tapStamps: [47, 50], // touch indicator over Stamps, tap at the end
  turn: [50, 57], // the page turns, ~1 screen of scroll
  banner: [57, 58.6], press: [59.4, 60.8], ripple: [59.6, 62.4], bannerOut: [62.6, 63.6],
  tapStamp: [64, 65.6], card: [65.6, 67.6],
  cardOut: [70, 71.2], tapTrip: [70.6, 72.3], back: [72.3, 75],
  free: [75.5, 83], // after the story: taps drive the UI in real time
  archive: 91, // while closed, the inner screen switches to the archive spread (unseen, it is asleep)
};
const V0 = view("trip", -1, false), V1 = view("trip", ACTIVE_DAY, false);
const VAR = view("archive", -1, true);
const VS = view("stamps", ACTIVE_DAY, false), VSA = view("stamps", ACTIVE_DAY, true), VTA = view("trip", ACTIVE_DAY, true);
const ss = (x, [a, b]) => THREE.MathUtils.smoothstep(x, a, b);
const lin = (x, [a, b]) => THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);

function scenario(pct, world) {
  const o = { touch: null, banner: 0, press: 0, ripple: 0, card: 0, openedStamp: null, mode: "fade", transitionProgress: 0 };
  const pair = (from, to, p, mode = modeFor(from, to)) => Object.assign(o, { from, to, transitionProgress: p, mode });
  // touch indicator: appears at the start of the range, presses at its end (t = 0.75), lets go after
  const tap = ([a, b], what, v) => {
    const t = (0.75 * (pct - a)) / (b - a);
    if (t > 0 && t < 1) { const sp = world.spot(v, what); o.touch = { u: sp.u, v: sp.v, t }; }
  };
  if (pct < SC.tapDay[1]) pair(V0, V0, 0);
  else if (pct < SC.turn[0]) pair(V1, V1, 0);
  else if (pct < SC.turn[1]) pair(V1, VS, ss(pct, SC.turn), "page");
  else if (pct < SC.tapTrip[1]) {
    const press = lin(pct, SC.press);
    pair(press >= 1 ? VSA : VS, press >= 1 ? VSA : VS, 0);
    o.banner = lin(pct, SC.banner) * (1 - lin(pct, SC.bannerOut));
    o.press = press;
    o.ripple = lin(pct, SC.ripple);
    o.arrivedCity = press >= 1 ? "Marseille" : null;
    o.card = ss(pct, SC.card) * (1 - ss(pct, SC.cardOut));
    if (o.card > 0) o.openedStamp = world.arrival;
  } else if (pct < SC.back[1]) pair(VSA, VTA, ss(pct, SC.back), "page");
  else if (pct < SC.archive) pair(VTA, VTA, 0);
  else pair(VAR, VAR, 0);
  tap(SC.tapDay, { day: ACTIVE_DAY }, V0);
  tap(SC.tapStamps, { tab: "stamps" }, V1);
  tap(SC.tapStamp, { stamp: world.arrival }, VSA);
  tap(SC.tapTrip, { tab: "trip" }, VSA);
  const shown = o.transitionProgress >= 1 ? o.to : o.from;
  return { ...o, activeTab: (o.transitionProgress > 0 ? o.to : shown).tab, selectedDay: o.to.day, arrivedCity: o.arrivedCity ?? (o.to.arrived ? "Marseille" : null) };
}

function setupCopy() {
  const layers = [...document.querySelectorAll(".chapter")].map((el) => ({
    el, from: +el.dataset.from, to: +el.dataset.to, lis: [...el.querySelectorAll(".callouts li")],
  }));
  const angleEl = document.querySelector("[data-angle]");
  const fillEl = document.querySelector("[data-fill]");
  let lastAngle = -1;

  return () => {
    const pct = state.p * 100;
    for (const L of layers) {
      const inA = L.from === 0 ? 1 : THREE.MathUtils.clamp((pct - L.from) / FADE, 0, 1);
      const outA = L.to > END ? 1 : THREE.MathUtils.clamp((L.to - pct) / FADE, 0, 1);
      const o = Math.min(inA, outA);
      L.el.style.opacity = o.toFixed(3);
      L.el.style.visibility = o > 0.001 ? "visible" : "hidden";
      L.el.style.translate = reducedMotion ? "" : `0 ${((1 - inA) * 16 - (1 - outA) * 16).toFixed(1)}px`;
      // callouts slide in from the side, one after another
      L.lis.forEach((li, i) => {
        const k = THREE.MathUtils.clamp((pct - L.from - 1.2 - i * 1.4) / 2.2, 0, 1);
        li.style.setProperty("--k", (1 - k).toFixed(3));
        li.style.opacity = k.toFixed(3);
      });
    }
    const a = Math.round(state.angle);
    if (a !== lastAngle) {
      angleEl.textContent = `${String(a).padStart(3, "0")}°`;
      fillEl.style.width = `${(a / 180) * 100}%`;
      lastAngle = a;
    }
  };
}

// a reload always starts the story from the top: the browser must not restore the old scroll position
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
scrollTo(0, 0);
addEventListener("beforeunload", () => scrollTo(0, 0));

async function start() {
  const canvas = document.querySelector(".scene");
  let world;
  try {
    world = await createScene(canvas, { reducedMotion, small });
    if (import.meta.env.DEV) window.__world = world; // dev only: lets checks grab a full-res frame
  } catch (err) {
    console.warn("WebGL unavailable", err);
    document.documentElement.classList.add("no-webgl");
    return;
  }

  // smooth wheel/trackpad scrolling: mouse wheels jump in steps, which made the scrubbed scene stutter
  if (!reducedMotion) {
    const lenis = new Lenis({ lerp: LENIS_LERP, wheelMultiplier: 0.9, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    lenisRef = lenis;
    if (import.meta.env.DEV) window.__lenis = lenis;
  }

  const tl = buildTimeline();
  tl.pause();
  ScrollTrigger.create({
    trigger: ".spacer",
    start: "top top",
    end: "bottom bottom",
    scrub: reducedMotion ? true : SCRUB,
    animation: tl,
  });

  // haptic tick when a stamp lands (only where the browser supports it)
  world.onStamp = () => {
    if (!reducedMotion && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(12);
  };

  const updateCopy = setupCopy();
  const pointer = { x: 0, y: 0 }, pointerTarget = { x: 0, y: 0 };
  if (!small && !reducedMotion) {
    addEventListener("pointermove", (e) => {
      pointerTarget.x = (e.clientX / innerWidth) * 2 - 1;
      pointerTarget.y = -((e.clientY / innerHeight) * 2 - 1);
    });
  }

  let aspect = 1;
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    aspect = w / h;
    world.resize(w, h, !smallQuery.matches); // copy column on the left whenever the desktop layout is on
  };
  addEventListener("resize", resize);
  resize();

  // ---------- free mode: after the story, the screen is a real app ----------
  let exitFade = null; // leaving free play: fade from what the visitor left on screen to the story's view
  const ndc = (e) => ({ x: (e.clientX / innerWidth) * 2 - 1, y: -((e.clientY / innerHeight) * 2 - 1) });
  const interactive = (e) => ui.getState().free && !e.target.closest?.("a, button");
  addEventListener("pointermove", (e) => {
    if (!interactive(e)) { world.setCursor(false); canvas.style.cursor = ""; document.body.classList.remove("on-screen"); return; }
    const hit = world.pick(ndc(e).x, ndc(e).y);
    world.setCursor(!!hit && e.pointerType === "mouse", hit?.u, hit?.v);
    document.body.classList.toggle("on-screen", !!hit); // the cursor becomes the touch circle
  });
  addEventListener("click", (e) => {
    if (!interactive(e)) return;
    const hit = world.pick(ndc(e).x, ndc(e).y);
    if (!hit) return;
    actions.touch(hit.u, hit.v);
    const s = ui.getState();
    const z = innerHit(world.innerDims, s.to, world.split, hit.u, hit.v);
    if (s.card > 0.5 && z?.type !== "tab") return actions.closeCard();
    if (!z) return;
    if (z.type === "tab") actions.tapTab(z.name);
    else if (z.type === "day") actions.tapDay(z.index);
    else if (z.type === "back") actions.back();
    else if (z.type === "stamp") actions.tapStamp(z.index);
  });

  let liveFade = null, lastTo = null;
  function driveUI(dt) {
    const pct = state.p * 100;
    const s = ui.getState();
    const inFree = pct >= SC.free[0] && pct < SC.free[1];
    if (inFree && !s.free) {
      ui.setState(scenario(pct, world));
      actions.enterFree();
    } else if (!inFree && s.free) {
      exitFade = { from: s.to, card: s.card, opened: s.openedStamp, t: 0 };
      actions.leaveFree();
      world.setCursor(false);
      document.body.classList.remove("on-screen");
    }
    if (ui.getState().free) return actions.tick(dt);
    const sc = scenario(pct, world);
    if (exitFade) {
      exitFade.t = Math.min(1, exitFade.t + dt * 2);
      const k = 1 - Math.pow(1 - exitFade.t, 3);
      if (!sameView(exitFade.from, sc.to) && sc.transitionProgress === 0) {
        Object.assign(sc, { from: exitFade.from, transitionProgress: k, mode: modeFor(exitFade.from, sc.to) });
      }
      if (exitFade.card > 0 && sc.card === 0) Object.assign(sc, { card: exitFade.card * (1 - k), openedStamp: exitFade.opened });
      if (exitFade.t >= 1) exitFade = null;
    }
    // a tap in the story is answered like in the app: the view swaps in real time (250 ms), whatever
    // the scroll speed, instead of a double exposure stretched over the scroll
    if (!exitFade && lastTo && sc.transitionProgress === 0 && !sameView(lastTo, sc.to) && modeFor(lastTo, sc.to) === "fade") {
      liveFade = { from: lastTo, t: 0 };
    }
    if (liveFade) {
      if (sameView(liveFade.from, sc.to) || sc.transitionProgress > 0) liveFade = null;
      else {
        liveFade.t = Math.min(1, liveFade.t + dt / 0.42); // iOS-like content scroll, ease-out
        Object.assign(sc, { from: liveFade.from, transitionProgress: 1 - Math.pow(1 - liveFade.t, 3), mode: "fade" });
        if (liveFade.t >= 1) liveFade = null;
      }
    }
    lastTo = sc.to;
    ui.setState(sc);
  }

  const endEl = document.querySelector(".end-fade");
  let outroOn = false;
  const li = document.querySelector("[data-linkedin]");
  if (LINKEDIN_URL) li.href = LINKEDIN_URL; else li.hidden = true;
  // replay: black curtain, jump to the top unseen (the scrubbed timeline rewinds behind it), then the intro again
  document.querySelector("[data-replay]").addEventListener("click", () => {
    const root = document.documentElement;
    root.classList.add("replaying");
    setTimeout(() => {
      root.classList.remove("is-in");
      if (lenisRef) lenisRef.scrollTo(0, { immediate: true }); else scrollTo(0, 0);
      setTimeout(() => { root.classList.remove("replaying"); root.classList.add("is-in"); }, (SCRUB + 0.6) * 1000);
    }, 480);
  });
  const timer = new THREE.Timer();
  // intro: reveal the page once the first frame with the phone is on screen (two frames later, so
  // the GPU upload of textures is done and the fade itself does not stutter)
  let introFrames = 0;
  world.renderer.setAnimationLoop((now) => {
    if (introFrames < 3 && ++introFrames === 3) document.documentElement.classList.add("is-in");
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.05);
    driveUI(dt);
    if (ui.getState().free) { pointerTarget.x = 0; pointerTarget.y = 0; } // no parallax while tapping
    const k = 1 - Math.exp(-dt * POINTER_EASE);
    pointer.x += (pointerTarget.x - pointer.x) * k;
    pointer.y += (pointerTarget.y - pointer.y) * k;
    world.update(state, dt, timer.getElapsed(), pointer, aspect);
    updateCopy();
    world.render();
    endEl.style.opacity = state.end.toFixed(3);
    const outro = state.p * 100 >= OUTRO_AT;
    if (outro !== outroOn) { outroOn = outro; document.documentElement.classList.toggle("is-outro", outro); }
  });
  timer.connect(document); // no time jump after the tab was hidden (rAF already pauses rendering)
}

start();
