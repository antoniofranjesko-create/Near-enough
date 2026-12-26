// NEAR ENOUGH: computer players. They only ever look at their own cards and public information.
'use strict';
const C = require('./core'), G = require('./engine');
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffled = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function unseen(g, known) {
  const left = G.cardList(g.players.length);
  for (const c of known) { const i = left.findIndex(x => x.v === c.v && x.s === c.s); if (i >= 0) left.splice(i, 1); }
  return left;
}
// How many steps a player can see. Plain cards in a row are free; a sum, or a result in a row, is a step.
// A row does the work of two sums, so without rows they look two further.
const sums = (g, n) => n + (G.mods(g).noJoin ? 2 : G.mods(g).minCards === 5 ? 1 : 0);   // using all 5 cards takes one more too
// what a player who sees a join and one sum would make of these cards
const look = (g, cards) => C.best(cards, g.targets, g.suit, G.mods(g), sums(g, 1));
const BIG = G.cfg.dealOrder.filter(x => x === 'big').length, SMALL = G.cfg.dealOrder.length - BIG;
const worst = [9999, 0, 0, 0];
// chance of beating one other player, by dealing out possible endings
function strength(g, p, samples) {
  const have = G.holding(g, p), pool = unseen(g, have), got = have.filter(G.isBig).length, nb = Math.max(0, BIG - got), ns = Math.max(0, SMALL - have.length + got); let win = 0; const dist = [];
  for (let i = 0; i < samples; i++) {
    const d = shuffled(pool).map((c, j) => ({ ...c, id: 'x' + j })), big = d.filter(G.isBig), small = d.filter(c => !G.isBig(c));
    const mine = p.sub && (g.phase === 'bet2' || g.phase === 'claim') ? p.sub : look(g, have.concat(big.slice(0, nb), small.slice(0, ns))), theirs = look(g, big.slice(nb, nb + BIG).concat(small.slice(ns, ns + SMALL)));
    const a = mine ? mine.key : worst, b = theirs ? theirs.key : worst, c = C.cmp(a, b);
    win += c < 0 ? 1 : c === 0 ? 0.5 : 0; dist.push(a[0]);
  }
  return { win: win / samples, dist: dist.sort((x, y) => x - y) };
}
// Chance of beating everyone still in, from the chance of beating one of them.
const field = (g, s) => Math.pow(s, Math.max(1, (G.live(g).length - 1) * 0.8));
function choose(g, p) {                 // pay the big blind?
  if (!p.chips) return true;
  const n = g.players.length, f = Math.pow(strength(g, p, 24).win, Math.max(1, (n - 1) * 0.55));
  return f > 0.24 || Math.random() < 0.12;
}
function bet(g, p) {
  const o = G.betOptions(g, p), owe = Math.min(p.chips, Math.max(0, g.toMatch - p.put));
  const s = g.phase === 'bet2' && !p.sub ? 0 : strength(g, p, 24).win, f = field(g, s), bluff = Math.random() < 0.08;
  if (o.includes('raise') && !p.raised && (f > 0.42 && Math.random() < 0.8 || bluff)) {
    const max = G.raiseMax(g, p), size = bluff ? 1 + rnd(3) : Math.max(1, Math.round(g.pot * (0.15 + 0.5 * Math.random()) * Math.min(1, f + 0.2)));
    return { what: 'raise', to: Math.min(max, g.toMatch + size) };
  }
  if (!owe) return { what: 'check' };
  return { what: f > owe / (g.pot + owe) * 0.95 || Math.random() < 0.08 && owe <= 2 ? 'call' : 'fold' };
}
function bid(g, p) {
  const d = strength(g, p, 30).dist, ok = d[Math.floor(d.length * 0.6)], max = G.bidMax(g);
  if (ok > max) return null;
  const v = Math.min(max, Math.max(ok, Math.round(max * (g.bid ? 0.7 : 0.06))));
  return v >= ok ? v : null;
}
function back(g, p) {
  if (Math.random() < 0.45) return null;
  const o = G.live(g).filter(q => q !== p); if (!o.length) return null;
  const top = Math.max(...o.map(q => q.put)); return pick(o.filter(q => q.put === top)).id;
}
// the card this hand misses least
function spare(g, p) {
  let bestCard = null, bestKey = null;
  for (const c of p.hand) { const r = look(g, p.hand.filter(x => x !== c)), k = r ? r.key : worst; if (!bestKey || C.cmp(k, bestKey) < 0) { bestKey = k; bestCard = c; } }
  return bestCard;
}
// Bots differ: some only see one sum, some see two. They all miss things.
function solve(g, p) {
  const cards = G.holding(g, p); let r = C.best(cards, g.targets, g.suit, G.mods(g), sums(g, p.sharp ? 2 : 1));
  if (r && Math.random() < 0.35) {
    const blind = cards.filter(c => c !== pick(r.used)), b = C.best(blind, g.targets, g.suit, G.mods(g), sums(g, 1));
    if (b) r = b;
  }
  if (r) G.submit(g, p, r.tree);
}
function rival(g, p) {
  const at = n => { const r = C.best(G.holding(g, p), g.targets, g.suit, G.mods(g), sums(g, n)); return !r ? 0 : [1, 0.5, 0][Math.sign(C.cmp(p.sub.key.slice(0, 2), r.key.slice(0, 2)) * -1) + 1]; };   // level: whoever was quicker
  return 0.1 + 0.4 * at(1) + 0.4 * at(2);
}
// Chance of at most top - 1 rivals doing better. Worth saying yes above lose / (win + lose), about 40%.
// In points mode everyone has the same cards, so the question is how often a rival finds something better.
function claim(g, p) {
  if (!p.sub) return false;
  const { top } = G.mods(g).claim, n = g.players.length - 1, lose = g.mode === 'points' ? rival(g, p) : 1 - strength(g, p, 30).win; let c = 1, sum = 0;
  for (let k = 0; k < top; k++) { sum += c * Math.pow(lose, k) * Math.pow(1 - lose, n - k); c = c * (n - k) / (k + 1); }
  return sum > 0.45;
}
module.exports = { claim, choose, bet, bid, back, spare, solve };
