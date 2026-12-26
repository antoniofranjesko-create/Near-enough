// Bots play whole games. Chips must always add up, and every mystery card must come up.
'use strict';
const assert = require('assert'), G = require('../game/engine'), B = require('../game/bots'), C = require('../game/core');
const games = +process.argv[2] || 150, seen = {}, decided = {}, acts = {}; let rounds = 0, folds = 0, ins = 0, foldWins = 0;
const rnd = n => Math.floor(Math.random() * n), total = g => g.players.reduce((s, p) => s + p.chips, 0) + g.pot + g.carry;
for (let i = 0; i < games; i++) {
  const n = 2 + i % 11, mode = i % 2 ? 'betting' : 'points', g = G.newGame(Array.from({ length: n }, (_, k) => ({ id: 'p' + k, name: 'P' + k, bot: true })), { mode, maxBet: G.cfg.maxBets[(i >> 1) % 4], rounds: 3 + i % 10 });
  g.players.forEach((p, k) => { p.sharp = k % 2; if (i % 6 === 3) p.chips = rnd(4); });
  const start = total(g) - g.bank; let guard = 0;
  const check = where => {
    const backed = g.phase === 'callit' || ['pass', 'solve', 'bet', 'bet2'].includes(g.phase) ? g.players.filter(p => p.backed).length : 0;
    assert.equal(total(g) + backed - g.bank, start, where + ' chips ' + g.mystery.id);
    assert(g.players.every(p => p.chips >= 0));
    if (mode === 'points') { const h = p => p.hand.filter(c => !c.id.includes('x')).map(c => c.id + c.v + c.s).join(); assert(g.players.every(p => h(p) === h(g.players[0]))); return; }   // the same cards for everyone
    const ids = g.players.flatMap(p => p.hand.map(c => c.id)).concat(g.shared ? g.shared.id : []); assert.equal(new Set(ids).size, ids.length);
  };
  while (g.phase !== 'over') {
    assert(++guard < 2000, 'stuck in ' + g.phase + ' ' + g.mystery.id); check(g.phase);
    const p = g.turn && G.byId(g, g.turn);
    if (p) assert(!(g.phase.startsWith('bet') && p.folded));
    if (Math.random() < 0.03 && g.phase !== 'reveal') { G.timeUp(g); continue; }
    if (g.phase === 'intro') { seen[g.mystery.id] = (seen[g.mystery.id] || 0) + 1; if (g.big) for (const q of g.players) G.choose(g, q, B.choose(g, q)); G.afterIntro(g); }
    else if (g.phase === 'bet' || g.phase === 'bet2') { const a = B.bet(g, p); acts[a.what] = (acts[a.what] || 0) + 1; if (Math.random() < 0.05 && G.raiseMax(g, p) > g.toMatch) { a.what = 'raise'; a.to = G.raiseMax(g, p); } assert.equal(G.bet(g, p, a.what, a.to), null); assert(!g.maxBet || p.put <= g.maxBet); }
    else if (g.phase === 'auction') assert.equal(G.bid(g, p, B.bid(g, p)), null);
    else if (g.phase === 'callit') assert.equal(G.back(g, p, B.back(g, p)), null);
    else if (g.phase === 'pass') { for (const q of G.live(g)) if (g.phase === 'pass') G.choosePass(g, q, B.spare(g, q).id); }
    else if (g.phase === 'claim') { for (const q of g.players) if (g.phase === 'claim') assert.equal(G.claim(g, q, B.claim(g, q)), null); }
    else if (g.phase === 'solve') {
      if (g.lateDue) G.dealLate(g);
      for (const q of G.live(g)) assert.equal(G.holding(g, q).length, G.cfg.firstDeal + G.cfg.secondDeal, g.mystery.id);
      for (const q of G.solvers(g)) B.solve(g, q); G.endSolve(g);
    } else if (g.phase === 'reveal') {
      rounds++; folds += g.players.filter(q => q.folded).length; ins += n;
      if (g.result.type === 'fold') foldWins++; else { const d = g.mystery.id === 'auction' ? 'auction' : g.result.decided; decided[d] = (decided[d] || 0) + 1; }
      check('reveal'); assert(!g.mystery.only || g.mystery.only === mode); assert(g.players.every(q => q.points >= 0)); assert(!(g.mystery.later && g.round < 3)); if (mode === 'points') assert.equal(g.result.type, 'points'); G.next(g);
    }
  }
  assert.equal(g.records.length, g.rounds); assert(g.champions.length); assert.equal(g.carry, 0);
}
assert.equal(Object.keys(seen).length, G.cfg.mystery.filter(m => !m.off && m.only !== 'solo').length);
console.log('games: ' + games + ' finished, ' + rounds + ' rounds, 2 to 12 players, all ' + Object.keys(seen).length + ' mystery cards seen, chips always add up');
console.log('  bots fold ' + Math.round(100 * folds / ins) + '% of hands; ' + Math.round(100 * foldWins / rounds) + '% of rounds end by folding', acts, decided);
