// NEAR ENOUGH: computer players. They only ever look at their own cards and public information.
'use strict';
const C = require('./core'), G = require('./engine');
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffled = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ALL = []; for (const [v, k] of G.cfg.small.concat(G.cfg.big)) for (const s of G.cfg.suits) for (let i = 0; i < k; i++) ALL.push({ v, s });
function unseen(known) {
  const left = ALL.slice();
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
  const have = G.holding(g, p), pool = unseen(have), got = have.filter(G.isBig).length, nb = Math.max(0, BIG - got), ns = Math.max(0, SMALL - have.length + got); let win = 0; const dist = [];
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
const improves = (g, p, give, get) => { const a = look(g, p.hand), b = look(g, p.hand.map(c => c === give ? get : c)); return b && (!a || C.cmp(b.key, a.key) < 0); };
function market(g, p) {            // one small move at a time
  const mine = g.offers.find(o => o.from === p.id);
  if (mine) { const r = mine.replies.find(r => improves(g, p, mine.card, r.card)); if (r) { G.accept(g, p, r.from); return true; } }
  const s = spare(g, p);
  for (const o of g.offers) if (o.from !== p.id && !o.replies.some(r => r.from === p.id) && s && improves(g, p, s, o.card)) { G.reply(g, p, o.from, s.id); return true; }
  if (!mine && s && Math.random() < 0.6) { G.offer(g, p, s.id); return true; }
  return false;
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
function claim(g, p) { return !!p.sub && field(g, strength(g, p, 30).win) > 0.42; }   // worth it above 40%
module.exports = { claim, choose, bet, bid, back, spare, market, solve };
