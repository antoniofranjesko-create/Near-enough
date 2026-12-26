// NEAR ENOUGH: the round, step by step. No timers here; the server calls in when time is up.
'use strict';
const crypto = require('crypto');
const cfg = require('./config');
const C = require('./core');

const rint = n => crypto.randomInt(n);
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rint(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const isBig = c => cfg.big.some(x => x[0] === c.v);
// Every card in play for n players. A deck that would run out is doubled.
function cardList(n) {
  const d = [];
  for (const kind of ['small', 'big']) {
    const size = cfg[kind].reduce((t, x) => t + x[1], 0) * cfg.suits.length, need = cfg.dealOrder.filter(x => x === kind).length * n + (kind === 'small' ? 1 : 0), decks = Math.ceil(need / size);
    for (const [v, copies] of cfg[kind]) for (const s of cfg.suits) for (let k = 0; k < copies * decks; k++) d.push({ v, s });
  }
  return d;
}
function freshDecks(n) {
  const d = cardList(n);
  shuffle(d); d.forEach((c, i) => { c.id = 'c' + i; });   // ids are given after the shuffle, so they say nothing about the card
  return { small: d.filter(c => !isBig(c)), big: d.filter(isBig) };
}
const cap = s => s[0].toUpperCase() + s.slice(1);
const chips = n => n + (n === 1 ? ' chip' : ' chips');
const pts = n => n + (n === 1 || n === -1 ? ' point' : ' points');

// Six rounds' worth of mystery cards that suit the mode and the number of players.
function mysteryDeck(mode, n) {
  const d = shuffle(cfg.mystery.filter(m => !m.off && (!m.only || m.only === mode) && n >= (m.minPlayers || 0)));
  for (const i of [0, 1]) if (d[i].later) { const j = d.findIndex((m, k) => k > 1 && !m.later); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

const pointsFor = n => cfg.points[Math.max(2, Math.min(n, cfg.maxPlayers))];
// Cards worth a share of first place, or about a share of the table, are worked out for the number of players.
function scaled(card, n) {
  const m = { ...card.mods }, first = pointsFor(n)[0], say = {};
  if (m.claim) {
    const top = Math.max(1, Math.round(n * m.claim.top)); m.claim = { top, win: Math.ceil(first * m.claim.win), lose: Math.round(first * m.claim.lose) };
    say.top = top > 1 ? 'in the top ' + top : 'closest'; say.win = pts(m.claim.win); say.lose = String(m.claim.lose);
  }
  if (m.steal) { m.steal = Math.round(first * m.steal); say.steal = pts(m.steal); }
  if (m.low) { m.low = Math.floor(n * m.low); say.low = m.low > 1 ? 'The bottom half of the table (' + m.low + ' players)' : 'Whoever is in last place now'; }
  return { ...card, mods: m, rule: card.rule.replace(/\{(\w+)\}/g, (_, k) => say[k]) };
}

function newGame(seats, opts) {
  const g = {
    players: seats.map(s => ({ id: s.id, name: s.name, bot: !!s.bot, chips: cfg.startingChips, points: 0, hand: [], folded: false, put: 0, lines: {} })), mode: (opts && opts.mode) || cfg.mode,
    maxBet: opts && opts.maxBet != null ? opts.maxBet : cfg.maxBet, round: 0, rounds: Math.max(cfg.minRounds, Math.min(cfg.maxRounds, Math.round(+(opts && opts.rounds)) || cfg.rounds)), dealer: rint(seats.length), carry: 0, pot: 0, bank: 0,
    mysteryDeck: (opts && opts.mystery) ? opts.mystery.map(id => cfg.mystery.find(m => m.id === id)) : mysteryDeck((opts && opts.mode) || cfg.mode, seats.length),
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
const say = (g, t, more) => { g.feed.push(Object.assign({ r: g.round, p: g.phase, t }, more)); };   // the whole game, for the feed
// seats in order, starting to the dealer's left
const order = g => g.players.map((_, i) => g.players[(g.dealer + 1 + i) % N(g)]);
// every card a player may use, the shared card included
const holding = (g, p) => g.shared ? p.hand.concat(g.shared) : p.hand;
const deal = (g, p, n) => { for (let i = 0; i < n; i++) p.hand.push(g.common ? { ...g.common[p.dealt++] } : g.decks[cfg.dealOrder[p.hand.length]].pop()); };

function startRound(g) {
  g.round++; g.dealer = (g.dealer + 1) % N(g);
  g.decks = freshDecks(g.mode === 'points' ? 1 : N(g)); g.common = null; g.extra = {}; g.mystery = scaled(g.mysteryDeck[(g.round - 1) % g.mysteryDeck.length], N(g));
  g.shared = null; g.result = null; g.bid = null; g.turn = null; g.secondDone = false;
  g.pot = g.carry; g.carry = 0;
  const m = mods(g);
  const betting = g.mode === 'betting';
  g.blind = g.mystery.blind * (g.round > g.rounds - 2 ? cfg.lateBlindTimes : 1);
  g.big = betting && g.mystery.blind > 1; g.first = null; g.claimed = false;
  g.rule = !betting && g.mystery.pointsRule || g.mystery.rule;
  g.rec = { round: g.round, mystery: g.mystery.name, mode: g.mode, blind: betting ? g.blind : undefined, bets: [], submissions: [] };
  for (const p of g.players) {
    Object.assign(p, { hand: [], folded: false, put: 0, acted: false, sub: null, done: false, passId: null, peek: null, dealt: 0, backed: undefined, passedBid: false, paid: 0, choice: null, sat: false, last: null, raised: false, claim: null });
    if (!betting) continue;                // points mode: cards and target stay hidden until everyone is ready
    if (!g.big) payBlind(g, p);
    deal(g, p, cfg.firstDeal);
  }
  const max = m.tableMax || m.targetMax || cfg.targetMax, targets = () => { const T = []; while (T.length < (m.targets || 1)) { const t = cfg.targetMin + rint(max - cfg.targetMin + 1); if (!T.includes(t)) T.push(t); } return T; };
  let T = targets(); g.suit = cfg.suits[rint(4)];
  // Points mode: everyone gets the same 5 cards, dealt again until the target can be hit exactly, but not with only 1 or 2 cards.
  if (!betting) for (let go = 0; go < 500; go++) {
    if (go) { g.decks = freshDecks(1); T = targets(); }
    g.common = cfg.dealOrder.map((k, i) => ({ ...g.decks[k].pop(), id: 'r' + g.round + 'c' + i }));
    const b = C.best(g.common, T, g.suit, m); if (b && !b.key[0] && b.used.length > 2) break;
  }
  g.targets = T;
  g.rec.targets = T; if (betting) g.rec.suit = g.suit;
  g.phase = 'intro';
  g.targetText = 'Target ' + g.targets.join(' or ') + (betting ? ' ' + { S: '♠', H: '♥', D: '♦', C: '♣' }[g.suit] : '') + '.';
  say(g, 'Round ' + g.round + ': ' + g.mystery.name + '.' + (!betting ? (lastDouble(g) > 1 ? ' Last round: points count ' + (lastDouble(g) === 2 ? 'double.' : lastDouble(g) + ' times.') : '')
    : (g.big ? ' Big blind: ' + chips(g.blind) + ' to play.' : ' Small blind: everyone pays ' + chips(g.blind) + '.') + ' ' + g.targetText), { k: 'round' });
}
const lastDouble = g => g.mode === 'points' && g.round === g.rounds ? cfg.lastRoundTimes : 1;
// Nobody is ever knocked out: if you can't cover the blind, the bank pays the rest.
function payBlind(g, p) {
  const b = g.blind, own = Math.min(p.chips, b);
  p.chips -= own; g.bank += b - own; g.pot += b; p.paid += b;
}
// Big blind rounds: see 3 cards and the target, then pay to play or sit out for free.
function choose(g, p, play) { if (g.phase === 'intro' && g.big) p.choice = !!play; }
function afterIntro(g) {
  if (g.phase !== 'intro') return;
  if (g.mode === 'points') { say(g, g.targetText); for (const p of g.players) deal(g, p, cfg.firstDeal); return secondDeal(g); }
  if (g.big) {
    for (const p of g.players) if (p.choice) payBlind(g, p); else { p.folded = true; p.sat = true; }
    const inn = live(g);
    say(g, inn.length ? inn.map(p => p.name).join(', ') + (inn.length > 1 ? ' pay ' : ' pays ') + 'the big blind.' : 'Everyone sat out.');
    g.rec.satOut = g.players.filter(p => p.sat).map(p => p.name);
    if (!inn.length) return nobodyPlays(g);
    if (inn.length === 1) return winByFolding(g, 'Nobody else paid the big blind');
  }
  if (mods(g).auction) { g.phase = 'auction'; g.turn = order(g).find(p => !p.folded).id; g.first = g.turn; }
  else startBetting(g, 'bet');
}

// ---------- betting ----------
function startBetting(g, phase) {
  g.phase = phase; g.toMatch = 0; g.turn = null;
  for (const p of g.players) { p.put = 0; p.acted = false; p.last = null; p.raised = false; }
  g.first = (order(g).find(p => !p.folded && p.chips > 0) || {}).id || null;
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
  if (raiseMax(g, p) > g.toMatch) o.push('raise');
  return o;
}
// The most this player can bet up to: the table limit, their own chips, and what anyone else could still match.
function raiseMax(g, p) {
  const others = Math.max(0, ...live(g).filter(q => q !== p).map(q => q.chips ? q.put + q.chips : 0));
  return Math.min(g.maxBet || Infinity, p.put + p.chips, others);
}
function bet(g, p, what, to) {
  if (!['bet', 'bet2'].includes(g.phase) || g.turn !== p.id) return 'It isn’t your turn';
  if (!betOptions(g, p).includes(what)) return 'You can’t do that now';
  if (what === 'raise' && (!Number.isInteger(to) || to <= g.toMatch || to > raiseMax(g, p))) return 'Bet from ' + (g.toMatch + 1) + ' to ' + raiseMax(g, p);
  const pay = n => { n = Math.min(n, p.chips); p.chips -= n; p.put += n; p.paid += n; g.pot += n; return n; };
  p.acted = true;
  if (what === 'fold') { p.folded = true; p.last = 'Folded'; say(g, p.name + ' folds.'); }
  if (what === 'check') { p.last = 'Checked'; say(g, p.name + ' checks.'); }
  if (what === 'call') { const n = pay(g.toMatch - p.put); p.last = p.chips ? 'Called' : 'All in'; say(g, p.name + (p.chips ? ' calls with ' : ' goes all in with ') + chips(n) + '.'); }
  if (what === 'raise') { const first = !g.toMatch; g.toMatch = to; pay(to - p.put); p.raised = true; p.last = p.chips ? (first ? 'Bet ' : 'Raised to ') + to : 'All in'; say(g, p.name + (first ? ' bets ' + chips(to) : ' raises to ' + to) + (p.chips ? '.' : ' and is all in.')); }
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
function winByFolding(g, why) {
  why = why || 'Everyone else folded';
  const w = live(g)[0], pot = g.pot; w.chips += pot; g.pot = 0;
  g.result = { type: 'fold', winners: [w.id], wins: { [w.id]: pot }, pot, rows: [], notes: [], decided: why };
  say(g, w.name + ' wins ' + chips(pot) + '. ' + why + '.', { k: 'win' }); finish(g);
}
function nobodyPlays(g) {
  const pot = g.pot, notes = []; g.pot = 0;
  if (pot && g.round < g.rounds) { g.carry += pot; notes.push('The pot carries over to the next round.'); }
  else if (pot) { share(g, g.players.map(p => p.id), pot); notes.push('The pot is shared by everyone.'); }
  g.result = { type: 'none', winners: [], wins: {}, pot, rows: [], notes, decided: 'Everyone sat out' };
  finish(g);
}

// ---------- auction ----------
function bidMax(g) { return g.bid ? g.bid.value - 1 : 500; }
function bid(g, p, value) {
  if (g.phase !== 'auction' || g.turn !== p.id) return 'It isn’t your turn';
  if (value === null) { p.passedBid = true; p.last = 'Passed'; say(g, p.name + ' passes.'); }
  else {
    if (!Number.isInteger(value) || value < 0 || value > bidMax(g)) return 'Bid a whole number from 0 to ' + bidMax(g);
    g.bid = { by: p.id, value }; p.last = value ? 'Within ' + value : 'Exact'; say(g, p.name + (value ? ' bids within ' + value + '.' : ' bids exact!'));
  }
  g.rec.bets.push({ phase: 'auction', player: p.name, bot: p.bot, action: value === null ? 'pass' : 'bid', value });
  if (g.bid && g.bid.value === 0) { secondDeal(g); return null; }
  for (let i = 1; i <= N(g); i++) {
    const q = g.players[(seat(g, p) + i) % N(g)];
    if (q.folded || q.passedBid || (g.bid && g.bid.by === q.id)) continue;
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
  for (const p of live(g)) { deal(g, p, n); if (g.mode === 'points') p.hand.sort((a, b) => isBig(b) - isBig(a)); }   // big cards first
  if (m.shared) g.shared = g.decks[cfg.dealOrder[cfg.dealOrder.length - 1]].pop();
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
const solvers = g => mods(g).auction && g.bid ? [byId(g, g.bid.by)] : live(g);
const solveSeconds = g => mods(g).solveSeconds || cfg.solveSeconds;
function startSolve(g) {
  g.phase = 'solve'; g.solveStart = Date.now(); g.lateDue = !!mods(g).late;
  for (const p of g.players) { p.sub = p.draft = null; p.done = false; }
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
  const key = C.rankKey(e.value, e.used, g.targets, g.suit, mods(g)), text = C.text(tree, cards), at = p.sub && p.sub.text === text ? p.sub.at : Date.now() - g.solveStart;
  p.sub = { tree, value: e.value, used: e.used, text, at, last: C.lastCard(tree), key: g.mode === 'points' ? key.slice(0, 2).concat(at) : key };   // same cards for everyone, so the quicker answer breaks a tie
  g.rec.submissions.push({ player: p.name, bot: p.bot, answer: p.sub.text, value: e.value, distance: p.sub.key[0], cards: e.used.length, seconds: Math.round((Date.now() - g.solveStart) / 100) / 10 });
  return null;
}
// The nearest number on a player's screen. It only counts if time runs out and they never submitted.
function setDraft(g, p, tree) { if (g.phase === 'solve' && solvers(g).includes(p)) p.draft = tree || null; }
// Points mode: one of each kind per player per game. The extra cards are the same for whoever takes one in that round.
function lifeline(g, p, kind, id) {
  if (g.mode !== 'points' || g.phase !== 'solve') return 'You can use that while solving';
  if (!cfg.lifelines.points.includes(kind)) return 'No such lifeline';
  if (p.lines[kind]) return 'You’ve used that one';
  if (kind === 'peek') { const q = byId(g, id); if (!q || q === p) return 'Pick another player'; p.peek = { id, until: Date.now() + cfg.peekSeconds * 1000 }; }
  if (kind === 'big' || kind === 'small') { g.extra[kind] = g.extra[kind] || { ...g.decks[kind].pop(), id: 'r' + g.round + 'x' + kind }; p.hand.push({ ...g.extra[kind] }); p.done = false; }
  p.lines[kind] = g.round; (g.rec.lifelines = g.rec.lifelines || []).push({ player: p.name, kind, seconds: Math.round((Date.now() - g.solveStart) / 100) / 10 });
  say(g, p.name + ' uses a lifeline: ' + { big: 'an extra big card', small: 'an extra small card', hint: 'a hint', peek: 'a peek' }[kind] + '.'); return null;
}
function setDone(g, p, on) { if (g.phase === 'solve' && solvers(g).includes(p) && !g.lateDue) p.done = !!on; }
function endSolve(g) {
  if (g.phase !== 'solve') return;
  if (g.lateDue) dealLate(g);
  for (const p of solvers(g)) if (!p.sub && p.draft && !submit(g, p, p.draft)) { p.sub.auto = true; if (g.mode === 'points') p.sub.key[2] = p.sub.at = solveSeconds(g) * 1000; }
  if (mods(g).secondBet && !g.secondDone) { g.secondDone = true; say(g, 'Answers are locked. One more round of betting.'); startBetting(g, 'bet2'); }
  else if (mods(g).claim) { g.phase = 'claim'; say(g, 'Answers are locked. Who thinks they’re ' + (mods(g).claim.top > 1 ? 'in the top ' + mods(g).claim.top : 'closest') + '?'); }
  else reveal(g);
}
function claim(g, p, yes) {
  if (g.phase !== 'claim') return 'Too late to choose';
  p.claim = !!yes; if (g.players.every(q => q.claim !== null)) reveal(g); return null;
}

// ---------- reveal ----------
const TIER = ['Closest to the target', 'Tied on distance, won with fewer cards', 'Tied on distance and cards, won with a better combo', 'Tied on distance, cards and combo, won with more cards of the tie-break suit'];
const decidedBy = (g, i) => i === 2 && g.mode === 'points' ? 'Tied on distance and cards, won by being quicker' : i === 1 && mods(g).moreCards ? 'Tied on distance, won with more cards' : TIER[i];
function share(g, ids, amount) {         // equal split; odd chips carry on, or go left of the dealer in the last round
  const each = Math.floor(amount / ids.length), got = new Map(ids.map(id => [id, each])); let odd = amount - each * ids.length;
  if (g.round < g.rounds) g.carry += odd;
  else for (const p of order(g)) if (odd && ids.includes(p.id)) { got.set(p.id, each + 1); odd--; }
  for (const [id, n] of got) byId(g, id).chips += n;
  return got;
}
// You can only win from each player as much as you put in yourself. Works from the blind upwards;
// the main pot also holds anything carried over.
function sidePots(g, good) {
  const inn = live(g), levels = [...new Set(inn.map(p => p.paid))].sort((a, b) => a - b), pots = []; let done = 0, left = g.pot;
  levels.forEach((lv, i) => {
    let amount = i === levels.length - 1 ? left : g.players.reduce((s, p) => s + Math.min(p.paid, lv) - Math.min(p.paid, done), 0);
    if (i === 0 && levels.length > 1) amount += g.pot - g.players.reduce((s, p) => s + p.paid, 0);
    left -= amount; done = lv; if (!amount) return;
    const can = inn.filter(p => p.paid >= lv);
    // the top layer with one player in it and nobody else's chips is an unmatched bet
    if (i && can.length === 1 && g.players.every(p => p === can[0] || p.paid <= levels[i - 1])) return pots.push({ amount, back: can[0], who: [] });
    const ok = good.filter(p => can.includes(p)), who = ok.filter(p => C.cmp(p.sub.key, ok[0].sub.key) === 0), last = pots[pots.length - 1];
    if (last && last.who.length === who.length && who.every(p => last.who.includes(p))) last.amount += amount; else pots.push({ amount, who });
  });
  return pots;
}
const used = (g, p) => Object.keys(p.lines).filter(k => p.lines[k] === g.round);
const showRow = (g, p) => p.sub
  ? { id: p.id, hand: holding(g, p), text: p.sub.text, value: p.sub.value, auto: !!p.sub.auto, used: p.sub.used, distance: p.sub.key[0], cards: p.sub.used.length, combo: g.mode === 'points' ? 0 : C.combo(p.sub.used), suited: g.mode === 'points' ? 0 : -p.sub.key[3], secs: g.mode === 'points' && !p.sub.auto ? Math.max(1, Math.round(p.sub.at / 1000)) : undefined, lines: used(g, p) }
  : { id: p.id, none: true, hand: holding(g, p), lines: used(g, p) };
const sayRow = (g, r, more) => say(g, byId(g, r.id).name + (r.none ? ' has no answer.' : ': ' + r.text + (r.text === String(r.value) ? '' : ' = ' + r.value) + ', ' + (r.distance ? r.distance + ' away' : 'exact') + '. ' + r.cards + (r.cards === 1 ? ' card' : ' cards') + (r.combo ? ', ' + C.COMBO[r.combo].toLowerCase() : '') + '.') + (more || ''), { k: 'show', hand: r.hand, used: r.none ? [] : r.used.map(c => c.id) });

// Underdog: is this player in the bottom half (or last) as things stand? Never anyone who shares the lead.
function boosted(g, p) {
  const m = mods(g); if (!m.underdog) return false;
  const was = g.players.map(q => q.points).sort((a, b) => a - b); return p.points <= was[m.low - 1] && p.points < was[was.length - 1];
}
function revealPoints(g) {
  const m = mods(g), notes = [], before = new Map(g.players.map(p => [p.id, p.points]));
  const good = g.players.filter(p => p.sub).sort((a, b) => C.cmp(a.sub.key, b.sub.key)), none = g.players.filter(p => !p.sub);
  const first = good.filter(p => C.cmp(p.sub.key, good[0].sub.key) === 0), times = (m.times || 1) * lastDouble(g);
  const up = new Set(g.players.filter(p => boosted(g, p)).map(p => p.id)), place = pointsFor(N(g));
  const rows = good.concat(none).map(p => {
    const r = showRow(g, p), add = (t, n) => { if (n) { r.parts.push([t, n]); r.points += n; } };
    r.points = 0; r.parts = []; r.place = p.sub ? good.findIndex(q => C.cmp(q.sub.key, p.sub.key) === 0) + 1 : 0;
    if (r.place) {
      add('Place', m.onlyFirst ? (r.place === 1 ? m.onlyFirst : 0) : place[r.place - 1] || 0);
      if (m.exactBonus && !r.distance) add('Bullseye', m.exactBonus);
      if (up.has(p.id)) add('Underdog', r.points * (m.underdog - 1));
    }
    if (m.claim && p.claim) { const ok = r.place && r.place <= m.claim.top; add(ok ? 'Backed yourself' : 'Wrong call', ok ? m.claim.win : -m.claim.lose); }
    r.claim = m.claim ? !!p.claim : undefined;
    if (times > 1) add(times === 2 ? 'Double' : 'Times ' + times, r.points * (times - 1));
    return r;
  });
  if (m.steal) for (const p of first) {
    const rival = rows.filter(r => !first.some(f => f.id === r.id)).sort((a, b) => before.get(b.id) - before.get(a.id) || rows.indexOf(b) - rows.indexOf(a))[0];
    const n = rival ? Math.min(m.steal * times, before.get(rival.id) + rival.points) : 0; if (!n) continue;
    const mine = rows.find(r => r.id === p.id); mine.parts.push(['Pickpocket', n]); mine.points += n; rival.parts.push(['Pickpocket', -n]); rival.points -= n;
    notes.push(p.name + ' steals ' + pts(n) + ' from ' + byId(g, rival.id).name + '.');
  }
  for (const r of rows) { const p = byId(g, r.id), was = p.points; p.points = Math.max(0, was + r.points); r.points = p.points - was; r.total = p.points; }
  let decided = 'Nobody had an answer';
  if (good.length === 1) decided = 'The only answer';
  else if (first.length > 1) decided = 'Level on everything: both score';
  else if (good.length) { const a = good[0].sub.key, b = good[1].sub.key; decided = decidedBy(g, a.findIndex((x, i) => x !== b[i])); }
  g.result = { type: 'points', winners: first.map(p => p.id), wins: {}, rows, decided, notes, pot: 0 };
  for (const r of rows) sayRow(g, r, ' ' + (r.points < 0 ? 'Loses ' + pts(-r.points) : 'Scores ' + r.points) + '.');
  if (first.length) say(g, first.map(p => p.name).join(' and ') + (first.length > 1 ? ' are' : ' is') + ' closest. ' + decided + '.', { k: 'win' });
  for (const n of notes) say(g, n);
  finish(g);
}
function reveal(g) {
  if (g.mode === 'points') return revealPoints(g);
  const m = mods(g), notes = [];
  const inn = solvers(g), good = inn.filter(p => p.sub).sort((a, b) => C.cmp(a.sub.key, b.sub.key));
  const winners = good.filter(p => C.cmp(p.sub.key, good[0].sub.key) === 0);
  const result = { type: 'show', winners: [], wins: {}, decided: '', notes, pot: 0 };
  let main = [];                          // who takes the main pot
  if (m.auction && g.bid) {
    const p = inn[0], ok = p.sub && p.sub.key[0] <= g.bid.value, want = g.bid.value ? 'within ' + g.bid.value : 'exact';
    main = ok ? [p] : live(g).filter(q => q !== p);
    result.decided = ok ? p.name + ' bid ' + want + ' and made it' : p.name + ' bid ' + want + ' and missed';
    if (!ok) result.auctionFail = true;
  } else {
    main = winners;
    if (!winners.length) result.decided = 'Nobody had an answer';
    else if (good.length === 1) result.decided = 'The only answer';
    else if (winners.length > 1) result.decided = 'Level on everything: split pot';
    else { const a = good[0].sub.key, b = good[1].sub.key; result.decided = decidedBy(g, a.findIndex((x, i) => x !== b[i])); }
  }

  // failed backers pay the pot before it is shared
  if (m.callIt) for (const p of g.players) if (p.backed) {
    const t = byId(g, p.backed);
    if (main.some(w => w.id === p.backed)) { p.chips += g.backN; g.bank += g.backN - 1; notes.push(p.name + ' backed ' + t.name + ' and collects ' + chips(g.backN) + '.'); }
    else { g.pot++; notes.push(p.name + ' backed ' + t.name + '. That chip goes in the pot.'); }
  }
  result.pot = g.pot;
  for (const pot of m.auction ? [{ amount: g.pot, who: main }] : sidePots(g, good)) {
    if (pot.back) { pot.back.chips += pot.amount; result.pot -= pot.amount; notes.push(chips(pot.amount) + (pot.amount === 1 ? ' goes' : ' go') + ' back to ' + pot.back.name + ', because nobody could match it.'); }
    else if (pot.who.length) for (const [id, n] of share(g, pot.who.map(p => p.id), pot.amount)) result.wins[id] = (result.wins[id] || 0) + n;
    else if (g.round < g.rounds) { g.carry += pot.amount; notes.push('The pot carries over to the next round.'); }
    else { for (const [id, n] of share(g, live(g).map(p => p.id), pot.amount)) result.wins[id] = (result.wins[id] || 0) + n; notes.push('The pot is split between everyone still in.'); }
  }
  g.pot = 0;
  result.winners = main.map(p => p.id);
  for (const id of Object.keys(result.wins)) if (winners.length && !m.auction && !result.winners.includes(id)) notes.push(byId(g, id).name + ' wins a side pot of ' + chips(result.wins[id]) + ', because ' + winners.map(p => p.name).join(' and ') + ' had fewer chips in.');
  if (!result.auctionFail) for (const id of result.winners) {
    const p = byId(g, id); if (!p.sub) continue;
  }
  if (g.carry && result.winners.length) notes.push(chips(g.carry) + ' left over ' + (g.carry === 1 ? 'goes' : 'go') + ' into the next pot.');
  result.rows = good.concat(inn.filter(p => !p.sub)).map(p => showRow(g, p));
  for (const r of result.rows) sayRow(g, r);
  g.result = result; finish(g);
  const got = Object.entries(result.wins).map(([id, n]) => byId(g, id).name + ' wins ' + chips(n) + '.');
  say(g, (got.join(' ') + ' ' + cap(result.decided) + '.').trim(), { k: 'win' });
  for (const n of notes) say(g, n);
}
const score = (g, p) => g.mode === 'points' ? p.points : p.chips;
function finish(g) {
  const r = g.result;
  g.phase = 'reveal'; g.turn = null;
  Object.assign(g.rec, { result: r.type, decidedBy: r.decided, winners: r.winners.map(id => byId(g, id).name), pot: r.pot, folded: g.players.filter(p => p.folded).map(p => p.name), [g.mode === 'points' ? 'points' : 'chips']: Object.fromEntries(g.players.map(p => [p.name, score(g, p)])) });
  if (r.type === 'points') g.rec.scored = Object.fromEntries(r.rows.map(x => [byId(g, x.id).name, x.points]));
  g.records.push(g.rec);
}
function next(g) {
  if (g.phase !== 'reveal') return;
  if (g.round >= g.rounds) {
    g.phase = 'over'; const top = Math.max(...g.players.map(p => score(g, p)));
    g.champions = g.players.filter(p => score(g, p) === top).map(p => p.id);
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
  else if (g.phase === 'solve') endSolve(g);
  else if (g.phase === 'claim') reveal(g);
}

module.exports = { newGame, lifeline, setDraft, scaled, boosted, pointsFor, cardList, isBig, score, claim, mysteryDeck, order, say, choose, raiseMax, byId, live, holding, solvers, mods, betOptions, bidMax, solveSeconds, afterIntro, bet, bid, back, choosePass, submit, setDone, dealLate, endSolve, next, timeUp, cfg };
