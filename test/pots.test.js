// Side pots: you can only win from each player what you put in yourself.
'use strict';
const assert = require('assert'), G = require('../game/engine');
function table(paid, dist, o) {            // paid per player, distance per player (null = no answer, 'f' = folded)
  o = o || {}; const g = G.newGame(paid.map((_, i) => ({ id: 'p' + i, name: 'P' + i })), { mode: 'betting', mystery: ['quick', 'max3', 'mix', 'slide', 'pass', 'shared'] });
  g.round = o.round || 1; g.phase = 'solve'; g.carry = 0; g.pot = (o.carry || 0) + paid.reduce((a, b) => a + b, 0);
  g.players.forEach((p, i) => { p.chips = 0; p.paid = paid[i]; p.folded = dist[i] === 'f'; p.sub = typeof dist[i] === 'number' ? { tree: { n: [p.hand[0].id] }, value: 1, text: '1', used: [p.hand[0]], last: p.hand[0].id, key: [dist[i], 1, 0, 0] } : null; });
  G.endSolve(g); return { chips: g.players.map(p => p.chips), carry: g.carry, notes: g.result.notes };
}
const is = (r, chips, carry) => { assert.deepEqual(r.chips, chips, JSON.stringify(r)); assert.equal(r.carry, carry || 0); n++; }; let n = 0;
is(table([4, 4, 4], [0, 1, 2]), [12, 0, 0]);
is(table([1, 5, 5], [0, 1, 2]), [3, 8, 0]);                 // short stack wins only the main pot
is(table([1, 5, 5], [2, 0, 1]), [0, 11, 0]);                // best answer had the most in: takes the lot
is(table([1, 3, 5], [0, 1, 2]), [3, 4, 2]);                 // two side pots, last 2 chips unmatched
is(table([1, 5, 5], [0, 'f', 2]), [3, 0, 8]);               // folded chips stay in, won by whoever matched them
is(table([1, 5, 5], [0, 3, 3]), [3, 4, 4]);                 // side pot split
is(table([2, 2, 2], [null, null, null]), [0, 0, 0], 6);     // nobody answers: carries over
is(table([1, 5, 5], [0, null, null]), [3, 0, 0], 8);
is(table([1, 5, 5], [0, 1, 2], { carry: 7 }), [10, 8, 0]);  // carried chips belong to the main pot
is(table([2, 2, 3], [0, 0, 1]), [3, 3, 1]);
is(table([1, 1, 1], [0, 0, 5]), [1, 1, 0], 1);              // odd chip carries
assert.equal(table([1, 1, 1], [0, 0, 5], { round: 6 }).chips.reduce((a, b) => a + b), 3); n++;
console.log('pots: ' + n + ' checks passed');
