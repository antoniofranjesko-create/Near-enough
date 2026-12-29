// NEAR ENOUGH: server. Deals, checks answers and keeps every hand private.
'use strict';
const express = require('express'), http = require('http'), path = require('path'), crypto = require('crypto');
const { Server } = require('socket.io');
const G = require('./game/engine'), B = require('./game/bots'), S = require('./game/solo'), C = require('./game/core'), boards = require('./game/boards'), cfg = G.cfg;
const VERSION = require('./package.json').version;

const app = express(), server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1500000 });
// Who this browser is, kept in a cookie as well, because some browsers empty a site's own storage after a while.
const TOKEN = /^[0-9a-f]{32}$/, keepCookie = (q, r, token) => r.setHeader('Set-Cookie', `ne=${token}; Max-Age=34560000; Path=/; HttpOnly; SameSite=Strict${q.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
app.get('/me.js', (q, r) => {
  const t = (/(?:^|;\s*)ne=([0-9a-f]{32})(?:;|$)/.exec(q.headers.cookie || '') || [])[1], site = q.headers['sec-fetch-site'], ours = !site || site === 'same-origin';
  if (t && ours) keepCookie(q, r, t); r.setHeader('Cache-Control', 'no-store'); r.type('js').send('window.KEPT=' + JSON.stringify(t && ours ? t : null) + ';');
});
app.post('/me', express.json({ limit: '1kb' }), (q, r) => { const t = q.body && q.body.token; if (!TOKEN.test(t)) return r.status(400).end(); keepCookie(q, r, t); r.status(204).end(); });
app.use(express.static(path.join(__dirname, 'public')));
app.get('/core.js', (q, r) => r.sendFile(path.join(__dirname, 'game', 'core.js')));
app.get('/version', (q, r) => r.json({ version: VERSION }));   // quick, because Render asks for it all the time
app.get('/health', async (q, r) => r.json({ version: VERSION, scores: await boards.status() }));
app.get('/log/:code', (q, r) => {
  const room = rooms[String(q.params.code).toUpperCase()];
  if (!room || !room.game) return r.status(404).json({ error: 'No game at that table' });
  r.setHeader('Content-Disposition', 'attachment; filename="near-enough-' + room.code + '.json"');
  r.json({ game: 'Near Enough', version: VERSION, mode: room.game.mode, table: room.code, players: room.game.players.map(p => ({ name: p.name, bot: p.bot, [room.game.mode === 'points' ? 'points' : 'chips']: G.score(room.game, p) })), rounds: room.game.records });
});

const SPEED = +process.env.SPEED || 1;                 // tests run faster than people
const LOBBY_GRACE_MS = 30000, EMPTY_ROOM_MS = 30 * 60000, REVEAL_SECONDS = 60;
const BOT_NAMES = ['Abacus', 'Carry', 'Digit', 'Tally', 'Prime', 'Fraction', 'Ratio', 'Decimal', 'Factor', 'Dozen', 'Sigma', 'Cube', 'Remainder'];
const rooms = Object.create(null);
const wait = ms => ms / SPEED;

function newCode() { const L = 'ABCDEFGHJKMNPQRSTUVWXYZ'; let c; do { c = Array.from({ length: 4 }, () => L[crypto.randomInt(L.length)]).join(''); } while (rooms[c]); return c; }
const plainName = n => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || 'Player';
function cleanName(room, n) {
  n = plainName(n);
  let out = n, i = 2; while (room.seats.some(s => s.name.toLowerCase() === out.toLowerCase())) out = n.slice(0, 10) + ' ' + i++; return out;
}
const humans = room => room.seats.filter(s => !s.bot && s.socket);

// ---------- what one player is allowed to see ----------
function view(room, seat) {
  const g = room.game, me = G.byId(g, seat.id), m = G.mods(g), showing = g.phase === 'reveal' || g.phase === 'over';
  const mine = c => ({ id: c.id, v: c.v, s: c.s }), hidden = g.mode === 'points' && g.phase === 'intro';   // nobody gets a head start
  const v = {
    version: VERSION, code: room.code, you: seat.id, round: g.round, rounds: g.rounds, phase: g.phase, turn: g.turn, pot: g.pot, toMatch: g.toMatch || 0,
    big: g.big, choice: me.choice, sat: me.sat, maxBet: g.maxBet, first: g.first, order: G.order(g).map(p => p.id),
    mode: g.mode, points: G.pointsFor(g.players.length), lastTimes: g.mode === 'points' && g.round === g.rounds ? cfg.lastRoundTimes : 1, claim: me.claim,
    mystery: { id: g.mystery.id, name: g.mystery.name, blind: g.blind, rule: g.rule, mods: g.mystery.mods },
    targets: hidden ? null : g.targets, suit: hidden || g.mode === 'points' ? null : g.suit, shared: g.shared && mine(g.shared), feedAt: seat.fed || 0, feed: g.feed.slice(seat.fed || 0),
    left: room.deadline ? Math.max(0, room.deadline - Date.now()) : null, total: room.total || null,
    dealer: g.players[g.dealer].id, bid: g.bid, lateDue: !!g.lateDue, ready: room.ready.has(seat.id),
    players: g.players.map(p => { const s = room.seats.find(x => x.id === p.id); return { id: p.id, name: p.name, bot: p.bot, chips: G.score(g, p), folded: p.folded, put: p.put, paid: p.paid, sat: p.sat, last: p.last, backed: p.backed || null, passedBid: !!p.passedBid, has: g.mode === 'points' && g.phase === 'solve' ? !!p.sub : undefined, online: p.bot || !!(s && s.socket) }; }),
    hand: me.hand.map(mine), handSize: cfg.firstDeal + cfg.secondDeal, got: me.got || null, folded: me.folded, solver: G.solvers(g).includes(me),
    sub: me.sub && { text: me.sub.text, value: me.sub.value, distance: me.sub.key[0], cards: me.sub.used.length, auto: !!me.sub.auto }, done: me.done,
    lines: g.mode === 'points' ? Object.fromEntries(cfg.lifelines.points.map(k => [k, me.lines[k] || 0])) : null, peek: peekAt(g, me),
    options: (g.phase === 'bet' || g.phase === 'bet2') && g.turn === me.id ? G.betOptions(g, me) : [], raiseMax: (g.phase === 'bet' || g.phase === 'bet2') && g.turn === me.id ? G.raiseMax(g, me) : 0,
    bidMax: g.phase === 'auction' ? G.bidMax(g) : null, passed: !!me.passId,
    result: showing ? g.result : null, champions: g.champions || null, boosted: !showing && G.boosted(g, me), over: g.phase === 'over',
  };
  if (g.phase === 'solve') { const s = G.solvers(g).filter(p => !p.bot); v.doneCount = s.filter(p => p.done).length; v.solverCount = s.length; }
  if (g.phase === 'intro') v.readyCount = [room.ready.size, humans(room).length];
  seat.fed = g.feed.length;
  return v;
}
// A peek shows the number a rival has now and the cards in it, but not the sum. Only the player who used the lifeline gets it.
function peekAt(g, me) {
  const left = me.peek && g.phase === 'solve' ? me.peek.until - Date.now() : 0; if (left <= 0) return null;
  const q = G.byId(g, me.peek.id), e = q.sub ? { ok: true, value: q.sub.value, used: q.sub.used } : q.draft ? C.evaluate(q.draft, G.holding(g, q), G.mods(g)) : { ok: false };
  return { id: q.id, left, now: e.ok ? { value: e.value, used: e.used.map(c => ({ v: c.v, s: c.s })), sent: !!q.sub } : null };
}
function showPeekers(room, id) { for (const s of humans(room)) { const p = G.byId(room.game, s.id); if (p.peek && p.peek.id === id && p.peek.until > Date.now()) s.socket.emit('state', view(room, s)); } }
function sendRoom(room) { for (const s of humans(room)) s.socket.emit('room', { code: room.code, you: s.id, started: !!room.game, version: VERSION, players: room.seats.map(x => ({ id: x.id, name: x.name, bot: x.bot, online: x.bot || !!x.socket })), min: cfg.minPlayers, max: cfg.maxPlayers, maxBet: room.maxBet, maxBets: cfg.maxBets, mode: room.mode, points: G.pointsFor(room.seats.length), lastTimes: cfg.lastRoundTimes, rounds: room.rounds, minRounds: cfg.minRounds, maxRounds: cfg.maxRounds }); }
function sendState(room) { for (const s of humans(room)) s.socket.emit('state', view(room, s)); }

// ---------- time ----------
function clear(room) { for (const t of room.timers) clearTimeout(t); room.timers = []; }
function later(room, ms, fn) {
  const stamp = room.stamp;
  room.timers.push(setTimeout(() => { if (room.stamp !== stamp || !rooms[room.code]) return; try { fn(); } catch (e) { console.error(e); } }, Math.max(0, ms)));
}
const secondsFor = g => ({ intro: g.round === 1 ? cfg.firstIntroSeconds : cfg.introSeconds, bet: cfg.turnSeconds, bet2: cfg.turnSeconds, auction: cfg.turnSeconds, callit: cfg.turnSeconds, pass: cfg.passSeconds, claim: cfg.claimSeconds, solve: G.solveSeconds(g), reveal: REVEAL_SECONDS })[g.phase];

// Call after every change. Starts a new clock only when the game is waiting for something new.
function tick(room, force) {
  const g = room.game; if (!g) return;
  if (!humans(room).length) { clear(room); room.stamp = null; room.paused = true; return; }   // nobody watching: wait
  const stamp = g.round + '/' + g.phase + '/' + (g.turn || '');
  if (stamp !== room.stamp || force) {
    clear(room); room.stamp = stamp; room.ready.clear();
    const secs = secondsFor(g);
    room.total = secs ? secs * 1000 : null; room.deadline = secs ? Date.now() + wait(secs * 1000) : null;
    if (secs) later(room, wait(secs * 1000), () => { if (g.phase === 'reveal') G.next(g); else { if (g.phase === 'solve') botsSolve(room); botsChoose(g); G.timeUp(g); } tick(room); });
    const turn = g.turn && G.byId(g, g.turn);
    if (turn && turn.bot) later(room, wait(1100 + Math.random() * 1300), () => { botTurn(g, turn); tick(room); });
    if (g.phase === 'pass') for (const p of G.live(g)) if (p.bot) later(room, wait(1500 + Math.random() * 4000), () => { G.choosePass(g, p, B.spare(g, p).id); tick(room); });
    if (g.phase === 'claim') for (const p of g.players) if (p.bot) later(room, wait(1200 + Math.random() * 3000), () => { G.claim(g, p, B.claim(g, p)); tick(room); });
    if (g.phase === 'solve') {
      if (g.lateDue) later(room, wait((secs - cfg.lateSecondsLeft) * 1000), () => { lateCard(room); });
      else queueBots(room);
      // nobody at the table has anything to solve, so don't make them wait
      if (!G.solvers(g).some(p => !p.bot)) later(room, wait(5000), () => { if (g.lateDue) G.dealLate(g); botsSolve(room); G.endSolve(g); tick(room); });
    }
  }
  sendState(room);
}
function botTurn(g, p) {
  if (g.phase === 'auction') G.bid(g, p, B.bid(g, p));
  else if (g.phase === 'callit') G.back(g, p, B.back(g, p));
  else { const b = B.bet(g, p); G.bet(g, p, b.what, b.to); }
}
function botsChoose(g) { if (g.phase === 'intro' && g.big) for (const p of g.players) if (p.bot && p.choice === null) G.choose(g, p, B.choose(g, p)); }
function queueBots(room) { const g = room.game;
  // points mode breaks ties on time, so computer players take about as long as a person would
  if (g.mode === 'points') return G.solvers(g).filter(p => p.bot).forEach(p => later(room, Math.max(0, room.deadline - Date.now()) * ((p.sharp ? 0.2 : 0.35) + Math.random() * 0.5), () => { if (!p.sub) { B.solve(g, p); sendState(room); } }));
  G.solvers(g).filter(p => p.bot).forEach((p, i) => later(room, wait(1500 + i * 1200), () => { if (!p.sub) B.solve(g, p); })); }
function botsSolve(room) { const g = room.game; for (const p of G.solvers(g)) if (p.bot && !p.sub && !g.lateDue) B.solve(g, p); }
function lateCard(room) { G.dealLate(room.game); queueBots(room); sendState(room); }
function maybeAllDone(room) {
  const g = room.game; if (g.phase !== 'solve' || g.lateDue) return;
  const people = G.solvers(g).filter(p => !p.bot && room.seats.find(s => s.id === p.id).socket);
  if (people.length && people.every(p => p.done)) { botsSolve(room); G.endSolve(g); }
}
function maybeAllReady(room) {
  const g = room.game; if (g.phase !== 'intro' && g.phase !== 'reveal') return;
  if (humans(room).length && humans(room).every(s => room.ready.has(s.id))) { if (g.phase === 'intro') { botsChoose(g); G.afterIntro(g); } else G.next(g); }
}

// ---------- rooms ----------
function addSeat(room, data, socket, bot) {
  const s = { id: 's' + crypto.randomBytes(4).toString('hex'), name: cleanName(room, data.name), token: bot ? null : String(data.token || '').slice(0, 64), bot: !!bot, socket: socket || null };
  room.seats.push(s); return s;
}
function addBot(room) { const free = BOT_NAMES.filter(n => !room.seats.some(s => s.name === n)); addSeat(room, { name: free[crypto.randomInt(free.length)] }, null, true); }
function start(room) {
  const forced = process.env.MYSTERY && process.env.MYSTERY.split(',');
  room.game = G.newGame(room.seats, { mystery: forced, maxBet: room.maxBet, mode: room.mode, rounds: room.rounds });
  for (const s of room.seats) s.fed = 0;
  room.game.players.forEach(p => { p.sharp = Math.random() < 0.5; });
  room.stamp = null; sendRoom(room); tick(room);
}
function backToLobby(room) { clear(room); room.stamp = null; room.game = null; room.seats = room.seats.filter(s => s.bot || s.socket); if (!room.seats.some(s => !s.bot)) delete rooms[room.code]; else sendRoom(room); }

// ---------- playing alone ----------
// One run per player and mode. The clock is kept here, so closing the page doesn't stop it.
const runs = new Map(), RUN_IDLE_MS = 24 * 3600000;
const MODES = ['daily', 'infinite', 'plain', 'climb'], LONG = ['infinite', 'plain', 'climb'], modeOf = d => MODES.includes(d.mode) ? d.mode : 'infinite', boardOf = run => run.mode === 'daily' ? run.seed : run.mode;
function newRun(mode, token, name, seed) {
  seed = seed || (mode === 'daily' ? 'daily:' + S.today() : mode + ':' + crypto.randomBytes(9).toString('hex'));
  return { mode, token, name, seed, born: Date.now(), i: 0, life: S.start(seed), cleared: 0, clearedMs: 0, ms: 0, log: [], rows: [], lines: {}, x: [], phase: null, sub: null, socket: null, timer: null, used: Date.now() };
}
function runNext(run) {
  run.i++; run.sub = run.draft = null; run.x = []; run.result = null; run.p = S.puzzle(run.seed, run.i);
  if (run.p.card.id === 'plain') runSolve(run); else { run.phase = 'intro'; run.deadline = null; }   // read the new rule before the clock starts
}
function runSolve(run) {
  run.phase = 'solve'; run.total = S.seconds(run.seed, run.i) * 1000; run.began = Date.now(); run.deadline = run.began + wait(run.total);
  const i = run.i; clearTimeout(run.timer); run.timer = setTimeout(() => { if (run.phase === 'solve' && run.i === i) { runScore(run); sendRun(run); } }, wait(run.total));
}
function runScore(run) {
  if (run.phase !== 'solve') return; clearTimeout(run.timer);
  if (!run.sub && run.draft) { const r = S.check(run.p, run.draft); if (!r.err) run.sub = { ...r.sub, auto: true }; }   // never submitted: their nearest number counts
  const g = S.points(run.seed, run.i, run.sub), before = run.life, ms = Math.min(run.total, Math.max(500, Math.round((Date.now() - run.began) * SPEED)));
  run.life = S.after(run.seed, before, g.total); run.ms += ms; if (run.life > 0) { run.cleared = run.i; run.clearedMs = run.ms; }
  run.log.push({ t: run.sub && run.sub.tree, ms, ...(run.x.length ? { x: run.x } : {}) });
  run.result = { ...g, before, after: run.life, sub: run.sub, best: S.best(run.p) };
  run.rows.push({ i: run.i, targets: run.p.targets, card: run.p.card.name, text: run.sub && run.sub.text, value: run.sub && run.sub.value, distance: run.sub && run.sub.distance, total: g.total });
  run.phase = 'reveal'; run.last = S.ended(run.seed, run.life, run.i); if (run.last || S.isInfinite(run.seed)) runRecord(run); keepRun(run);
}
// Saved after every puzzle, one save at a time.
function keepRun(run) { const r = { v: 3, born: run.born, seed: run.seed, log: run.log, name: run.name, cleared: run.cleared, life: run.life, over: !!run.last, stop: !!run.stopped }; run.keeping = Promise.resolve(run.keeping).then(() => boards.saveRun(run.mode, run.token, r)); }
function runRecord(run) {   // in infinite mode the best streak so far counts, even while it goes on
  run.saved = boards.add(boardOf(run), run.token, { name: run.name, score: run.life, cleared: run.cleared, ms: S.isInfinite(run.seed) ? run.clearedMs : run.ms }).catch(e => console.error(e)); }
// How every puzzle of a day could be solved exactly, with as few cards as possible. Only for a day that is over, or a player who has finished it.
const solved = new Map();
function answers(seed) {
  if (!solved.has(seed)) { if (solved.size > 4) solved.clear(); solved.set(seed, Array.from({ length: S.R.dailyPuzzles }, (_, j) => { const p = S.puzzle(seed, j + 1), b = C.best(p.hand, p.targets, p.suit, p.card.mods); return { i: j + 1, targets: p.targets, card: p.card.id === 'plain' ? '' : p.card.name, hand: p.hand, used: C.evaluate(b.tree, p.hand, p.card.mods).used.map(c => c.id), text: C.text(b.tree, p.hand) }; })); }
  return solved.get(seed);
}
function runView(run) {
  const p = run.p, hidden = run.phase === 'intro', c = p.card;
  return {
    version: VERSION, solo: true, mode: run.mode, key: run.seed + '/' + run.i, seed: run.seed, round: run.i, rounds: run.mode === 'daily' ? S.R.dailyPuzzles : 0, phase: run.phase, last: !!run.last,
    you: 'me', players: [{ id: 'me', name: run.name, chips: run.life, online: true }], order: ['me'], life: run.life, start: S.start(run.seed), born: run.born, cleared: run.cleared, ms: run.ms, rules: { ...S.R, ...S.pay(run.seed, run.i) }, nextPay: S.pay(run.seed, run.i + 1), bonus: hidden ? null : p.bonus, level: S.level(run.seed, run.i), nextLevel: S.level(run.seed, run.i + 1), stopped: !!run.stopped,
    mystery: { id: c.id, name: c.name, rule: c.rule, mods: c.mods }, targets: hidden ? null : p.targets, suit: hidden ? null : p.suit, hand: hidden ? [] : p.hand, handSize: S.HAND, shared: null,
    left: run.phase === 'solve' ? Math.max(0, run.deadline - Date.now()) : null, total: run.phase === 'solve' ? run.total : null, lines: !S.LINES(run.seed).length ? null : Object.fromEntries(S.LINES(run.seed).map(k => [k, run.lines[k] || 0])), solver: true, done: false, ready: false, feedAt: 0, feed: [],
    sub: run.sub && { text: run.sub.text, value: run.sub.value, distance: run.sub.distance, cards: run.sub.cards, bonus: run.sub.bonus }, result: run.result, rows: run.phase === 'over' ? run.rows : null, answers: run.phase === 'over' && run.mode === 'daily' ? answers(run.seed) : null,
    log: run.phase === 'reveal' || run.phase === 'over' ? run.log : null, next: S.untilTomorrow(),
  };
}
function sendRun(run) { run.used = Date.now(); if (run.socket) run.socket.emit('state', runView(run)); }
// A run the server has forgotten (it restarts when nobody plays) comes back from the answers kept on the player's device.
function rebuild(mode, token, name, d) {
  if (d.v !== 3) return null;   // from before the scoring changed
  const seed = String(d.seed || ''); if (mode === 'daily' ? !/^daily:\d{4}-\d\d-\d\d$/.test(seed) || seed !== 'daily:' + S.today() : !new RegExp('^' + mode + ':[0-9a-f]{18}$').test(seed)) return null;
  const r = S.replay(seed, d.log); if (!r) return null;
  const run = newRun(mode, token, name, seed); Object.assign(run, { born: Number.isSafeInteger(d.born) && d.born > 0 ? Math.min(d.born, Date.now()) : 1, i: r.rows.length, life: r.life, cleared: r.cleared, clearedMs: r.clearedMs, ms: r.ms, last: r.over, lines: r.lines, log: r.rows.map(x => ({ t: x.sub && x.sub.tree, ms: x.ms, ...(x.x.length ? { x: x.x } : {}) })) });
  run.rows = r.rows.map(x => { const p = S.puzzle(seed, x.i); return { i: x.i, targets: p.targets, card: p.card.name, text: x.sub && x.sub.text, value: x.sub && x.sub.value, distance: x.sub && x.sub.distance, total: x.gain.total }; });
  if (run.i) { const x = r.rows[run.i - 1]; run.p = x.p; run.sub = x.sub; run.phase = 'reveal'; run.result = { ...x.gain, before: run.i > 1 ? r.rows[run.i - 2].life : S.start(seed), after: run.life, sub: x.sub, best: S.best(run.p) }; }
  if (d.stop && mode === 'climb' && run.i && !run.last) { run.last = run.stopped = true; run.phase = 'over'; }
  if (run.last || S.isInfinite(seed) && run.cleared) runRecord(run);
  return run;
}
// The newest of two saves: the run that began later, or the same run with more answers.
const newer = (a, b) => !b ? a : !a ? b : a.seed === b.seed ? ((b.log || []).length > (a.log || []).length ? b : a) : (b.born || 0) > (a.born || 0) ? b : a;
setInterval(() => { for (const [k, r] of runs) if (Date.now() - r.used > RUN_IDLE_MS && !r.socket) { clearTimeout(r.timer); runs.delete(k); } }, 3600000).unref();

const tries = [];   // when save codes were tried, by anyone
io.on('connection', socket => {
  let room = null, seat = null, run = null, mine = 0;
  const fail = m => socket.emit('oops', m);
  const attach = (r, s) => { if (s.socket && s.socket !== socket) { s.socket.emit('replaced'); s.socket.disconnect(true); } room = r; seat = s; s.socket = socket; s.fed = 0; clearTimeout(r.emptyTimer); clearTimeout(s.dropTimer); };
  const on = (name, fn) => socket.on(name, d => { const bad = e => { console.error(name, e); fail('Something went wrong. Try that again.'); }; try { const r = fn(d && typeof d === 'object' ? d : {}); if (r && r.catch) r.catch(bad); } catch (e) { bad(e); } });

  const create = d => { const r = { code: newCode(), seats: [], game: null, timers: [], ready: new Set(), maxBet: cfg.maxBet, mode: cfg.mode, rounds: cfg.rounds }; rooms[r.code] = r; attach(r, addSeat(r, d, socket)); };
  // playing alone
  const tokenOf = d => TOKEN.test(d.token) ? d.token : null;
  const dropRun = () => { if (run && run.socket === socket) run.socket = null; run = null; };
  const hold = r => { dropRun(); if (r.socket && r.socket !== socket) r.socket.emit('replaced'); run = r; r.socket = socket; runs.set(r.mode + ':' + r.token, r); };
  // start: begin, or carry on with a run that isn't finished. d.saved = { seed, log } from the device.
  on('alone', async d => {
    const mode = modeOf(d), token = tokenOf(d); if (room || !token) return; const k = mode + ':' + token;
    // resume means the page lost its connection, so carry on whatever it was showing
    const stale = r => r && !d.resume && (mode === 'daily' ? r.seed !== 'daily:' + S.today() : r.last);
    let r = runs.get(k); if (stale(r)) r = null;
    if (d.fresh && mode !== 'daily') { if (r) { clearTimeout(r.timer); r.phase = 'over'; r.last = true; } r = newRun(mode, token, plainName(d.name)); keepRun(r); }   // the page has asked them twice
    if (!r) {
      const kept = (await boards.savedRuns(token, [mode]))[0], own = d.saved && typeof d.saved === 'object' && Array.isArray(d.saved.log) ? d.saved : null, first = newer(kept, own); if (runs.get(k) && !stale(runs.get(k))) r = runs.get(k);
      for (const x of r ? [] : [first, first === kept ? own : kept]) if (x && !r) { r = rebuild(mode, token, plainName(d.name || x.name), x); if (r && stale(r)) { r = null; break; } }   // a finished run is not undone by an older save
    }
    if (!r && mode === 'daily' && await boards.get('daily:' + S.today(), token)) return socket.emit('played');
    if (!r) { if (d.resume) return socket.emit('rejoinFail'); r = newRun(mode, token, plainName(d.name)); }
    if (d.name && !r.last) r.name = plainName(d.name);
    hold(r); if (!r.phase) runNext(r); else if (r.last && r.phase === 'reveal' && !d.resume) r.phase = 'over'; sendRun(r);
  });
  // scores this device remembers, in case the server has forgotten them
  on('remember', d => {
    const token = tokenOf(d); if (!token || !Array.isArray(d.runs)) return;
    for (const x of d.runs.slice(0, 4)) { if (!x || typeof x !== 'object') continue; const mode = modeOf(x), mine = runs.get(mode + ':' + token); if (mine && mine.seed === x.seed) continue; const r = rebuild(mode, token, plainName(x.name), x); if (r && mode === 'daily' && !mine) runs.set(mode + ':' + token, r); }
  });
  // What this player has going, for the home screen: { mode: { cleared, life, born, over, best } }
  on('mine', async d => {
    const token = tokenOf(d); if (!token) return; const kept = await boards.savedRuns(token, LONG), out = {}; let name = '';
    for (let i = 0; i < LONG.length; i++) { const m = LONG[i], live = runs.get(m + ':' + token), x = live || kept[i], b = await boards.get(m, token); if (x && x.name) name = name || x.name; out[m] = { ...(x ? { cleared: x.cleared, life: x.life, born: x.born, n: x.log.length, over: !!(live ? live.last : x.over) } : { over: true }), best: b ? b.cleared : 0 }; }
    socket.emit('mine', { runs: out, name, lasting: boards.lasting });
  });
  // save codes: one per player, to carry on from another phone
  on('code', async d => { const token = tokenOf(d); if (!token) return; let code = null; if (boards.lasting) try { code = await boards.codeFor(token); } catch (e) { console.error(e.message); } socket.emit('code', { code }); });
  on('useCode', async d => {
    const code = String(d.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), now = Date.now(); while (tries.length && now - tries[0] > 60000) tries.shift();
    if (code.length !== 10) return socket.emit('coded', { error: 'A save code has 10 letters and numbers.' });
    if (++mine > 10 || tries.length >= 60) return socket.emit('coded', { error: 'Too many tries. Wait a minute, then reload the page.' }); tries.push(now);
    let token = null; try { token = await boards.tokenFor(code); } catch (e) { return socket.emit('coded', { error: 'Can’t reach the saved games right now. Try again soon.' }); }
    socket.emit('coded', token ? { token } : { error: 'No player has that code. Check it and try again.' });
  });
  on('answers', async d => {
    const token = tokenOf(d); if (!token) return; const y = d.which === 'yesterday', seed = 'daily:' + S.today(Date.now() - (y ? 86400000 : 0)), r = runs.get('daily:' + token);
    if (!y && !(r && r.seed === seed && r.last) && !await boards.get(seed, token)) return socket.emit('answers', { none: true });
    socket.emit('answers', { which: y ? 'yesterday' : 'daily', list: answers(seed) });
  });
  on('board', async d => {
    const token = tokenOf(d), day = S.today(d.which === 'yesterday' ? Date.now() - 86400000 : Date.now()), which = ['yesterday', ...MODES].includes(d.which) ? d.which : 'daily';
    if (run && run.saved) await run.saved;
    socket.emit('board', { which, day, next: S.untilTomorrow(), puzzles: S.R.dailyPuzzles, ...await boards.view(LONG.includes(which) ? which : 'daily:' + day, token) });
  });
  function runAct(d) {
    if (d.type === 'submit' && run.phase === 'solve') { if (d.tree === null) run.sub = null; else { const r = S.check(run.p, d.tree); if (r.err) return fail(r.err); run.sub = r.sub; } }
    else if (d.type === 'draft') { if (run.phase === 'solve') run.draft = d.tree || null; return; }
    else if (d.type === 'life') {
      if (run.phase !== 'solve' || !S.LINES(run.seed).includes(d.kind)) return; if (run.lines[d.kind]) return fail('You’ve used that one');
      run.lines[d.kind] = run.i; run.x.push(d.kind); run.p = S.extend(run.seed, S.puzzle(run.seed, run.i), run.x);
    }
    else if (d.type === 'done' && run.phase === 'solve') { if (run.sub) runScore(run); }
    else if (d.type === 'ready' && run.phase === 'intro') runSolve(run);
    else if (d.type === 'ready' && run.phase === 'reveal') { if (run.last) run.phase = 'over'; else runNext(run); }
    else if (d.type === 'stop' && run.mode === 'climb' && run.phase === 'reveal' && !run.last) { run.last = run.stopped = true; run.phase = 'over'; runRecord(run); keepRun(run); }   // only between puzzles
    else return;
    sendRun(run);
  }

  on('create', d => { if (room) return; dropRun(); create(d); sendRoom(room); });
  on('solo', d => { if (room) return; dropRun(); create(d); for (let i = 0; i < 3; i++) addBot(room); sendRoom(room); });
  on('join', d => {
    if (room) return; dropRun();
    const r = rooms[String(d.code || '').toUpperCase().trim()]; if (!r) return fail('No table with that code. Check it and try again.');
    const old = d.token && r.seats.find(s => !s.bot && s.token === d.token);
    if (old) { attach(r, old); sendRoom(r); if (r.game) { const p = r.paused; r.paused = false; tick(r, p); } return; }
    if (r.game) return fail('That game has already started.');
    if (r.seats.length >= cfg.maxPlayers) return fail('That table is full.');
    attach(r, addSeat(r, d, socket)); sendRoom(r);
  });
  on('rejoin', d => {
    if (room) return;
    const r = rooms[String(d.code || '').toUpperCase()], s = r && d.token && r.seats.find(s => !s.bot && s.token === d.token);
    if (!s) return socket.emit('rejoinFail');
    attach(r, s); sendRoom(r); if (r.game) { const p = r.paused; r.paused = false; tick(r, p); }
  });
  on('addBot', () => { if (room && !room.game && room.seats.length < cfg.maxPlayers) { addBot(room); sendRoom(room); } });
  on('maxBet', d => { if (room && !room.game && cfg.maxBets.includes(d.n)) { room.maxBet = d.n; sendRoom(room); } });
  on('mode', d => { if (room && !room.game && ['points', 'betting'].includes(d.mode)) { room.mode = d.mode; sendRoom(room); } });
  on('rounds', d => { if (room && !room.game && Number.isInteger(d.n) && d.n >= cfg.minRounds && d.n <= cfg.maxRounds) { room.rounds = d.n; sendRoom(room); } });
  on('removeBot', d => { if (room && !room.game) { room.seats = room.seats.filter(s => !(s.bot && s.id === d.id)); sendRoom(room); } });
  on('start', () => { if (!room || room.game) return; if (room.seats.length < cfg.minPlayers) return fail('You need at least ' + cfg.minPlayers + ' players. Add a computer player.'); start(room); });
  on('again', () => { if (room && room.game && room.game.phase === 'over') backToLobby(room); });
  on('botify', d => {
    const s = room && room.game && room.seats.find(x => x.id === d.id); if (!s || s.bot || s.socket) return;
    s.bot = true; s.token = null; const p = G.byId(room.game, s.id); p.bot = true; G.say(room.game, 'A computer player takes over for ' + p.name + '.');
    const g = room.game;
    if (g.turn === p.id) return tick(room, true);            // restart the clock so the bot takes this turn
    if (g.phase === 'pass' && !p.folded && !p.passId) G.choosePass(g, p, B.spare(g, p).id);
    if (g.phase === 'claim' && p.claim === null) G.claim(g, p, B.claim(g, p));
    if (g.phase === 'solve') { if (!g.lateDue) queueBots(room); maybeAllDone(room); }
    maybeAllReady(room); tick(room);
  });
  on('act', d => {
    if (!room && run) return runAct(d);
    if (!room || !room.game) return;
    const g = room.game, p = G.byId(g, seat.id); let err = null;
    switch (d.type) {
      case 'ready': room.ready.add(seat.id); maybeAllReady(room); break;
      case 'bet': err = G.bet(g, p, d.what, d.to); break;
      case 'choose': G.choose(g, p, d.play); room.ready.add(seat.id); maybeAllReady(room); break;
      case 'bid': err = G.bid(g, p, d.value === null ? null : d.value); break;
      case 'claim': err = G.claim(g, p, d.yes); break;
      case 'back': err = G.back(g, p, d.id || null); break;
      case 'pass': err = G.choosePass(g, p, d.id); break;
      case 'submit': err = G.submit(g, p, d.tree); break;
      case 'draft': G.setDraft(g, p, d.tree); showPeekers(room, p.id); return;   // private, and nothing changes for anyone
      case 'life': err = G.lifeline(g, p, d.kind, d.id); if (!err && d.kind === 'peek') later(room, cfg.peekSeconds * 1000 + 50, () => { if (seat && seat.socket) seat.socket.emit('state', view(room, seat)); }); break;
      case 'done': G.setDone(g, p, d.on); maybeAllDone(room); break;
      default: return;
    }
    if (err) fail(err); tick(room);
  });
  function gone(leaving) {
    if (!room || !seat || seat.socket !== socket) { room = seat = null; return; }
    const r = room, s = seat; room = seat = null; s.socket = null;
    if (!r.game) {
      const drop = () => { if (s.socket || r.game) return; r.seats = r.seats.filter(x => x !== s); if (!r.seats.some(x => !x.bot)) delete rooms[r.code]; else sendRoom(r); };
      if (leaving) drop(); else { s.dropTimer = setTimeout(drop, LOBBY_GRACE_MS); sendRoom(r); }
      return;
    }
    if (!humans(r).length) r.emptyTimer = setTimeout(() => { clear(r); delete rooms[r.code]; }, EMPTY_ROOM_MS);
    maybeAllReady(r); maybeAllDone(r); tick(r);
  }
  on('leave', () => { dropRun(); gone(true); socket.emit('left'); });
  socket.on('disconnect', () => { dropRun(); gone(false); });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Near Enough v' + VERSION + ' on port ' + PORT));
