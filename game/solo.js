// NEAR ENOUGH: playing alone. Puzzles come from a seed, so the same seed always gives the same puzzles.
// Everything here can be worked out again from the seed and the answers, which is how a lost run or score is rebuilt.
'use strict';
const crypto = require('crypto');
const cfg = require('./config'), C = require('./core');
const R = cfg.solo, HAND = cfg.dealOrder.length, PLAIN = { id: 'plain', name: '', rule: '', mods: {} };

// a repeatable source of random whole numbers below n
function dice(seed) {
  let buf = Buffer.alloc(0), at = 0, turn = 0;
  return n => { if (at + 4 > buf.length) { buf = crypto.createHash('sha256').update(seed + '/' + turn++).digest(); at = 0; } const x = buf.readUInt32BE(at); at += 4; return Math.floor(x / 4294967296 * n); };
}
function shuffle(a, d) { for (let i = a.length - 1; i > 0; i--) { const j = d(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pack = list => { const p = []; for (const [v, copies] of list) for (const s of cfg.suits) for (let k = 0; k < copies; k++) p.push({ v, s }); return p; };

const isDaily = seed => seed.startsWith('daily:');
const level = (seed, i) => isDaily(seed) ? 1 : 1 + Math.floor((i - 1) / R.levelEvery);
const seconds = (seed, i) => Math.max(R.minSeconds, cfg.solveSeconds - (level(seed, i) - 1) * R.levelSeconds);
function twist(seed, i) {
  if (i < 3 || i % 2 === 0) return PLAIN;
  const k = (i - 3) / 2, n = R.twists.length, order = shuffle(R.twists.slice(), dice(seed + '/twists/' + Math.floor(k / n)));
  return cfg.mystery.find(m => m.id === order[k % n]);
}
// Puzzle i (from 1). Deals again until the target can be hit exactly, but not with only 1 or 2 cards.
const made = new Map();
function puzzle(seed, i) {
  const key = seed + '/' + i; if (made.has(key)) return made.get(key);
  const d = dice(key), card = twist(seed, i), m = card.mods; let p;
  for (;;) {
    const big = shuffle(pack(cfg.big), d), small = shuffle(pack(cfg.small), d), hand = cfg.dealOrder.map(k => (k === 'big' ? big : small).pop()).sort((a, b) => (b.v >= 10) - (a.v >= 10));
    const max = m.targetMax || cfg.targetMax, targets = []; while (targets.length < (m.targets || 1)) { const t = cfg.targetMin + d(max - cfg.targetMin + 1); if (!targets.includes(t)) targets.push(t); }
    p = { i, hand: hand.map((c, j) => ({ id: 'p' + i + 'c' + j, v: c.v, s: c.s })), targets, suit: cfg.suits[d(4)], card };
    const b = C.best(p.hand, targets, p.suit, m); if (b && b.key[0] === 0 && b.used.length >= 3) break;
  }
  if (made.size > 3000) made.clear(); made.set(key, p); return p;
}
// Check an answer. Returns { err } or { sub }.
function check(p, tree) {
  const m = p.card.mods, e = C.evaluate(tree, p.hand, m), err = C.finalCheck(e, m, p.targets); if (err) return { err };
  return { sub: { tree, text: C.text(tree, p.hand), value: e.value, used: e.used.map(c => c.id), cards: e.used.length, distance: C.distance(e.value, p.targets) } };
}
const points = (p, sub, times) => C.soloPoints(R, sub ? sub.distance : null, sub ? sub.cards : 0, times, HAND);
// The answer worth the most points, which is not always the exact one with fewest cards.
const tops = new WeakMap();
function best(p, times) {
  const k = tops.get(p) || {}; if (k[times]) return k[times];
  const m = p.card.mods; let top = null;
  for (let n = m.minCards || 1; n <= Math.min(HAND, m.maxCards || HAND); n++) {
    const b = C.best(p.hand, p.targets, p.suit, { ...m, maxCards: n }); if (!b) continue;
    const g = C.soloPoints(R, b.key[0], b.used.length, times, HAND); if (!top || g.total > top.points) top = { points: g.total, b };
  }
  k[times] = { points: top.points, text: C.text(top.b.tree, p.hand), value: top.b.value, distance: top.b.key[0], cards: top.b.used.length }; tops.set(p, k); return k[times];
}
// Points after an answer. The solo run can't go above the start, or strong players would never lose.
const after = (seed, life, gain) => Math.max(0, isDaily(seed) ? life + gain : Math.min(R.start, life + gain));
const ended = (seed, life, done) => life <= 0 || (isDaily(seed) && done >= R.dailyPuzzles);

// Play a whole list of answers again: [{ t: tree or null, ms }]. Returns null if it can't be a real run.
function replay(seed, log) {
  if (!Array.isArray(log) || log.length > (isDaily(seed) ? R.dailyPuzzles : 80)) return null;
  let life = R.start, ms = 0, cleared = 0; const rows = [];
  for (let i = 1; i <= log.length; i++) {
    if (ended(seed, life, i - 1)) return null;
    const x = log[i - 1]; if (!x || typeof x !== 'object') return null;
    const p = puzzle(seed, i), r = x.t ? check(p, x.t) : { sub: null }; if (r.err) return null;
    const g = points(p, r.sub, level(seed, i)), cap = seconds(seed, i) * 1000, t = Math.min(cap, Math.max(500, Math.round(+x.ms) || cap));
    life = after(seed, life, g.total); ms += t; if (life > 0) cleared = i; rows.push({ i, sub: r.sub, gain: g, life, ms: t });
  }
  return { life, ms, cleared, rows, over: ended(seed, life, log.length) };
}
// Best first. Daily: points, then puzzles cleared, then time. Solo run: puzzles cleared, then time.
const rank = daily => daily ? (a, b) => b.score - a.score || b.cleared - a.cleared || a.ms - b.ms : (a, b) => b.cleared - a.cleared || a.ms - b.ms;
const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const untilTomorrow = (now = Date.now()) => 86400000 - now % 86400000;

module.exports = { puzzle, check, points, best, after, ended, replay, rank, level, seconds, twist, isDaily, today, untilTomorrow, R, HAND };
