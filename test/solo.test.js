'use strict';
const assert = require('assert'), http = require('http'), path = require('path'), { spawn, execFileSync } = require('child_process');
const S = require('../game/solo'), C = require('../game/core'); let n = 0; const ok = (x, m) => { assert(x, m); n++; };
// the same day gives the same puzzles, in any process
const show = seed => [1, 2, 3, 4, 5].map(i => { const p = S.puzzle(seed, i); return p.card.id + ' ' + p.targets.join('/') + ' ' + p.hand.map(c => c.v + c.s).join(' '); }).join('\n');
const other = execFileSync(process.execPath, ['-e', `const S=require(${JSON.stringify(path.join(__dirname, '../game/solo'))});S.puzzle('daily:2026-12-25',4);console.log([1,2,3,4,5].map(i=>{const p=S.puzzle('daily:2026-12-25',i);return p.card.id+' '+p.targets.join('/')+' '+p.hand.map(c=>c.v+c.s).join(' ')}).join('\\n'))`]).toString().trim();
assert.equal(show('daily:2026-12-25'), other); n++; ok(show('daily:2026-12-25') !== show('daily:2026-12-26'));
// every puzzle is fair: 2 big, 3 small, exact possible, never with only 1 or 2 cards; new rules on 3 and 5
for (let d = 1; d <= 60; d++) { const seed = 'daily:2027-01-' + d; for (let i = 1; i <= 5; i++) { const p = S.puzzle(seed, i), b = C.best(p.hand, p.targets, p.suit, p.card.mods); ok(b.key[0] === 0 && b.used.length >= 3); ok(p.hand.filter(c => c.v >= 10).length === 2 && p.hand.length === 5); ok((p.card.id !== 'plain') === (i === 3 || i === 5)); ok(S.best(p).points >= 15); } ok(S.puzzle(seed, 3).card !== S.puzzle(seed, 5).card); }
// points: [distance, cards, joins, price] -> total
for (const [d, cards, joins, price, want] of [[0, 5, 1, 0, 15], [0, 3, 1, 0, 21], [0, 3, 0, 0, 26], [0, 5, 0, 0, 20], [0, 1, 0, 0, 27], [1, 5, 1, 0, 5], [1, 5, 0, 0, 5], [2, 3, 1, 0, 6], [5, 5, 1, 0, 1], [5, 2, 1, 0, 4], [6, 2, 1, 0, -6], [15, 5, 0, 0, -15], [20, 1, 0, 0, -20], [400, 1, 0, 0, -20], [0, 3, 1, 7, 14], [6, 2, 1, 4, -10]]) { assert.equal(C.soloPoints(S.R, { distance: d, cards, joins }, 5, price).total, want, [d, cards, joins].join()); n++; }
ok(C.soloPoints(S.R, null, 5, 3).total === -23);
// closer always beats further, whatever the bonuses
ok(C.soloPoints(S.R, { distance: 0, cards: 5, joins: 1 }, 5, 0).total > C.soloPoints(S.R, { distance: 1, cards: 1, joins: 0 }, 5, 0).total);
// the best answer really is the best: compare with every answer the solver knows for each set of cards
for (let d = 0; d < 40; d++) { const p = S.puzzle('daily:q' + d, 1 + d % 5), b = S.best(p); for (let m = 1; m < 32; m++) { const h = p.hand.filter((_, i) => m >> i & 1); if (h.length < (p.card.mods.minCards || 1) || h.length > (p.card.mods.maxCards || 5)) continue; const x = C.best(h, p.targets, 'S', { ...p.card.mods, minCards: h.length, maxCards: h.length }); if (!x) continue; const k = S.check(p, x.tree); ok(!k.err && C.soloPoints(S.R, k.sub, 5, 0).worth <= b.points); } }
ok(S.after(28, 7) === 35 && S.after(4, -15) === 0);
assert.deepEqual([1, 2, 3, 4, 11, 40].map(i => S.price('run:a', i)), [1, 1, 2, 2, 6, 20]); n++;
assert.deepEqual([1, 3, 4, 27, 28, 90].map(i => [S.level('climb:a', i), S.price('climb:a', i), S.seconds('climb:a', i)]), [[1, 2, 90], [1, 2, 90], [2, 4, 90], [9, 18, 60], [10, 20, 45], [10, 20, 45]]); n++; ok(S.price('daily:a', 5) === 0);
// the climb gets harder: the easiest exact answer takes more steps
{ const mean = L => { let t = 0; for (let k = 0; k < 20; k++) { const p = S.puzzle('climb:t' + k, L * 3); t += S.stepsFor(p, p.card.mods); ok(C.best(p.hand, p.targets, 'S', p.card.mods).key[0] === 0); } return t / 20; }, m = [1, 4, 8, 10].map(mean); ok(m[0] === 1 && m[0] < m[1] && m[1] < m[2] && m[2] < m[3] + .5, m.join()); }
// playing answers again gives the same score; impossible lists are refused
const perfect = (seed, k) => Array.from({ length: k }, (_, j) => { const p = S.puzzle(seed, j + 1); return { t: C.best(p.hand, p.targets, p.suit, p.card.mods).tree, ms: 20000 }; });
const seed = 'daily:' + S.today(), log = perfect(seed, 5), r = S.replay(seed, log);
ok(r.over && r.cleared === 5 && r.ms === 100000 && r.life > 100); ok(!S.replay(seed, log.slice(0, 3)).over); ok(S.replay(seed, log.concat(log[0])) === null); ok(S.replay(seed, [log[1]]) === null); ok(S.replay(seed, [{ t: null }, { t: null }, { t: null }]) === null, 'out after two misses'); ok(S.replay(seed, [{ t: null }, { t: null }]).over);
ok(S.replay('run:abc', perfect('run:abc', 12)).cleared === 12);

// the whole thing over the network, with a stand-in database
const io = (() => { try { return require('socket.io-client').io; } catch (e) { return null; } })();
if (!io) { console.log('solo: ' + n + ' checks passed (network part skipped: npm i --no-save socket.io-client)'); process.exit(); }
const sleep = ms => new Promise(f => setTimeout(f, ms)), hex = c => c.repeat(32), hash = {}; let dbDown = false;
const db = http.createServer((q, a) => { let b = ''; q.on('data', x => b += x).on('end', () => { if (dbDown) { a.statusCode = 500; return a.end('{"error":"down"}'); } assert.equal(q.headers.authorization, 'Bearer k'); const [c, k, f, v] = JSON.parse(b); let result = 1; if (c === 'HSET') (hash[k] = hash[k] || {})[f] = v; if (c === 'HGETALL') result = Object.entries(hash[k] || {}).flat(); a.end(JSON.stringify({ result })); }); }).listen(3921);
const boot = async (port, withDb) => { const p = spawn(process.execPath, [path.join(__dirname, '../server.js')], { env: { ...process.env, PORT: port, ...(withDb ? { UPSTASH_REDIS_REST_URL: 'http://localhost:3921', UPSTASH_REDIS_REST_TOKEN: 'k' } : { UPSTASH_REDIS_REST_URL: '' }) } }); p.stderr.on('data', d => { if (!/Database/.test(d)) console.log('SERVER ' + d); }); await sleep(900); return p; };
const join = port => { const s = io('http://localhost:' + port); s.on('state', x => { s.st = x; }); for (const e of ['board', 'played', 'oops', 'rejoinFail', 'left', 'replaced']) s.on(e, x => { s[e + '_'] = x === undefined ? true : x; }); return s; };
const board = async (s, which, token) => { s.board_ = null; s.emit('board', { which, token }); await sleep(150); return s.board_; };
const answer = st => C.best(st.hand, st.targets, 'S', st.mystery.mods).tree;
async function play(s, k, how = answer) { for (let i = 0; i < k; i++) { if (s.st.phase === 'intro') { ok(s.st.targets === null && !s.st.hand.length, 'nothing shown before ready'); s.emit('act', { type: 'ready' }); await sleep(40); } ok(s.st.phase === 'solve'); s.emit('act', { type: 'submit', tree: how(s.st) }); await sleep(30); s.emit('act', { type: 'done' }); await sleep(50); ok(s.st.phase === 'reveal'); if (i < k - 1) { s.emit('act', { type: 'ready' }); await sleep(50); } } }
(async () => {
  let srv = await boot(3920, true); ok((await (await fetch('http://localhost:3920/health')).json()).scores === 'saved'); const A = join(3920), B = join(3920);
  A.emit('alone', { mode: 'daily', token: hex('a'), name: 'Ann<b>' }); B.emit('alone', { mode: 'daily', token: hex('b'), name: 'Bo' }); await sleep(200);
  assert.deepEqual([A.st.targets, A.st.hand], [B.st.targets, B.st.hand]); n++; ok(!JSON.stringify(A.st).includes(hex('a')));
  A.emit('act', { type: 'done' }); await sleep(30); ok(A.st.phase === 'solve', 'cannot lock in nothing');
  A.emit('act', { type: 'submit', tree: { n: ['p1c0', 'p1c0'] } }); await sleep(30); ok(A.oops_);
  await play(A, 5); ok(A.st.last && A.st.life > 100 && A.st.cleared === 5); const aScore = A.st.life; A.emit('act', { type: 'ready' }); await sleep(40); ok(A.st.phase === 'over' && A.st.rows.length === 5);
  await play(B, 1); B.emit('act', { type: 'ready' }); await sleep(50); await play(B, 1, st => ({ n: [st.hand[4].id] })); ok(!B.st.last); const bLife = B.st.life;
  let b = await board(A, 'daily', hex('a')); ok(b.rows.length === 1 && b.rows[0].you && b.rows[0].score === aScore && b.rows[0].name === 'Annb', JSON.stringify(b.rows)); ok(b.lasting && !JSON.stringify(b).includes(hex('a')));
  A.emit('alone', { mode: 'daily', token: hex('a'), name: 'Ann' }); await sleep(80); ok(A.st.phase === 'over', 'one go a day');
  // solo run
  const D = join(3920); D.emit('alone', { mode: 'run', token: hex('d'), name: 'Di' }); await sleep(150); await play(D, 6); ok(D.st.price === 3 && D.st.nextPrice === 4 && D.st.cleared === 6 && D.st.life > 100); const dLife = D.st.life; const dRun = { seed: D.st.seed, log: D.st.log };
  // the server restarts: scores come back from the database, unfinished runs from the device
  const bSaved = { seed: B.st.seed, log: B.st.log }; srv.kill(); A.close(); B.close(); D.close(); await sleep(200); srv = await boot(3922, true);
  const A2 = join(3922), B2 = join(3922), D2 = join(3922); await sleep(100); b = await board(A2, 'daily', hex('a')); ok(b.rows.length === 1 && b.rows[0].score === aScore, 'score survives a restart');
  A2.emit('alone', { mode: 'daily', token: hex('a'), name: 'Ann' }); await sleep(120); ok(A2.played_, 'still one go after a restart');
  { B2.emit('alone', { mode: 'daily', token: hex('b'), name: 'Bo', resume: true, saved: bSaved }); await sleep(120); ok(B2.st.life === bLife && B2.st.round === 2 && B2.st.phase === 'reveal'); }
  D2.emit('alone', { mode: 'run', token: hex('d'), name: 'Di', resume: true, saved: dRun }); await sleep(120); ok(D2.st.cleared === 6 && D2.st.round === 6); D2.emit('act', { type: 'stop' }); await sleep(80); ok(D2.st.phase === 'over' && D2.st.stopped); b = await board(D2, 'run', hex('d')); ok(b.rows[0].cleared === 6 && b.rows[0].score === dLife);
  D2.emit('act', { type: 'stop' }); D2.emit('act', { type: 'ready' }); await sleep(40); ok(D2.st.phase === 'over', 'a stopped run stays stopped');
  D2.emit('alone', { mode: 'run', token: hex('d'), name: 'Di' }); await sleep(100); ok(D2.st.round === 1 && D2.st.seed !== dRun.seed, 'a new run after the old one ends'); D2.emit('act', { type: 'stop' }); await sleep(40); ok(D2.st.phase === 'solve', 'no stopping in the middle of a puzzle');
  await play(D2, 2, st => ({ n: [st.hand[4].id] })).catch(() => {}); ok(D2.st.last && D2.st.life === 0); b = await board(D2, 'run', hex('d')); ok(b.rows.length === 1 && b.rows[0].score === dLife, 'running out never replaces a banked score');
  const K = join(3922); K.emit('alone', { mode: 'climb', token: hex('c'), name: 'Kim' }); await sleep(100); ok(K.st.level === 1 && K.st.price === 2); await play(K, 4); ok(K.st.level === 2 && K.st.cleared === 4); K.emit('act', { type: 'stop' }); await sleep(60); b = await board(K, 'climb', hex('c')); ok(b.rows[0].cleared === 4 && b.rows[0].you); K.close();
  D2.emit('alone', { mode: 'run', token: hex('e'), name: 'x', saved: { seed: 'run:' + '0'.repeat(18), log: 'junk' } }); await sleep(80); ok(D2.st.round === 1); D2.emit('alone', { mode: 'daily', token: 'short' }); D2.emit('board', null); D2.emit('remember', { token: hex('e'), runs: [null, { mode: 'daily', seed: 'daily:1999-01-01', log: [] }] }); await sleep(60);
  srv.kill(); A2.close(); B2.close(); D2.close();
  // no database: the device puts today's score back. Database down: play still works
  srv = await boot(3923, false); const E = join(3923); await sleep(100); E.emit('remember', { token: hex('a'), runs: [{ mode: 'daily', name: 'Ann', seed, log }, { mode: 'run', name: 'Ann', ...dRun, stop: true }, { mode: 'climb', name: 'Ann', seed: 'climb:' + '1'.repeat(18), log: [] }] }); await sleep(350); ok((await board(E, 'run', hex('a'))).rows[0].score === dLife); b = await board(E, 'daily', hex('a')); ok(b.rows.length === 1 && !b.lasting && b.rows[0].score === r.life); E.close(); srv.kill();
  dbDown = true; srv = await boot(3924, true); ok((await (await fetch('http://localhost:3924/health')).json()).scores === 'database not reachable'); const F = join(3924); F.emit('alone', { mode: 'daily', token: hex('f'), name: 'Flo' }); await sleep(250); await play(F, 5); b = await board(F, 'daily', hex('f')); ok(b.rows.length === 1); F.close(); srv.kill();
  // time runs out on its own
  console.log('solo: ' + n + ' checks passed, scores survive a restart'); db.close(); process.exit();
})().catch(e => { console.error(e); process.exit(1); });
