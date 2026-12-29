'use strict';
const assert = require('assert'), C = require('../game/core');
let n = 0; const S = { '♠': 'S', '♥': 'H', '♦': 'D', '♣': 'C' };
const cards = s => s.split(' ').map((x, i) => ({ id: 'c' + i, v: +x.slice(0, -1), s: S[x.slice(-1)] }));
const J = (...i) => ({ n: i.map(x => 'c' + x) }), O = (op, l, r) => ({ op, l, r });
function key(target, h, tree, mods) { const c = cards(h), e = C.evaluate(tree, c, mods); assert(e.ok, e.err); return C.rankKey(e.value, e.used, [target], 'S', mods); }
function beats(...ks) { for (let i = 1; i < ks.length; i++) { assert(C.cmp(ks[i - 1], ks[i]) < 0, JSON.stringify(ks)); n++; } }
// spec section 11
beats(key(265, '5♣ 3♦ 5♥', O('*', J(0, 1), J(2))), key(265, '2♣ 5♦ 5♥ 10♣', O('+', J(0, 1, 2), J(3))), key(265, '2♣ 5♦ 1♥ 1♣ 4♦', O('+', J(0, 1, 2), J(3, 4))));
beats(key(33, '3♥ 2♥ 1♥', O('+', J(0, 1), J(2))), key(33, '3♥ 5♥ 2♥', O('-', J(0, 1), J(2))), key(33, '3♥ 2♣ 1♦', O('+', J(0, 1), J(2))), key(33, '3♥ 5♣ 2♦', O('-', J(0, 1), J(2))));
beats(key(822, '4♦ 10♠ 2♠ 2♦', O('+', O('*', J(0, 1), J(2)), J(3))), key(822, '4♣ 1♦ 1♥ 2♣', O('*', J(0, 1, 2), J(3))));
beats(key(235, '2♣ 1♦ 5♠ 10♥ 10♣', O('+', O('+', J(0, 1, 2), J(3)), J(4))), key(235, '2♥ 3♥ 4♥', J(0, 1, 2)));
const lw = { moreCards: true };
beats(key(265, '2♣ 5♦ 5♥ 10♣', O('+', J(0, 1, 2), J(3)), lw), key(265, '5♣ 3♦ 5♥', O('*', J(0, 1), J(2)), lw));
assert.equal(C.combo(cards('1♥ 2♣ 3♦ 4♥ 5♥')), 2); n++;
assert.equal(C.combo(cards('10♥ 10♥ 5♥')), 2); n++;
// rejections
const bad = (h, t, mods, tg) => { const e = C.evaluate(t, cards(h), mods || {}); assert(C.finalCheck(e, mods || {}, tg), 'should be rejected ' + JSON.stringify(t)); n++; };
bad('3♠ 2♠', O('/', J(0), J(1))); bad('2♠ 2♠', O('-', J(0), J(1))); bad('2♠ 5♠', O('-', J(0), J(1)));
bad('2♠ 5♠', O('+', J(0), J(0))); bad('2♠ 5♠', J(0, 7)); bad('1♠ 1♠ 1♠ 1♠ 1♠ 1♠', J(0, 1, 2, 3, 4, 5));
bad('2♠ 5♠', { n: [] }); bad('2♠ 5♠', null); bad('2♠ 5♠', { op: '^', l: J(0), r: J(1) }); bad('2♠ 5♠', { n: 'c0' });
bad('2♠ 5♠', O('*', J(0), J(1)), { ops: '+-' }); bad('2♠ 5♠', J(0, 1), { noJoin: true }); bad('2♠ 5♠', J(0, 1), { needJoin: true, needOp: true });
bad('2♠ 5♠', O('+', J(0), J(1)), { needJoin: true, needOp: true }); bad('2♠ 5♠', J(1, 0), { under: true }, [51]); bad('2♠ 5♠', J(0), { minCards: 4, maxCards: 4 });
// results in a row
for (const [hh, t, want, txt, joins, ops] of [['3♠ 4♠ 5♠', O('&', O('*', J(0), J(1)), J(2)), 125, '(3 × 4) & 5', 1, 1], ['3♠ 4♠ 5♠', O('&', J(2), O('*', J(0), J(1))), 512, '5 & (3 × 4)', 1, 1],
  ['3♠ 4♠ 10♠ 2♠', O('*', O('&', O('+', J(0), J(1)), J(2)), J(3)), 1420, '((3 + 4) & 10) × 2', 1, 2], ['3♠ 4♠ 5♠ 2♠', O('&', O('+', J(0), J(1)), O('*', J(2), J(3))), 710, '(3 + 4) & (5 × 2)', 1, 2]]) {
  const c = cards(hh), e = C.evaluate(t, c, {}); assert.equal(C.finalCheck(e, {}, [1]), null); assert.equal(e.value, want); assert.equal(C.text(t, c), txt); assert.deepEqual([e.joins, e.ops], [joins, ops]); n++;
}
const row = O('&', O('+', J(0), J(1)), J(2));
bad('2♠ 5♠ 3♠', row, { noJoin: true }); assert.equal(C.finalCheck(C.evaluate(row, cards('2♠ 5♠ 3♠'), { needJoin: true, needOp: true }), { needJoin: true, needOp: true }), null); assert.equal(C.finalCheck(C.evaluate(row, cards('2♠ 5♠ 3♠'), { ops: '+-' }), { ops: '+-' }), null); n += 2;
// answers written step by step
for (const [t, want] of [['265', ['265']], ['53 × 5', ['53 × 5 = 265']], ['2030 ÷ (4 × 4 − 2)', ['2030 ÷ (4 × 4 − 2) = 145']], ['(34 + 30 − 10) & 3', ['34 + 30 − 10 = 54', '54 then 3 = 543']], ['((3 + 4) & 10) × 2', ['3 + 4 = 7', '7 then 10 = 710', '710 × 2 = 1420']], ['(3 + 4) & (5 × 2)', ['3 + 4 = 7', '5 × 2 = 10', '7 then 10 = 710']], ['5 & (3 × 4)', ['3 × 4 = 12', '5 then 12 = 512']]]) { assert.deepEqual(C.steps(t), want); n++; }
for (let i = 0; i < 1500; i++) { const c = Array.from({ length: 5 }, (_, j) => ({ id: 'c' + j, v: [1, 2, 3, 4, 5, 10, 20, 30][Math.floor(Math.random() * 8)], s: 'S' })), b = C.best(c, [1 + Math.floor(Math.random() * 1500)], 'S', i % 2 ? { minCards: 5 } : {}), t = C.text(b.tree, c), x = C.steps(t), v = String(C.evaluate(b.tree, c, {}).value), z = x[x.length - 1]; assert(z === v || z.endsWith(' = ' + v), t + ' | ' + x); assert(!/&|NaN|undefined/.test(x.join())); n += 2; }
// the solver finds exactly what trying every possibility finds
{
  const memo = new Map(), all = c => { const k = c.join(); if (memo.has(k)) return memo.get(k); const s = new Set(); if (c.length === 1) s.add(c[0]); else for (let m = 1; m < (1 << c.length) - 1; m++) for (const x of all(c.filter((_, i) => m >> i & 1))) for (const y of all(c.filter((_, i) => !(m >> i & 1)))) for (const op of '+-*/&') { const r = C.calc(op, x, y); if (!r.err) s.add(r.v); } memo.set(k, s); return s; };
  for (let i = 0; i < 40; i++) {
    const c = Array.from({ length: 4 }, (_, j) => ({ id: 'c' + j, v: [1, 2, 3, 4, 5, 10, 20, 30][Math.floor(Math.random() * 8)], s: 'S' })), vals = new Set();
    for (let m = 1; m < 16; m++) for (const v of all(c.filter((_, j) => m >> j & 1).map(x => x.v).sort((a, b) => a - b))) vals.add(v);
    for (const t of [40, 250, 555, 1400]) { assert.equal(C.best(c, [t], 'S', {}).key[0], Math.min(...[...vals].map(v => Math.abs(v - t)))); n++; }
  }
}
// brackets
const h = cards('2♠ 3♠ 4♠ 5♠');
for (const [t, want] of [[O('*', O('+', J(0), J(1)), J(2)), '(2 + 3) × 4'], [O('+', J(0), O('*', J(1), J(2))), '2 + 3 × 4'], [O('-', J(3), O('-', J(2), J(1))), '5 − (4 − 3)'], [O('+', O('-', J(3), J(1)), J(0)), '5 − 3 + 2']]) { assert.equal(C.text(t, h), want); n++; }
// solver table in the spec
for (const [t, hand, k] of [[822, '10♠ 4♦ 3♥ 2♠ 2♦ 3♦', [0, 4, 0, -2]], [822, '4♣ 2♣ 1♦ 1♦ 1♥ 5♣', [0, 4, 0, 0]], [822, '3♣ 4♠ 2♥ 4♥ 4♥ 3♦', [0, 5, -2, -1]], [822, '1♥ 2♦ 5♣ 5♠ 10♥ 10♣', [0, 5, 0, -1]], [41, '2♠ 5♦ 3♦ 1♠ 1♣ 4♠', [0, 2, 0, -2]]]) {
  const c = cards(hand), t0 = Date.now(), b = C.best(c, [t], 'S', {}), e = C.evaluate(b.tree, c, {});
  assert.deepEqual(b.key.map(x => x + 0), k); assert.equal(e.value, b.value); n++;
  console.log('  ' + t + '  ' + C.text(b.tree, c) + ' = ' + b.value + '  (' + (Date.now() - t0) + ' ms)');
}
// solver answers always pass the referee, under every rule set
const cfg = require('../game/config'), rnd = k => Math.floor(Math.random() * k);
let slow = 0;
for (let i = 0; i < 400; i++) {
  const m = cfg.mystery[rnd(cfg.mystery.length)].mods, c = Array.from({ length: 6 }, (_, j) => ({ id: 'c' + j, v: [1, 2, 3, 4, 5, 10, 20, 30][rnd(8)], s: 'SHDC'[rnd(4)] }));
  const T = [1 + rnd(m.targetMax || 999)]; if (m.targets) T.push(1 + rnd(999));
  for (const ops of [1, 2, 4]) {
    const t0 = Date.now(), b = C.best(c, T, 'S', m, ops); if (ops === 1) slow = Math.max(slow, Date.now() - t0); if (!b) continue;
    const e = C.evaluate(b.tree, c, m); assert.equal(C.finalCheck(e, m, T), null); assert.equal(e.value, b.value); n++;
  }
}
// two decks, fewer 1s and 2s, and every hand is 2 big and 3 small
{
  const G = require('../game/engine'), count = v => cfg.small.concat(cfg.big).find(x => x[0] === v)[1] * cfg.suits.length;
  assert.deepEqual([1, 2, 3, 4, 5, 10, 20, 30].map(count), [4, 8, 12, 12, 12, 8, 4, 4]); assert.equal(C.evaluate(J(0, 1), cards('20♠ 5♥'), {}).value, 205);
  for (const mode of ['points', 'betting']) for (const id of cfg.mystery.filter(m => (!m.only || m.only === mode) && !m.mods.auction).map(m => m.id)) for (const k of [2, 6, 12]) for (let i = 0; i < 5; i++) {
    const g = G.newGame(Array.from({ length: k }, (_, j) => ({ id: 'p' + j, name: 'P' + j, bot: true })), { mode, mystery: Array(6).fill(id) }); const bigs = p => G.holding(g, p).filter(G.isBig).length;
    if (mode === 'betting') { for (const p of g.players) { assert.deepEqual([p.hand.length, bigs(p)], [3, 1]); G.choose(g, p, true); } }
    G.afterIntro(g); while (g.phase === 'bet') G.bet(g, G.byId(g, g.turn), 'check'); while (g.phase === 'callit') G.back(g, G.byId(g, g.turn), null); if (g.lateDue) G.dealLate(g);
    for (const p of g.players) { assert.deepEqual([G.holding(g, p).length, bigs(p)], [5, 2], id); n++; }
    const ids = g.players.flatMap(p => p.hand.map(c => c.id)); assert.equal(new Set(ids).size, mode === 'points' ? g.players[0].hand.length : ids.length, 'the same cards in points mode, all different in betting');
  }
}
console.log('rules: ' + n + ' checks passed; slowest bot solve ' + slow + ' ms');
