// Points mode: the points for each table size, then every mystery card that changes the scoring.
'use strict';
const assert = require('assert'), G = require('../game/engine'), C = require('../game/core'); let n = 0;
// answers: [distance, cards] or null; o.combo gives player 0 a flush; o.claims; o.before = points so far
function round(id, answers, o) {
  o = o || {}; const g = G.newGame(answers.map((_, i) => ({ id: 'p' + i, name: 'P' + i })), { mode: 'points', mystery: [id, 'max3', 'max3', 'max3', 'max3', id] });
  g.round = o.round || 1; g.mystery = G.scaled(G.cfg.mystery.find(m => m.id === id), g.players.length); g.phase = 'solve'; g.targets = [100]; g.lateDue = false;
  g.players.forEach((p, i) => { p.points = o.before ? o.before[i] : 0; const a = answers[i], used = [1, 2, 3].map((v, k) => ({ id: 'x' + k, v: 5, s: o.combo && i === 0 ? 'S' : 'SHD'[k] })); p.hand = used;
    p.sub = a ? { tree: { n: ['x0'] }, value: 100 - a[0], text: String(100 - a[0]), used, last: 'x0', key: [a[0], a[1], 0, 0] } : null; });
  G.endSolve(g); if (g.phase === 'claim') g.players.forEach((p, i) => G.claim(g, p, !!(o.claims && o.claims[i])));
  assert.equal(g.phase, 'reveal'); assert.equal(g.pot, 0); return g.players.map(p => p.points);
}
const is = (got, want) => { assert.deepEqual(got, want); n++; };
// every table size: closest is worth most, each place less than the one before, about two thirds score, last never does
for (let k = G.cfg.minPlayers; k <= G.cfg.maxPlayers; k++) {
  const p = G.pointsFor(k); assert(p.length < k && p.length >= Math.floor(k / 2) && p.every((x, i) => x > 0 && (!i || x < p[i - 1])), k + ' players'); if (k > 2) assert(p[0] >= G.pointsFor(k - 1)[0]); n++;
  is(round('max3', Array.from({ length: k }, (_, i) => [i, 3])), Array.from({ length: k }, (_, i) => p[i] || 0));
}
is(round('max3', [[9, 3], [0, 3], [4, 3], [20, 3], [30, 3], [40, 3]]), [2, 6, 4, 1, 0, 0]);
is(round('max3', [[4, 3], [4, 2]]), [0, 3]);
is(round('max3', [[4, 3], [4, 3], [9, 3]]), [4, 4, 0]);              // tie: both score, next place is skipped
is(round('max3', [null, [4, 3], null]), [0, 4, 0]);
is(round('max3', [null, null]), [0, 0]);
is(round('max3', [[1, 3], [2, 3], [3, 3]], { round: 6 }), [8, 4, 0]);          // last round counts double
is(round('double', [[1, 3], [2, 3], [3, 3]]), [8, 4, 0]);
is(round('bullseye', [[0, 3], [0, 4], [2, 3]]), [7, 5, 0]);
is(round('allin', [[1, 3], [2, 3], [3, 3]]), [8, 0, 0]);
is(round('back', [[1, 3], [2, 3], [3, 3]], { claims: [1, 1, 0] }), [6, 1, 0]);
is(round('back', [[1, 3], null], { claims: [0, 1] }), [3, 0]);       // never below zero
is(round('back', [[1, 3], null], { claims: [0, 1], before: [0, 9] }), [3, 8]);
{ const a = Array.from({ length: 12 }, (_, i) => [i, 3]), yes = a.map((_, i) => i === 3 || i === 4), b = a.map(() => 20); is(round('back', a, { claims: yes, before: b }), [30, 28, 26, 30, 21, 23, 22, 21, 20, 20, 20, 20]); }   // 12 players: top 4 is right (+5), 5th is wrong (-3)
is(round('pickpocket', [[1, 3], [2, 3], [3, 3]], { before: [0, 4, 9] }), [6, 6, 7]);
is(round('pickpocket', [[1, 3], [2, 3], [3, 3]], { before: [20, 4, 9] }), [26, 6, 7]);
is(round('pickpocket', [[1, 3], null], { before: [3, 1] }), [7, 0]);
is(round('underdog', [[1, 3], [2, 3], [3, 3], [4, 3]], { before: [9, 4, 4, 6] }), [14, 10, 6, 6]);   // bottom half of 4
is(round('underdog', [[1, 3], [2, 3], [3, 3]], { before: [4, 0, 9] }), [8, 4, 9]);                 // only last place of 3
is(round('underdog', [[1, 3], [2, 3]], { before: [4, 4] }), [7, 4]); // nobody is last when all are level
// a number that was never submitted counts when time runs out, but never replaces a submitted one or breaks the round's rule
for (const mode of ['points', 'betting']) {
  const g = G.newGame(['a', 'b', 'c', 'd'].map(id => ({ id, name: id })), { mode, mystery: Array(6).fill('max3') }); if (mode === 'points') G.afterIntro(g); else for (let i = 0; i < 60 && g.phase !== 'solve'; i++) G.timeUp(g);
  for (const p of g.players) p.folded = false; if (g.phase !== 'solve') { g.phase = 'solve'; for (const p of g.players) while (p.hand.length < 5) G.dealLate(g) || p.hand.push({ ...p.hand[0], id: 900 + p.hand.length + p.id.charCodeAt(0) * 10 }); }
  const [a, b, c, d] = g.players, one = p => ({ n: [p.hand[0].id] }), all = p => ({ n: p.hand.slice(0, 5).map(x => x.id) });
  G.setDraft(g, a, one(a)); G.setDraft(g, b, one(b)); assert(!G.submit(g, b, { n: [b.hand[1].id] })); G.setDraft(g, c, all(c)); G.endSolve(g);
  assert(a.sub.auto && a.sub.value === a.hand[0].v); assert(!b.sub.auto && b.sub.value === b.hand[1].v); assert(!c.sub && !d.sub); n += 4;
}
// the same 5 cards for everyone, and the target can always be hit exactly, with every mystery card
for (let i = 0; i < 400; i++) {
  const g = G.newGame(['a', 'b', 'c'].map(id => ({ id, name: id })), { mode: 'points', rounds: 12 }); assert.equal(g.rounds, 12);
  g.mystery = g.mysteryDeck[i % g.mysteryDeck.length]; g.mysteryDeck = Array(13).fill(g.mystery); g.phase = 'reveal'; G.next(g); G.afterIntro(g); if (g.lateDue) { assert(g.players.every(p => p.hand.length === 4)); G.dealLate(g); }
  const [a, b] = g.players, m = G.mods(g), r = C.best(a.hand, g.targets, null, m); assert(a.hand.length === 5 && r.key[0] === 0 && r.used.length > 2, g.mystery.id); assert.deepEqual(a.hand, b.hand); if (g.mystery.id === 'max3') assert(g.targets[0] <= 200); n++;
}
// ties go to fewer cards, then the quicker answer; sending the same answer again keeps its time, a number that was never submitted counts as slowest
{ const g = G.newGame(['a', 'b', 'c'].map(id => ({ id, name: id })), { mode: 'points', mystery: Array(6).fill('quick') }); G.afterIntro(g); const [a, b, c] = g.players, t = C.best(a.hand, g.targets, null, {}).tree, one = { n: [a.hand[0].id] };
  g.solveStart = Date.now() - 9000; G.submit(g, b, t); g.solveStart = Date.now() - 12000; G.submit(g, a, t); G.submit(g, b, t); G.setDraft(g, c, t); G.endSolve(g);
  assert.deepEqual(g.result.rows.map(r => [r.id, r.place]), [['b', 1], ['a', 2], ['c', 3]]); assert(/quicker/.test(g.result.decided)); assert(g.result.rows[0].secs === 9 && g.result.rows[2].secs === undefined); n += 3; }
// lifelines: once each per game, the same extra card for whoever takes one, points mode only
{ const g = G.newGame(['a', 'b', 'c'].map(id => ({ id, name: id })), { mode: 'points', mystery: Array(6).fill('max3') }), [a, b] = g.players; assert(G.lifeline(g, a, 'big')); G.afterIntro(g);
  assert(!G.lifeline(g, a, 'big') && !G.lifeline(g, b, 'big') && !G.lifeline(g, a, 'small')); assert(a.hand.length === 7 && b.hand.length === 6 && a.hand[5].v >= 10 && a.hand[6].v < 10); assert.deepEqual(a.hand[5], b.hand[5]); assert(G.lifeline(g, a, 'big')); assert(G.lifeline(g, a, 'peek', 'a') && !G.lifeline(g, a, 'peek', 'b') && a.peek.id === 'b');
  assert(!G.submit(g, a, { n: [a.hand[5].id] })); G.endSolve(g); assert(g.result.rows.find(r => r.id === 'a').lines.length === 3); G.next(g); G.afterIntro(g); assert(a.hand.length === 5 && !a.peek && G.lifeline(g, a, 'small') && !G.lifeline(g, a, 'hint')); n += 8;
  const h = G.newGame(['a', 'b'].map(id => ({ id, name: id })), { mode: 'betting', mystery: Array(6).fill('max3') }); for (let i = 0; i < 40 && h.phase !== 'solve'; i++) G.timeUp(h); assert(G.lifeline(h, h.players[0], 'hint')); n++; }
for (const [ask, want] of [[undefined, 6], [3, 3], [12, 12], [99, 12], ['x', 6], [1, 3]]) { assert.equal(G.newGame([{ id: 'a' }, { id: 'b' }], { rounds: ask }).rounds, want); n++; }
// the big deck is doubled when it would run out, and nobody's cards ever repeat
for (const [k, want] of [[2, 64], [8, 64], [9, 80], [12, 80]]) { assert.equal(G.cardList(k).length, want); n++; }
for (const m of G.cfg.mystery) for (const k of [2, 4, 12]) { assert(!/[{}]|undefined|NaN/.test(G.scaled(m, k).rule), m.id); n++; }
for (let i = 0; i < 300; i++) for (const mode of ['points', 'betting']) for (const k of [2, 4, 12]) {
  const d = G.mysteryDeck(mode, k); assert(d.length >= 12 && d.every(m => !m.off && (!m.only || m.only === mode))); assert(!d[0].later && !d[1].later); assert(k > 2 || !d.some(m => m.id === 'callit')); n++;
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
