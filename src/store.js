import { createStore } from "zustand/vanilla";
import { ACTIVE_DAY } from "./data.js";

// UI state of the phone's app. The screens are drawn from this, never from hingeAngle:
// the angle only decides geometry and layout (compact/regular, equal panels while partly folded).
// The scroll story writes it chapter by chapter; after the story, taps write it in real time.

export const DAY_MS = 720; // a day change: cascade + split-flap city name need a little more time than a turn
export const TURN_MS = 500; // page turn and cross-fade in real time, ease-out (HIG: 450–550 ms)
export const CARD_MS = 420;

// a "view" is what the inner screen shows; its key decides when a texture needs repainting
export const view = (tab, day, arrived) => ({ tab, day, arrived });
export const viewKey = (v) => `${v.tab}|${v.day}|${v.arrived ? 1 : 0}`;
export const sameView = (a, b) => a.tab === b.tab && a.day === b.day && a.arrived === b.arrived;
// trip ↔ stamps (and map ↔ stamps) turns a page over the fold, everything else cross-fades
export const modeFor = (a, b) => ((a.tab === "stamps") !== (b.tab === "stamps") ? "page" : "fade");

export const ui = createStore(() => ({
  activeTab: "trip",
  selectedDay: -1,
  arrivedCity: null,
  openedStamp: null, // index into STAMPS while its memory card is open
  transitionProgress: 0, // 0 = showing `from`, 1 = showing `to`
  from: view("trip", -1, false),
  to: view("trip", -1, false),
  mode: "fade",
  card: 0, // 0 closed … 1 open memory card
  touch: null, // { u, v, t } touch indicator in screen fractions, t = 0 appear … 0.75 press … 1 gone
  banner: 0, // arrival notification out of the island: 0 hidden … 1 shown
  press: 0, // stamp impression 0 … 1
  ripple: 0, // paper wave after the impression, seconds-like 0 … 1
  free: false, // true after the story: taps drive the UI, transitions run on time
}));

// ---------- real-time interaction (free mode) ----------
const clock = { trans: null, card: null };
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// what is on screen now (or arriving): the target of the last transition
const current = () => ui.getState().to;

function go(next) {
  const from = current();
  if (sameView(from, next)) return;
  ui.setState({ from, to: next, mode: modeFor(from, next), transitionProgress: 0, activeTab: next.tab, selectedDay: next.day });
  clock.trans = { t: 0 };
}

export const actions = {
  tapTab(tab) {
    if (ui.getState().card > 0) actions.closeCard();
    const c = current();
    go(view(tab, c.day, c.arrived));
  },
  tapDay(day) {
    const c = current();
    if (c.tab === "stamps") return;
    go(view(c.tab, day, c.arrived));
  },
  back() {
    const c = current();
    if (c.day >= 0 && c.tab !== "stamps") go(view(c.tab, -1, c.arrived));
  },
  tapStamp(i) {
    if (ui.getState().openedStamp === i && ui.getState().card > 0) return actions.closeCard();
    ui.setState({ openedStamp: i });
    clock.card = { from: ui.getState().card, to: 1, t: 0 };
  },
  closeCard() {
    clock.card = { from: ui.getState().card, to: 0, t: 0 };
  },
  touch(u, v) {
    ui.setState({ touch: { u, v, t: 0.7, live: true } });
  },
  // entering free mode: the story's last frame becomes the app's state
  enterFree() {
    const s = ui.getState();
    ui.setState({ free: true, from: s.to, transitionProgress: 1 });
    clock.trans = null;
    clock.card = null;
  },
  leaveFree() {
    ui.setState({ free: false });
    clock.trans = null;
    clock.card = null;
  },
  tick(dt) {
    const s = ui.getState();
    if (!s.free) return;
    if (clock.trans) {
      clock.trans.t = Math.min(1, clock.trans.t + (dt * 1000) / (s.mode === "fade" ? DAY_MS : TURN_MS));
      ui.setState({ transitionProgress: easeOut(clock.trans.t) });
      if (clock.trans.t >= 1) clock.trans = null;
    }
    if (clock.card) {
      clock.card.t = Math.min(1, clock.card.t + (dt * 1000) / CARD_MS);
      const k = easeOut(clock.card.t);
      ui.setState({ card: clock.card.from + (clock.card.to - clock.card.from) * k });
      if (clock.card.t >= 1) {
        if (clock.card.to === 0) ui.setState({ openedStamp: null });
        clock.card = null;
      }
    }
    if (s.touch?.live) {
      const t = s.touch.t + dt * 1.6;
      ui.setState({ touch: t >= 1 ? null : { ...s.touch, t } });
    }
  },
};

export { ACTIVE_DAY };
