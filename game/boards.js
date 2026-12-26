// NEAR ENOUGH: leaderboards. Kept in memory, and in a free Upstash Redis database when its two settings are present
// (UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN). Without them a restart empties the boards, and each
// player's own device puts their score back the next time they visit.
'use strict';
const crypto = require('crypto'), S = require('./solo');
const URL_ = process.env.UPSTASH_REDIS_REST_URL, KEY = process.env.UPSTASH_REDIS_REST_TOKEN, KEEP_DAYS = 60, KEYS = 'ne3:';   // a new number starts fresh boards, for when the scoring changes
const keyOf = name => KEYS + (name === 'climb' ? 'climb2' : name);   // climb2: scores since its cost to play went
const lasting = !!(URL_ && KEY), boards = new Map();   // name -> { rows: Map(token -> record), loaded }
async function db(...cmd) {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(6000) });
  const j = await r.json(); if (!r.ok || j.error) throw new Error('Database: ' + (j.error || r.status)); return j.result;
}
const better = (name, a, b) => S.rank(name)(a, b) < 0;
const daily = name => name.startsWith('daily:');
// The board, with what the database holds added the first time. If the database can't be reached, play goes on.
async function load(name) {
  let b = boards.get(name); if (!b) { b = { rows: new Map(), loaded: !lasting, wait: null, tried: 0 }; boards.set(name, b); }
  if (!b.loaded && !b.wait && Date.now() - b.tried > 15000) {
    b.tried = Date.now();
    b.wait = db('HGETALL', keyOf(name)).then(flat => {
      for (let i = 0; i < flat.length; i += 2) { let r; try { r = JSON.parse(flat[i + 1]); } catch (e) { continue; } const mine = b.rows.get(flat[i]); if (!mine || daily(name) || better(name, r, mine)) b.rows.set(flat[i], r); }
      b.loaded = true;
    }).catch(e => console.error(e.message)).finally(() => { b.wait = null; });
  }
  if (b.wait) await b.wait;
  return b;
}
// rec: { name, score, cleared, ms }. One result a day in the daily; your best in the others. Returns the record that stands.
async function add(name, token, rec) {
  const b = await load(name), old = b.rows.get(token);
  if (old && (daily(name) || !better(name, rec, old))) return old;
  b.rows.set(token, rec);
  if (lasting) db('HSET', keyOf(name), token, JSON.stringify(rec)).then(() => daily(name) && db('EXPIRE', keyOf(name), KEEP_DAYS * 86400)).catch(e => console.error(e.message));
  for (const k of boards.keys()) if (daily(k) && k < 'daily:' + S.today(Date.now() - 3 * 86400000)) boards.delete(k);
  return rec;
}
const get = async (name, token) => (await load(name)).rows.get(token) || null;
// What anyone may see: names and results, never tokens.
// better: how many percent of the other players this one is ahead of (level players are not beaten), or null when alone.
const listed = (name, r) => daily(name) || r.cleared > 0;
async function view(name, token, top = 20) {
  const b = await load(name), by = S.rank(name), all = [...b.rows.entries()].sort((x, y) => by(x[1], y[1])), rows = [], own = b.rows.get(token); let place = 0, mine = null;
  all.forEach(([t, r], i) => { if (!i || by(all[i - 1][1], r) !== 0) place = i + 1; if (!listed(name, r)) return; const row = { place, name: r.name, score: r.score, cleared: r.cleared, ms: r.ms, you: t === token }; if (row.you) mine = row; if (i < top) rows.push(row); });
  if (mine && !rows.includes(mine)) rows.push(mine);
  const better = mine && all.length > 1 ? Math.floor(100 * all.filter(([, r]) => by(own, r) < 0).length / (all.length - 1)) : null;
  return { rows, total: all.length, better, lasting };
}
// Runs that aren't finished, so a streak doesn't depend on one phone or on this server staying awake. { born, seed, log, name, cleared, life, over }
const runKey = (mode, token) => KEYS + 'go:' + mode + ':' + token, YEAR = 365 * 86400;
const saveRun = (mode, token, r) => lasting ? db('SET', runKey(mode, token), JSON.stringify(r), 'EX', mode === 'daily' ? 2 * 86400 : YEAR).catch(e => console.error(e.message)) : null;
async function savedRuns(token, modes) {
  const none = modes.map(() => null); if (!lasting) return none;
  try { return (await db('MGET', ...modes.map(m => runKey(m, token)))).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }); } catch (e) { console.error(e.message); return none; }
}
// A save code stands for a player, to carry on from another phone. Each player keeps the same one.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
async function codeFor(token) {
  const old = await db('GET', KEYS + 'codeof:' + token); if (old) return old;
  const code = Array.from({ length: 10 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
  if (!await db('SET', KEYS + 'codeof:' + token, code, 'NX')) return db('GET', KEYS + 'codeof:' + token);   // two at once: the first one stands
  await db('SET', KEYS + 'code:' + code, token); return code;
}
const tokenFor = code => db('GET', KEYS + 'code:' + code);
// For /version: can scores be saved right now?
async function status() { if (!lasting) return 'no database'; try { await db('PING'); return 'saved'; } catch (e) { return 'database not reachable'; } }
module.exports = { saveRun, savedRuns, codeFor, tokenFor, add, get, view, lasting, status };
