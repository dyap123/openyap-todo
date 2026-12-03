'use strict';
/* Site buddy (ui-buddy.js + buddy-pixel.js): where he may roam (click-density lanes, the
 * corner fallback), staying on screen, the throttled idle loop, the pointer-events and
 * visibility guards, the dialogue rotation, and the Settings toggle (default on, off removes
 * him immediately). Synthetic data only. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'ui-buddy.js'), 'utf8');
const pixel = fs.readFileSync(path.join(ROOT, 'buddy-pixel.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

function load(store = {}) {
  const ls = {getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }};
  const timers = [], listeners = [];
  const document = {readyState: 'complete', hidden: false, addEventListener: (t, f, o) => listeners.push({t, o}), removeEventListener() {}, querySelectorAll: () => [], body: null};
  const ctx = {document, localStorage: ls, setTimeout: (f, ms) => { timers.push(ms); return timers.length; }, clearTimeout() {}, console, Date, Math, JSON};
  ctx.window = ctx; ctx.innerWidth = 1400; ctx.innerHeight = 900; ctx.addEventListener = (t, f, o) => listeners.push({t, o, win: 1});
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return {B: ctx.OYBuddy, _: ctx.OYBuddy._, store, timers, listeners};
}

test('small, local, no interval timers, no names or addresses', () => {
  // 12-03: filing/building jobs, click reactions, the hat toss and 55 lines → 36 KB (was 24).
  assert(Buffer.byteLength(src) < 36 * 1024 && Buffer.byteLength(pixel) < 12 * 1024);
  for (const file of [src, pixel]) {
    assert(!/https?:\/\//.test(file), 'no external URLs');
    assert(!/setInterval/.test(file), 'no interval timers');
    assert(!/@[a-z0-9-]+\.[a-z]/i.test(file), 'no email addresses');
  }
});

test('loaded deferred and versioned after the pixel engine, cached in the public shell', () => {
  const a = html.indexOf('<script src="./buddy-pixel.js?v=3" defer></script>'), b = html.indexOf('<script src="./ui-buddy.js?v=3" defer></script>');
  assert(a > 0 && b > a, 'buddy-pixel.js, then ui-buddy.js, both deferred');
  assert.match(sw, /'\.\/buddy-pixel\.js', '\.\/ui-buddy\.js'/);
  assert.match(sw, /openyap-shell-v19/);
});

test('Settings default is on; he stays (no appear/vanish cycle); off is stored and schedules nothing', () => {
  const {B, _, store, timers, listeners} = load();
  const ls = o => ({getItem: k => (k in o ? o[k] : null)});
  assert.equal(_.enabled(ls({})), true, 'absent means on');
  assert.equal(_.enabled(ls({oym_buddy: '0'})), false);
  assert.equal(_.enabled(ls({oym_buddy: '1'})), true);
  assert(timers.some(ms => ms > 0 && ms <= 2000), 'on screen shortly after load');
  assert(!timers.some(ms => ms >= 45000), 'no appearance cycle');
  assert(!/45000|90000/.test(src), 'no appear/vanish timers in the source');
  const pd = listeners.find(l => l.t === 'pointerdown'); assert(pd && pd.o.passive && pd.o.capture, 'presses counted passively in capture');
  B.setEnabled(false); assert.equal(store.oym_buddy, '0');
  B.setEnabled(true); assert(!('oym_buddy' in store), 'on clears the key back to the default');
  assert.equal(load({oym_buddy: '0'}).timers.length, 0, 'off: nothing scheduled');
});

test('pointer-events: only the sprite and the close button take the pointer', () => {
  const m = load()._.markup();
  assert.match(m, /^<div id="oyBuddy"[^>]*pointer-events:none;display:none/);
  assert.match(m, /class="oyb-paper"[^>]*pointer-events:none/);
  assert.match(m, /class="oyb-hit" role="button" aria-label="Site buddy — click for a construction tip" style="[^"]*pointer-events:auto/);
  assert.match(m, /class="oyb-bubble" role="status" hidden style="[^"]*pointer-events:none/);
  assert.match(m, /<button type="button" class="oyb-x" data-esc-close aria-label="Close tip"[^>]*pointer-events:auto/);
  assert(!/tabindex/i.test(m), 'not focusable while hidden');
  assert.equal((m.match(/pointer-events:auto/g) || []).length, 2);
});

test('visibility guards and what he never stands over', () => {
  const {_} = load();
  const ok = {enabled: true, hidden: false, width: 1280};
  assert.equal(_.canShow(ok), true);
  for (const [k, v] of [['enabled', false], ['hidden', true], ['width', 699]])
    assert.equal(_.canShow({...ok, [k]: v}), false, k);
  // A sheet or reduced motion no longer hides him: the sheet covers him, reduced motion sits him still.
  assert.equal(_.canShow({...ok, modal: true, reduced: true}), true);
  assert.match(src, /if\(reducedNow\(\)\)\{[^\n]*SIT\(/, 'reduced motion draws a still sitting frame');
  assert.match(_.markup(), /z-index:25/, 'under the sheets and the gate');
  assert.equal(_.canShow({...ok, width: 700}), true);
  const node = sel => ({closest: s => (s.split(',').map(x => x.trim()).includes(sel) ? {} : null)});
  for (const sel of ['canvas', 'iframe', 'button', 'a[href]', 'input', 'label', '[role="option"]', '[draggable="true"]', 'dialog', '[role="dialog"]', '[role="menu"]', '.back', '.pop', '.mp-panel', '.mp-tray', '.mp-pick', '.markdown-menu', '.fit-food-panel', '.toast'])
    assert.equal(_.isBlocking(node(sel)), true, sel);
  assert.equal(_.isBlocking(node('div')), false);
  assert.equal(_.isBlocking(node('table')), false, 'a read-only table is walkable');
  assert.equal(_.isBlocking(null), false);
  // "An overlay is open" names this app's actual overlays.
  const open = src.match(/const OPEN='([^']+)'/)[1];
  for (const sel of ['.gate:not([hidden])', '.back:not([hidden])', 'dialog[open]', '.pop:not([hidden])', '.mp-pick', '.mp-panel', '.mp-tray', '.markdown-menu:not([hidden])', '.fit-food-panel:not([hidden])', '.toast.show'])
    assert(open.split(',').includes(sel), sel);
  for (const cls of ['gate', 'back', 'pop', 'mp-pick', 'mp-panel', 'mp-tray', 'markdown-menu', 'fit-food-panel', 'toast'])
    assert(html.includes(cls), cls + ' exists in index.html');
});

test('lanes come from click density on the bottom edge, and decay', () => {
  const {_} = load();
  const W = 1200, H = 800, cw = W / _.COLS, rh = H / _.ROWS, bottom = H - rh / 2, now = 1e12;
  const st = _.heatNew();
  assert.deepEqual(JSON.parse(JSON.stringify(_.pickLane(st.h, () => 0))), {c0: 0, c1: _.COLS - 1});
  for (const c of [3, 8]) for (let i = 0; i < 3; i++) _.heatAdd(st, c * cw + 5, bottom, W, H, now);
  const seen = new Set();
  for (let i = 0; i < 40; i++) { const l = _.pickLane(st.h, () => i / 40); seen.add(l.c0 + '-' + l.c1);
    for (let c = l.c0; c <= l.c1; c++) assert(c !== 3 && c !== 8); assert(l.c1 - l.c0 >= 1); }
  assert.deepEqual([...seen].sort(), ['0-2', '4-7', '9-11']);
  const high = _.heatNew(); for (let i = 0; i < 20; i++) _.heatAdd(high, 600, 100, W, H, now); assert(_.pickLane(high.h, () => 0), 'clicks higher up do not close the edge');
  const busy = _.heatNew(); for (let c = 0; c < _.COLS; c += 2) _.heatAdd(busy, c * cw + 5, bottom, W, H, now); assert.equal(_.pickLane(busy.h, () => 0), null);
  const d = _.heatNew(); _.heatAdd(d, 5, bottom, W, H, now); _.heatAdd(d, 5, bottom, W, H, now);
  const i0 = _.cellOf(5, bottom, W, H); assert.equal(d.h[i0], 2);
  _.heatDecay(d, now + _.HALF_LIFE); assert(Math.abs(d.h[i0] - 1) < 1e-9, 'halves in one half-life');
});

test('corner fallback, nearest lane, wandering, and the throttled idle loop', () => {
  const {_} = load(); const base = (_.ROWS - 1) * _.COLS;
  const z = _.heatNew(); for (let c = 0; c < _.COLS; c += 2) z.h[base + c] = 3;
  assert.equal(_.laneNear(z.h, 5), null); assert.equal(_.corner(z.h), _.COLS - 1, 'right corner is quieter');
  z.h[base + _.COLS - 1] = 9; assert.equal(_.corner(z.h), 0); z.h[base] = 9; assert.equal(_.corner(z.h), 0, 'ties go left');
  const n = _.heatNew(); for (const c of [3, 8]) n.h[base + c] = 5;
  const J = x => JSON.parse(JSON.stringify(x));
  assert.deepEqual(J(_.laneNear(n.h, 10)), {c0: 9, c1: 11}); assert.deepEqual(J(_.laneNear(n.h, 5)), {c0: 4, c1: 7}); assert.deepEqual(J(_.laneNear(n.h, 3)), {c0: 0, c1: 2});
  for (let i = 0; i < 20; i++) { const l = _.pickLane(n.h, () => i / 20, {c0: 4, c1: 7}); assert(!(l.c0 === 4 && l.c1 === 7), 'wandering picks another lane'); }
  // Jobs: sit, chase, file, build, wander — weighted, all reachable, never the same twice running.
  { let r = 7; const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; }; const seen = new Set(); let prev = '';
    for (let i = 0; i < 4000; i++) { const a = _.nextIdle(prev, rnd()); assert(a in _.IDLE); assert.notEqual(a, prev); seen.add(a); prev = a; }
    assert.deepEqual([...seen].sort(), ['build', 'chase', 'file', 'sit', 'wander']); }
  assert.equal(_.loopDelay({work: true}), _.WORK_MS, 'filing/building step at 15 fps');
  assert.equal(_.IDLE_MS, 125); assert.equal(_.loopDelay({sitting: true}), 125);
  for (const k of ['near', 'hovered', 'bubble', 'hop']) assert.equal(_.loopDelay({sitting: true, [k]: true}), 0, k);
  assert.equal(_.loopDelay({sitting: false}), 0); assert.equal(_.loopDelay({hidden: true}), -1, 'hidden tab pauses');
});

test('dialogue: 55 short lines, never the same twice in a row, none of the last 8; four click reactions', () => {
  const {_} = load();
  assert.equal(_.LINES.length, 55); assert.equal(new Set(_.LINES).size, 55);
  { let r = 3; const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; }; const rec = [];
    for (let i = 0; i < 500; i++) { const k = _.lineAvoiding(rec, rnd); assert(!rec.includes(k)); _.remember(rec, k); }
    let p = ''; const seen = new Set(); for (let i = 0; i < 400; i++) { const k = _.nextReaction(p, rnd()); assert.notEqual(k, p); seen.add(k); p = k; }
    assert.deepEqual([...seen].sort(), ['faceplant', 'jump', 'spin', 'startle']); }
  assert(_.LINES.includes('Hard hat stays on. That one was a drill.'), 'the hat toss line');
  assert(!/oy-loading-start/.test(src), 'no loading scenes in this app: no travel');
  for (const l of _.LINES) assert(l.length >= 10 && l.length <= 60, l);
  let prev = -1, r = 0; const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  for (let i = 0; i < 2000; i++) { const n = _.nextLine(prev, rnd); assert.notEqual(n, prev); prev = n; }
});

test('pixel engine exposes only what the buddy needs, and forces a faceplant on request', () => {
  const ctx = {window: {}, Math, console}; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(pixel, ctx);
  const P = ctx.OYPixel;
  for (const k of ['sit', 'sit2']) assert(pixel.includes(' ' + k + ':['), k + ' legs'); assert(/read:\[\[/.test(pixel), 'read arm'); assert(/blink/.test(pixel), 'blink');
  for (const k of ['makePix', 'makePaper', 'Chaser', 'chasePose', 'paperTarget', 'runF', 'tick', 'reduced', 'faceplant', 'el', 'pixRows']) assert.equal(typeof P[k], 'function', k);
  assert.equal(P.HAT.length, 5, 'hard hat rows for the toss');
  for (const k of ['crouch', 'wide']) assert(pixel.includes(' ' + k + ':['), k + ' legs');
  assert(/thumb:\[\[/.test(pixel) && /chest:\[\[/.test(pixel), 'thumbs-up and dusting arms'); assert(/o\.hat!==false/.test(pixel), 'the hat comes off');
  const c = new P.Chaser(); P.faceplant(); c.step(.016, 0, true); assert.equal(c.state, 'trip');
  for (let i = 0; i < 200; i++) c.step(.016, i * .016, true);
  // Natural cycles never trip twice running.
  let lastTrip = false, t = 0;
  for (let i = 0; i < 20000; i++) { const before = c.state; c.step(.05, t += .05, true); if (!before && c.state) { assert(!(lastTrip && c.state === 'trip')); lastTrip = c.state === 'trip'; } }
});

test('Settings ▸ Site buddy in the real app: default on, off removes him at once', async () => {
  let boot; try { ({boot} = require('./app-harness.cjs')); require.resolve('jsdom'); } catch (e) { console.log('skip: jsdom not in NODE_PATH'); return; }
  const {w, d} = await boot({users: {a: {todo: {}}}}, {user: {uid: 'a', email: 'a@example.com'}});
  w.matchMedia = () => ({matches: false, addListener() {}, removeListener() {}, addEventListener() {}});
  w.eval(pixel); w.eval(src);
  d.querySelector('#settingsBtn').click();
  const box = d.querySelector('#settingsBuddyToggle');
  assert(box && box.checked, 'on by default');
  assert.match(d.querySelector('#settingsBuddy').textContent, /Site buddy/);
  Object.defineProperty(d, 'hidden', {configurable: true, get: () => false});
  w.OYBuddy.show();
  assert(d.getElementById('oyBuddy'), 'he is on the page');
  box.checked = false; box.dispatchEvent(new w.Event('change', {bubbles: true}));
  assert.equal(w.localStorage.getItem('oym_buddy'), '0');
  assert.equal(d.getElementById('oyBuddy'), null, 'removed immediately');
  box.checked = true; box.dispatchEvent(new w.Event('change', {bubbles: true}));
  assert.equal(w.localStorage.getItem('oym_buddy'), null, 'back to the default');
  w.close();
});
