// NEAR ENOUGH: playing alone. Puzzles come from a seed, so the same seed always gives the same puzzles.
// Everything here can be worked out again from the seed and the answers, which is how a lost run or score is rebuilt.
'use strict';
const crypto = require('crypto');
const cfg = require('./config'), C = require('./core'), Ranks = require('../public/ranks');
const R = cfg.solo, HAND = cfg.dealOrder.length, PLAIN = { id: 'plain', name: '', rule: '', mods: {} };

// a repeatable source of random whole numbers below n
function dice(seed) {
  let buf = Buffer.alloc(0), at = 0, turn = 0;
  return n => { if (at + 4 > buf.length) { buf = crypto.createHash('sha256').update(seed + '/' + turn++).digest(); at = 0; } const x = buf.readUInt32BE(at); at += 4; return Math.floor(x / 4294967296 * n); };
}
function shuffle(a, d) { for (let i = a.length - 1; i > 0; i--) { const j = d(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pack = list => { const p = []; for (const [v, copies] of list) for (const s of cfg.suits) for (let k = 0; k < copies; k++) p.push({ v, s }); return p; };

// Ways to play alone, told apart by the start of the seed: daily:DATE, infinite:..., plain:... (infinite mode without mystery cards), climb:...
const modeOf = seed => seed.split(':')[0], isDaily = seed => modeOf(seed) === 'daily', isClimb = seed => modeOf(seed) === 'climb', isInfinite = seed => ['infinite', 'plain'].includes(modeOf(seed));
const level = (seed, i) => isClimb(seed) ? Math.min(R.levels.length, 1 + Math.floor((i - 1) / R.perLevel)) : 0;
const rules = (seed, i) => isClimb(seed) ? R.levels[level(seed, i) - 1] : { steps: null, seconds: isInfinite(seed) ? Ranks.seconds(i - 1, cfg.solveSeconds) : cfg.solveSeconds, twist: modeOf(seed) !== 'plain' && i >= 3 && i % 2 === 1 };
const seconds = (seed, i) => rules(seed, i).seconds;
const start = seed => isInfinite(seed) ? R.infinite.start : R.start;
// What puzzle i pays. In the climb it tightens with the level, in infinite mode with each new title up to 100.
const row = ([exact, near, miss, maxLoss]) => ({ exact, near, miss, maxLoss, spare: R.spare, bonus: R.bonus });
const pays = { levels: R.levels.map(l => row(l.pay)), daily: { exact: R.exact, near: R.near, miss: R.miss, maxLoss: R.maxLoss, spare: R.spare, bonus: R.bonus } };
const pay = (seed, i) => isInfinite(seed) ? row(Ranks.pay(i - 1)) : isClimb(seed) ? pays.levels[level(seed, i) - 1] : pays.daily;
function twist(seed, i) {
  if (!rules(seed, i).twist) return PLAIN;
  let k = 0; for (let j = 1; j < i && j <= 200; j++) if (rules(seed, j).twist) k++; if (i > 200) k += i - 201;   // how many came before
  const n = R.twists.length, order = shuffle(R.twists.slice(), dice(seed + '/twists/' + Math.floor(k / n)));
  return cfg.mystery.find(m => m.id === order[k % n]);
}
// How many steps the easiest exact answer takes. Plain cards in a row are free; a sum, or a result in a row, is a step.
function stepsFor(p, m) { for (let k = 0; k < 4; k++) { const b = C.best(p.hand, p.targets, p.suit, m, k); if (b && b.key[0] === 0) return k; } return 4; }
// Puzzle i (from 1). Deals again until the target can be hit exactly, but not with only 1 or 2 cards. The climb also asks for a difficulty.
const made = new Map();
function puzzle(seed, i) {
  const key = seed + '/' + i; if (made.has(key)) return made.get(key);
  const d = dice(key), card = twist(seed, i), m = card.mods, L = rules(seed, i); let p, spare = null;
  // some mystery cards can't need many steps, and some always need a few
  const most = m.maxCards ? m.maxCards - 1 : 4, least = m.noJoin ? 2 : m.minCards === 5 ? 1 : 0, want = L.steps && L.steps.map(k => Math.max(least, Math.min(most, k)));
  for (let go = 0; ; go++) {
    const big = shuffle(pack(cfg.big), d), small = shuffle(pack(cfg.small), d), hand = cfg.dealOrder.map(k => (k === 'big' ? big : small).pop()).sort((a, b) => (b.v >= 10) - (a.v >= 10));
    const max = m.targetMax || cfg.targetMax, targets = []; while (targets.length < (m.targets || 1)) { const t = cfg.targetMin + d(max - cfg.targetMin + 1); if (!targets.includes(t)) targets.push(t); }
    p = { i, hand: hand.map((c, j) => ({ id: 'p' + i + 'c' + j, v: c.v, s: c.s })), targets, suit: cfg.suits[d(4)], card, pay: pay(seed, i) };
    p.bonus = m.bonus ? p.hand[d(p.hand.length)].id : null;
    const b = C.best(p.hand, targets, p.suit, m); if (!b || b.key[0] !== 0 || b.used.length < 3) continue;
    if (!want) break;
    const k = stepsFor(p, m); if (want.includes(k)) { spare = p; const easy = L.gap && C.best(p.hand, targets, p.suit, m, 1); if (!easy || easy.key[0] >= L.gap) break; }
    if (go > 400) { p = spare || p; break; }   // near enough
  }
  if (made.size > 3000) made.clear(); made.set(key, p); return p;
}
// Lifelines: once each per run, only in the climb. An extra card comes from the seed too, so a run can still be played again.
const LINES = seed => isClimb(seed) ? cfg.lifelines.climb : [];
function extend(seed, p, kinds) {
  const add = ['big', 'small'].filter(k => kinds.includes(k)).map(k => ({ id: 'p' + p.i + 'x' + k, ...shuffle(pack(cfg[k]), dice(seed + '/' + p.i + '/' + k))[0] })); return add.length ? { ...p, hand: p.hand.concat(add) } : p;
}
// Check an answer. Returns { err } or { sub }.
function check(p, tree) {
  const m = p.card.mods, e = C.evaluate(tree, p.hand, m), err = C.finalCheck(e, m, p.targets); if (err) return { err };
  return { sub: { tree, text: C.text(tree, p.hand), value: e.value, used: e.used.map(c => c.id), cards: e.used.length, bonus: e.used.some(c => c.id === p.bonus), distance: C.distance(e.value, p.targets) } };
}
const points = (seed, i, sub) => C.soloPoints(pay(seed, i), sub, HAND);
// The answer worth the most points: tries every set of cards.
const tops = new WeakMap();
function best(p) {
  if (tops.has(p)) return tops.get(p);
  const m = p.card.mods; let top = null;
  for (let b = 1; b < 1 << p.hand.length; b++) {
    const h = p.hand.filter((_, j) => b >> j & 1), n = h.length; if (n < (m.minCards || 1) || n > Math.min(HAND, m.maxCards || HAND)) continue;
    const x = C.best(h, p.targets, p.suit, { ...m, minCards: n, maxCards: n }); if (!x) continue;
    const a = { distance: x.key[0], cards: n, bonus: h.some(c => c.id === p.bonus) }, w = C.soloPoints(p.pay, a, HAND).total;
    if (!top || w > top.points || w === top.points && a.distance < top.a.distance) top = { points: w, x, a };
  }
  const out = { points: top.points, text: C.text(top.x.tree, p.hand), value: top.x.value, distance: top.a.distance, cards: top.a.cards }; tops.set(p, out); return out;
}
const after = (seed, life, gain) => Math.max(0, Math.min(isInfinite(seed) ? R.infinite.most : Infinity, life + gain));
const ended = (seed, life, done) => life <= 0 || (isDaily(seed) && done >= R.dailyPuzzles);

// Play a whole list of answers again: [{ t: tree or null, ms }]. Returns null if it can't be a real run.
function replay(seed, log) {
  if (!Array.isArray(log) || log.length > (isDaily(seed) ? R.dailyPuzzles : 3000)) return null;
  let life = start(seed), ms = 0, cleared = 0, clearedMs = 0; const rows = [], lines = {};
  for (let i = 1; i <= log.length; i++) {
    if (ended(seed, life, i - 1)) return null;
    const x = log[i - 1]; if (!x || typeof x !== 'object') return null;
    const kinds = Array.isArray(x.x) ? x.x : []; for (const k of kinds) { if (lines[k] || !LINES(seed).includes(k)) return null; lines[k] = i; }
    const p = extend(seed, puzzle(seed, i), kinds), r = x.t ? check(p, x.t) : { sub: null }; if (r.err) return null;
    const g = points(seed, i, r.sub), cap = seconds(seed, i) * 1000, t = Math.min(cap, Math.max(500, Math.round(+x.ms) || cap));
    life = after(seed, life, g.total); ms += t; if (life > 0) { cleared = i; clearedMs = ms; } rows.push({ i, p, x: kinds, sub: r.sub, gain: g, life, ms: t });
  }
  return { life, ms, cleared, clearedMs, rows, lines, over: ended(seed, life, log.length) };
}
// Best first, for the boards 'daily:...', 'infinite', 'plain' and 'climb'. In infinite mode only the streak counts. Level on everything? The quicker one is ahead.
const rank = name => name === 'infinite' || name === 'plain' ? (a, b) => b.cleared - a.cleared || a.ms - b.ms : name === 'climb' ? (a, b) => b.cleared - a.cleared || b.score - a.score || a.ms - b.ms : (a, b) => b.score - a.score || b.cleared - a.cleared || a.ms - b.ms;
const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const untilTomorrow = (now = Date.now()) => 86400000 - now % 86400000;

module.exports = { puzzle, extend, LINES, check, points, best, after, ended, replay, rank, level, seconds, start, pay, stepsFor, modeOf, isDaily, isInfinite, today, untilTomorrow, R, HAND };
