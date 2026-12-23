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
// brackets
const h = cards('2♠ 3♠ 4♠ 5♠');
for (const [t, want] of [[O('*', O('+', J(0), J(1)), J(2)), '(2 + 3) × 4'], [O('+', J(0), O('*', J(1), J(2))), '2 + 3 × 4'], [O('-', J(3), O('-', J(2), J(1))), '5 − (4 − 3)'], [O('+', O('-', J(3), J(1)), J(0)), '5 − 3 + 2']]) { assert.equal(C.text(t, h), want); n++; }
// solver table in the spec
for (const [t, hand, k] of [[822, '10♠ 4♦ 3♥ 2♠ 2♦ 3♦', [0, 4, 0, -2]], [822, '4♣ 2♣ 1♦ 1♦ 1♥ 5♣', [0, 4, 0, 0]], [822, '3♣ 4♠ 2♥ 4♥ 4♥ 3♦', [2, 5, -2, -1]], [822, '1♥ 2♦ 5♣ 5♠ 10♥ 10♣', [2, 5, 0, -1]], [41, '2♠ 5♦ 3♦ 1♠ 1♣ 4♠', [0, 2, 0, -2]]]) {
  const c = cards(hand), t0 = Date.now(), b = C.best(c, [t], 'S', {}), e = C.evaluate(b.tree, c, {});
  assert.deepEqual(b.key.map(x => x + 0), k); assert.equal(e.value, b.value); n++;
  console.log('  ' + t + '  ' + C.text(b.tree, c) + ' = ' + b.value + '  (' + (Date.now() - t0) + ' ms)');
}
// solver answers always pass the referee, under every rule set
const cfg = require('../game/config'), rnd = k => Math.floor(Math.random() * k);
let slow = 0;
for (let i = 0; i < 400; i++) {
  const m = cfg.mystery[rnd(cfg.mystery.length)].mods, c = Array.from({ length: 6 }, (_, j) => ({ id: 'c' + j, v: [1, 2, 3, 4, 5, 10][rnd(6)], s: 'SHDC'[rnd(4)] }));
  const T = [1 + rnd(m.targetMax || 999)]; if (m.targets) T.push(1 + rnd(999));
  for (const ops of [1, 2, 4]) {
    const t0 = Date.now(), b = C.best(c, T, 'S', m, ops); if (ops === 1) slow = Math.max(slow, Date.now() - t0); if (!b) continue;
    const e = C.evaluate(b.tree, c, m); assert.equal(C.finalCheck(e, m, T), null); assert.equal(e.value, b.value); n++;
  }
}
console.log('rules: ' + n + ' checks passed; slowest bot solve ' + slow + ' ms');
