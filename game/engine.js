// NEAR ENOUGH: the round, step by step. No timers here; the server calls in when time is up.
'use strict';
const crypto = require('crypto');
const cfg = require('./config');
const C = require('./core');

const rint = n => crypto.randomInt(n);
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rint(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function freshDeck() {
  const d = [];
  for (const [v, copies] of cfg.values) for (const s of cfg.suits) for (let k = 0; k < copies; k++) d.push({ v, s });
  shuffle(d); d.forEach((c, i) => { c.id = 'c' + i; });   // ids are given after the shuffle, so they say nothing about the card
  return d;
}
const cap = s => s[0].toUpperCase() + s.slice(1);
const chips = n => n + (n === 1 ? ' chip' : ' chips');

function newGame(seats, opts) {
  const g = {
    players: seats.map(s => ({ id: s.id, name: s.name, bot: !!s.bot, chips: cfg.startingChips, hand: [], folded: false, put: 0 })),
    round: 0, rounds: cfg.rounds, dealer: rint(seats.length), carry: 0, pot: 0, bank: 0,
    mysteryDeck: (opts && opts.mystery) ? opts.mystery.map(id => cfg.mystery.find(m => m.id === id)) : shuffle(cfg.mystery.slice()),
    feed: [], records: [], phase: 'new', result: null,
  };
  g.dealer = (g.dealer + g.players.length - 1) % g.players.length;
  startRound(g); return g;
}
const N = g => g.players.length;
const live = g => g.players.filter(p => !p.folded);
const byId = (g, id) => g.players.find(p => p.id === id);
const seat = (g, p) => g.players.indexOf(p);
const mods = g => g.mystery.mods;
const say = (g, t) => { g.feed.push(t); if (g.feed.length > 60) g.feed.shift(); };
// seats in order, starting to the dealer's left
const order = g => g.players.map((_, i) => g.players[(g.dealer + 1 + i) % N(g)]);
// every card a player may use, the shared card included
const holding = (g, p) => g.shared ? p.hand.concat(g.shared) : p.hand;
const deal = (g, p, n) => { for (let i = 0; i < n; i++) p.hand.push(g.deck.pop()); };

function startRound(g) {
  g.round++; g.dealer = (g.dealer + 1) % N(g);
  g.deck = freshDeck(); g.mystery = g.mysteryDeck[(g.round - 1) % g.mysteryDeck.length];
  g.shared = null; g.result = null; g.bid = null; g.offers = []; g.turn = null; g.secondDone = false;
  g.pot = g.carry; g.carry = 0;
  const m = mods(g);
  g.rec = { round: g.round, mystery: g.mystery.name, bets: [], submissions: [] };
  for (const p of g.players) {
    Object.assign(p, { hand: [], folded: false, put: 0, acted: false, sub: null, done: false, passId: null, backed: undefined, passedBid: false });
    const b = Math.min(p.chips, g.mystery.blind); p.chips -= b; g.pot += b;
    deal(g, p, cfg.firstDeal);
  }
  const max = m.targetMax || cfg.targetMax, T = [cfg.targetMin + rint(max - cfg.targetMin + 1)];
  while (T.length < (m.targets || 1)) { const t = cfg.targetMin + rint(max - cfg.targetMin + 1); if (!T.includes(t)) T.push(t); }
  g.targets = T; g.suit = cfg.suits[rint(4)];
  g.rec.targets = T; g.rec.suit = g.suit;
  g.phase = 'intro';
  say(g, 'Round ' + g.round + ': ' + g.mystery.name + '. Everyone pays ' + chips(g.mystery.blind) + '.');
}
function afterIntro(g) {
  if (mods(g).auction) { g.phase = 'auction'; g.turn = order(g)[0].id; }
  else startBetting(g, 'bet');
}

// ---------- betting ----------
function startBetting(g, phase) {
  g.phase = phase; g.toMatch = 0; g.turn = null;
  for (const p of g.players) { p.put = 0; p.acted = false; }
  nextBettor(g, order(g)[N(g) - 1]);
}
function nextBettor(g, from) {
  if (live(g).length === 1) return endBetting(g);
  const able = live(g).filter(p => p.chips > 0);
  for (let i = 1; i <= N(g); i++) {
    const p = g.players[(seat(g, from) + i) % N(g)];
    if (p.folded || p.chips === 0) continue;
    // nobody left to answer a raise, so nothing to decide
    if (able.length === 1 && p.put >= g.toMatch) continue;
    if (!p.acted || p.put < g.toMatch) { g.turn = p.id; return; }
  }
  endBetting(g);
}
function betOptions(g, p) {
  const owe = Math.max(0, g.toMatch - p.put), o = [];
  if (owe) o.push('fold', 'call'); else o.push('check');
  if (g.toMatch < cfg.maxBet && p.chips >= owe + 1 && live(g).some(q => q !== p && q.chips > 0)) o.push('raise');
  return o;
}
function bet(g, p, what) {
  if (!['bet', 'bet2'].includes(g.phase) || g.turn !== p.id) return 'It isn’t your turn';
  if (!betOptions(g, p).includes(what)) return 'You can’t do that now';
  const pay = n => { n = Math.min(n, p.chips); p.chips -= n; p.put += n; g.pot += n; return n; };
  p.acted = true;
  if (what === 'fold') { p.folded = true; say(g, p.name + ' folds.'); }
  if (what === 'check') say(g, p.name + ' checks.');
  if (what === 'call') { const n = pay(g.toMatch - p.put); say(g, p.name + ' calls with ' + chips(n) + '.'); }
  if (what === 'raise') { const first = !g.toMatch; g.toMatch++; pay(g.toMatch - p.put); say(g, p.name + (first ? ' bets 1 chip.' : ' raises to ' + g.toMatch + '.')); }
  g.rec.bets.push({ phase: g.phase, player: p.name, bot: p.bot, action: what, put: p.put });
  nextBettor(g, p);
  return null;
}
function endBetting(g) {
  g.turn = null;
  if (live(g).length === 1) return winByFolding(g);
  if (g.phase === 'bet2') return reveal(g);
  if (mods(g).callIt) { g.phase = 'callit'; g.backN = live(g).length; return nextBacker(g, order(g)[N(g) - 1]); }
  secondDeal(g);
}
function winByFolding(g) {
  const w = live(g)[0], pot = g.pot; w.chips += pot; g.pot = 0;
  g.result = { type: 'fold', winners: [w.id], pot, rows: [], notes: [], decided: 'Everyone else folded' };
  finish(g); say(g, w.name + ' takes ' + chips(pot) + '. Everyone else folded.');
}

// ---------- auction ----------
function bidMax(g) { return g.bid ? g.bid.value - 1 : 500; }
function bid(g, p, value) {
  if (g.phase !== 'auction' || g.turn !== p.id) return 'It isn’t your turn';
  if (value === null) { p.passedBid = true; say(g, p.name + ' passes.'); }
  else {
    if (!Number.isInteger(value) || value < 0 || value > bidMax(g)) return 'Bid a whole number from 0 to ' + bidMax(g);
    g.bid = { by: p.id, value }; say(g, p.name + (value ? ' bids within ' + value + '.' : ' bids exact!'));
  }
  g.rec.bets.push({ phase: 'auction', player: p.name, bot: p.bot, action: value === null ? 'pass' : 'bid', value });
  if (g.bid && g.bid.value === 0) { secondDeal(g); return null; }
  for (let i = 1; i <= N(g); i++) {
    const q = g.players[(seat(g, p) + i) % N(g)];
    if (q.passedBid || (g.bid && g.bid.by === q.id)) continue;
    g.turn = q.id; return null;
  }
  secondDeal(g); return null;
}

// ---------- call it ----------
function nextBacker(g, from) {
  for (let i = 1; i <= N(g); i++) {
    const p = g.players[(seat(g, from) + i) % N(g)];
    if (p.backed !== undefined) continue;
    if (p.chips < 1) { p.backed = null; continue; }
    g.turn = p.id; return;
  }
  secondDeal(g);
}
function back(g, p, id) {
  if (g.phase !== 'callit' || g.turn !== p.id) return 'It isn’t your turn';
  if (id === null) { p.backed = null; say(g, p.name + ' backs nobody.'); }
  else {
    const t = byId(g, id);
    if (!t || t.folded || t === p) return 'Pick another player who is still in';
    p.backed = id; p.chips--; say(g, p.name + ' backs ' + t.name + '.');
  }
  g.rec.bets.push({ phase: 'callit', player: p.name, bot: p.bot, action: 'back', on: id && byId(g, id).name });
  nextBacker(g, p); return null;
}

// ---------- second deal and solving ----------
function secondDeal(g) {
  g.turn = null; const m = mods(g);
  const n = m.shared || m.late ? cfg.secondDeal - 1 : cfg.secondDeal;
  for (const p of live(g)) deal(g, p, n);
  if (m.shared) g.shared = g.deck.pop();
  if (m.step) { g.phase = m.step; for (const p of g.players) p.done = false; }
  else startSolve(g);
}
function choosePass(g, p, id) {
  if (g.phase !== 'pass' || p.folded) return 'Nothing to pass';
  if (!p.hand.some(c => c.id === id)) return 'You don’t hold that card';
  p.passId = id;
  if (live(g).every(q => q.passId)) finishPass(g);
  return null;
}
function finishPass(g) {
  const L = live(g);
  const out = L.map(p => { const i = p.passId ? p.hand.findIndex(c => c.id === p.passId) : rint(p.hand.length); return p.hand.splice(i, 1)[0]; });
  // play runs to the left, so the player on the right is the one before
  L.forEach((p, i) => { const to = L[(i + L.length - 1) % L.length]; to.hand.push(out[i]); to.got = out[i].id; });
  say(g, 'Everyone passed a card to the right.'); startSolve(g);
}
function offer(g, p, id) {
  if (g.phase !== 'market' || p.folded) return 'The market is closed';
  g.offers = g.offers.filter(o => o.from !== p.id);
  for (const o of g.offers) o.replies = o.replies.filter(r => r.from !== p.id || r.card.id !== id);
  if (id === null) return null;
  const c = p.hand.find(c => c.id === id); if (!c) return 'You don’t hold that card';
  g.offers.push({ from: p.id, card: c, replies: [] }); return null;
}
function reply(g, p, to, id) {
  const o = g.phase === 'market' && !p.folded && g.offers.find(o => o.from === to);
  if (!o || to === p.id) return 'That offer has gone';
  const c = p.hand.find(c => c.id === id); if (!c) return 'You don’t hold that card';
  o.replies = o.replies.filter(r => r.from !== p.id); o.replies.push({ from: p.id, card: c }); return null;
}
function accept(g, p, from) {
  const o = g.phase === 'market' && g.offers.find(o => o.from === p.id), r = o && o.replies.find(r => r.from === from);
  if (!r) return 'That trade has gone';
  const q = byId(g, from), i = p.hand.indexOf(o.card), j = q.hand.indexOf(r.card);
  if (i < 0 || j < 0) return 'That trade has gone';
  p.hand[i] = r.card; q.hand[j] = o.card;
  // anything that used a traded card is off the table
  const moved = [o.card, r.card];
  g.offers = g.offers.filter(x => !moved.includes(x.card));
  for (const x of g.offers) x.replies = x.replies.filter(y => !moved.includes(y.card));
  say(g, p.name + ' and ' + q.name + ' trade a card.'); g.rec.trades = (g.rec.trades || 0) + 1; return null;
}
const solvers = g => mods(g).auction && g.bid ? [byId(g, g.bid.by)] : live(g);
const solveSeconds = g => mods(g).solveSeconds || cfg.solveSeconds;
function startSolve(g) {
  g.phase = 'solve'; g.offers = []; g.solveStart = Date.now(); g.lateDue = !!mods(g).late;
  for (const p of g.players) { p.sub = null; p.done = false; }
}
function dealLate(g) {
  if (!g.lateDue) return; g.lateDue = false;
  for (const p of live(g)) { deal(g, p, 1); p.done = false; }
  say(g, 'The late card is here.');
}
function submit(g, p, tree) {
  if (g.phase !== 'solve' || !solvers(g).includes(p)) return 'You can’t answer now';
  if (tree === null) { p.sub = null; return null; }
  const cards = holding(g, p), e = C.evaluate(tree, cards, mods(g)), err = C.finalCheck(e, mods(g), g.targets);
  if (err) return err;
  p.sub = { tree, value: e.value, used: e.used, text: C.text(tree, cards), last: C.lastCard(tree), key: C.rankKey(e.value, e.used, g.targets, g.suit, mods(g)) };
  g.rec.submissions.push({ player: p.name, bot: p.bot, answer: p.sub.text, value: e.value, distance: p.sub.key[0], cards: e.used.length, seconds: Math.round((Date.now() - g.solveStart) / 100) / 10 });
  return null;
}
function setDone(g, p, on) { if (g.phase === 'solve' && solvers(g).includes(p) && !g.lateDue) p.done = !!on; }
function endSolve(g) {
  if (g.phase !== 'solve') return;
  if (g.lateDue) dealLate(g);
  if (mods(g).secondBet && !g.secondDone) { g.secondDone = true; say(g, 'Answers are locked. One more round of betting.'); startBetting(g, 'bet2'); }
  else reveal(g);
}

// ---------- reveal ----------
const TIER = ['Won on distance', 'Won on cards used', 'Won on combo', 'Won on target suit'];
function share(g, ids, amount) {         // equal split; odd chips carry on, or go left of the dealer in the last round
  const each = Math.floor(amount / ids.length); let odd = amount - each * ids.length;
  for (const id of ids) byId(g, id).chips += each;
  if (g.round < g.rounds) g.carry += odd;
  else for (const p of order(g)) if (odd && ids.includes(p.id)) { p.chips++; odd--; }
  return each;
}
function reveal(g) {
  const m = mods(g), notes = [];
  const inn = solvers(g), good = inn.filter(p => p.sub).sort((a, b) => C.cmp(a.sub.key, b.sub.key));
  const winners = good.filter(p => C.cmp(p.sub.key, good[0].sub.key) === 0);
  let result = { type: 'show', winners: [], decided: '', notes };
  if (m.auction && g.bid) {
    const p = inn[0], ok = p.sub && p.sub.key[0] <= g.bid.value, want = g.bid.value ? 'within ' + g.bid.value : 'exact';
    const others = g.players.filter(q => q !== p);
    result.winners = ok ? [p.id] : others.map(q => q.id);
    result.decided = ok ? p.name + ' bid ' + want + ' and made it' : p.name + ' bid ' + want + ' and missed';
    if (!ok) result.auctionFail = true;
  } else if (winners.length) {
    result.winners = winners.map(p => p.id);
    if (good.length === 1) result.decided = 'The only answer';
    else if (winners.length > 1) result.decided = 'Level on everything: split pot';
    else { const a = good[0].sub.key, b = good[1].sub.key; result.decided = TIER[a.findIndex((x, i) => x !== b[i])]; }
  } else result.decided = 'Nobody had an answer';

  // failed backers pay the pot before it is shared
  if (m.callIt) for (const p of g.players) if (p.backed) {
    const t = byId(g, p.backed);
    if (result.winners.includes(p.backed)) { p.chips += g.backN; g.bank += g.backN - 1; notes.push(p.name + ' backed ' + t.name + ' and collects ' + chips(g.backN) + '.'); }
    else { g.pot++; notes.push(p.name + ' backed ' + t.name + '. That chip goes in the pot.'); }
  }
  result.pot = g.pot;
  if (result.winners.length) result.each = share(g, result.winners, g.pot);
  else if (g.round < g.rounds) { g.carry += g.pot; notes.push('The pot carries over to the next round.'); }
  else { result.each = share(g, live(g).map(p => p.id), g.pot); notes.push('The pot is split between everyone still in.'); }
  g.pot = 0;
  if (!result.auctionFail) for (const id of result.winners) {
    const p = byId(g, id); if (!p.sub) continue;
    if (m.suitFinish && p.sub.used.find(c => c.id === p.sub.last).s === g.suit) { p.chips += m.suitFinish; g.bank += m.suitFinish; notes.push(p.name + ' finished on the target’s suit: +' + chips(m.suitFinish) + '.'); }
    if (m.flushBonus && C.combo(p.sub.used) >= 2) { p.chips += m.flushBonus; g.bank += m.flushBonus; notes.push(p.name + ' won with a ' + C.COMBO[C.combo(p.sub.used)].toLowerCase() + ': +' + chips(m.flushBonus) + '.'); }
  }
  if (g.carry && result.winners.length) notes.push(chips(g.carry) + ' left over go into the next pot.');
  result.rows = good.concat(inn.filter(p => !p.sub)).map(p => p.sub
    ? { id: p.id, tree: p.sub.tree, text: p.sub.text, value: p.sub.value, used: p.sub.used, distance: p.sub.key[0], cards: p.sub.used.length, combo: C.combo(p.sub.used), suited: -p.sub.key[3] }
    : { id: p.id, none: true });
  g.result = result; finish(g);
  say(g, result.winners.length ? result.winners.map(id => byId(g, id).name).join(' and ') + (result.winners.length > 1 ? ' share ' : ' takes ') + chips(result.pot) + '. ' + result.decided + '.' : cap(result.decided) + '.');
}
function finish(g) {
  const r = g.result;
  g.phase = 'reveal'; g.turn = null;
  Object.assign(g.rec, { result: r.type, decidedBy: r.decided, winners: r.winners.map(id => byId(g, id).name), pot: r.pot, folded: g.players.filter(p => p.folded).map(p => p.name), chips: Object.fromEntries(g.players.map(p => [p.name, p.chips])) });
  g.records.push(g.rec);
}
function next(g) {
  if (g.phase !== 'reveal') return;
  if (g.round >= g.rounds) {
    g.phase = 'over'; const top = Math.max(...g.players.map(p => p.chips));
    g.champions = g.players.filter(p => p.chips === top).map(p => p.id);
  } else startRound(g);
}

// Time ran out on whoever, or whatever, the game is waiting for.
function timeUp(g) {
  const p = g.turn && byId(g, g.turn);
  if (g.phase === 'intro') afterIntro(g);
  else if (g.phase === 'bet' || g.phase === 'bet2') bet(g, p, betOptions(g, p).includes('check') ? 'check' : 'fold');
  else if (g.phase === 'auction') bid(g, p, null);
  else if (g.phase === 'callit') back(g, p, null);
  else if (g.phase === 'pass') finishPass(g);
  else if (g.phase === 'market') startSolve(g);
  else if (g.phase === 'solve') endSolve(g);
}

module.exports = { newGame, byId, live, holding, solvers, mods, betOptions, bidMax, solveSeconds, afterIntro, bet, bid, back, choosePass, offer, reply, accept, submit, setDone, dealLate, endSolve, next, timeUp, cfg };
