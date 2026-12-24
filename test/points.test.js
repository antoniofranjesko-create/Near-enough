// Points mode: 5, 3, 2, 1, then every mystery card that changes the scoring.
'use strict';
const assert = require('assert'), G = require('../game/engine'); let n = 0;
// answers: [distance, cards] or null; o.combo gives player 0 a flush; o.claims; o.before = points so far
function round(id, answers, o) {
  o = o || {}; const g = G.newGame(answers.map((_, i) => ({ id: 'p' + i, name: 'P' + i })), { mode: 'points', mystery: [id, 'max3', 'max3', 'max3', 'max3', id] });
  g.round = o.round || 1; g.mystery = G.cfg.mystery.find(m => m.id === id); g.phase = 'solve'; g.targets = [100]; g.lateDue = false;
  g.players.forEach((p, i) => { p.points = o.before ? o.before[i] : 0; const a = answers[i], used = [1, 2, 3].map((v, k) => ({ id: 'x' + k, v: 5, s: o.combo && i === 0 ? 'S' : 'SHD'[k] })); p.hand = used;
    p.sub = a ? { tree: { n: ['x0'] }, value: 100 - a[0], text: String(100 - a[0]), used, last: 'x0', key: [a[0], a[1], 0, 0] } : null; });
  G.endSolve(g); if (g.phase === 'claim') g.players.forEach((p, i) => G.claim(g, p, !!(o.claims && o.claims[i])));
  assert.equal(g.phase, 'reveal'); assert.equal(g.pot, 0); return g.players.map(p => p.points);
}
const is = (got, want) => { assert.deepEqual(got, want); n++; };
is(round('max3', [[9, 3], [0, 3], [4, 3], [20, 3], [30, 3], [40, 3]]), [2, 5, 3, 1, 0, 0]);
is(round('max3', [[4, 3], [4, 2]]), [3, 5]);
is(round('max3', [[4, 3], [4, 3], [9, 3]]), [5, 5, 2]);              // tie: both score, next place is skipped
is(round('max3', [null, [4, 3], null]), [0, 5, 0]);
is(round('max3', [null, null]), [0, 0]);
is(round('max3', [[1, 3], [2, 3]], { round: 6 }), [10, 6]);          // last round counts double
is(round('double', [[1, 3], [2, 3]]), [10, 6]);
is(round('double', [[1, 3], [2, 3]], { round: 6 }), [20, 12]);
is(round('bullseye', [[0, 3], [0, 4], [2, 3]]), [8, 6, 2]);
is(round('allin', [[1, 3], [2, 3], [3, 3]]), [8, 0, 0]);
is(round('flush', [[9, 3], [1, 3]], { combo: true }), [5, 5]);
is(round('back', [[1, 3], [2, 3], [3, 3]], { claims: [1, 1, 0] }), [8, 1, 2]);
is(round('back', [[1, 3], null], { claims: [0, 1] }), [5, 0]);       // never below zero
is(round('back', [[1, 3], null], { claims: [0, 1], before: [0, 9] }), [5, 7]);
is(round('pickpocket', [[1, 3], [2, 3], [3, 3]], { before: [0, 4, 9] }), [7, 7, 9]);
is(round('pickpocket', [[1, 3], [2, 3], [3, 3]], { before: [20, 4, 9] }), [27, 7, 9]);
is(round('pickpocket', [[1, 3], null], { before: [3, 1] }), [9, 0]);
is(round('underdog', [[1, 3], [2, 3], [3, 3]], { before: [9, 4, 4] }), [14, 10, 8]);
is(round('underdog', [[1, 3], [2, 3]], { before: [4, 4] }), [9, 7]); // nobody is last when all are level
for (let i = 0; i < 300; i++) for (const mode of ['points', 'betting']) for (const k of [2, 4]) {
  const d = G.mysteryDeck(mode, k); assert(d.every(m => !m.only || m.only === mode)); assert(!d[0].later && !d[1].later); assert(k > 2 || !d.some(m => m.id === 'callit')); n++;
}
// computer players must cope with every rule: typical miss across 200 answers
{
  const B = require('../game/bots');
  for (const m of G.cfg.mystery.filter(m => m.only !== 'betting' && !m.mods.step)) {
    const d = [];
    for (let i = 0; i < 50; i++) { const g = G.newGame([1, 2, 3, 4].map(n => ({ id: 'p' + n, name: 'P' + n, bot: true })), { mode: 'points', mystery: Array(6).fill(m.id) }); G.afterIntro(g); if (g.lateDue) G.dealLate(g); for (const p of g.players) { B.solve(g, p); d.push(p.sub ? p.sub.key[0] : 999); } }
    d.sort((a, b) => a - b); n++; assert(d[100] <= 40, 'bots typically miss by ' + d[100] + ' in ' + m.name);
  }
}
console.log('points: ' + n + ' checks passed; ' + G.mysteryDeck('points', 4).length + ' mystery cards in points mode, ' + G.mysteryDeck('betting', 4).length + ' in betting');
