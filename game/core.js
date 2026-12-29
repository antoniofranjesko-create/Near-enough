// NEAR ENOUGH: answers, ranking and the solver. Runs in Node and in the browser.
// A card is { id, v, s }. An answer is a tree: { n: [cardId, ...] } for a card or
// some cards in a row, or { op: '+', l: tree, r: tree }. The op '&' puts a result in a
// row with a card or another result: (3 × 4) & 5 is 125.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Core = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function calc(op, a, b) {
    if (op === '+') return { v: a + b };
    if (op === '-') return a - b >= 1 ? { v: a - b } : { err: a + ' − ' + b + ' goes below 1' };
    if (op === '*') return { v: a * b };
    if (op === '/') return a % b === 0 ? { v: a / b } : { err: a + ' ÷ ' + b + ' isn’t a whole number' };
    if (op === '&') return { v: +(String(a) + b) };
    return { err: 'Unknown sum' };
  }

  // Check an answer against the cards held and this round's rules.
  function evaluate(tree, cards, mods) {
    mods = mods || {};
    const byId = new Map(cards.map(c => [c.id, c]));
    const used = []; let ops = 0, joins = 0, nodes = 0, err = null;
    function walk(t) {
      if (err) return 0;
      if (!t || typeof t !== 'object' || ++nodes > 11) { err = 'That answer isn’t valid'; return 0; }
      if (Array.isArray(t.n)) {
        if (!t.n.length || t.n.length > 6) { err = 'That answer isn’t valid'; return 0; }
        let str = '';
        for (const id of t.n) {
          const c = byId.get(id);
          if (!c) { err = 'You don’t hold that card'; return 0; }
          if (used.includes(c)) { err = 'Each card can only be used once'; return 0; }
          used.push(c); str += c.v;
        }
        if (t.n.length > 1) joins++;
        return +str;
      }
      const a = walk(t.l), b = walk(t.r);
      if (err) return 0;
      if (t.op !== '&' && mods.ops && !mods.ops.includes(t.op)) { err = 'Only join, + and − this round'; return 0; }
      if (t.op === '&') joins++; else ops++;
      const r = calc(t.op, a, b);
      if (r.err) { err = r.err; return 0; }
      if (!Number.isSafeInteger(r.v)) { err = 'That number is too big'; return 0; }
      return r.v;
    }
    const value = walk(tree);
    return err ? { ok: false, err } : { ok: true, value, used, ops, joins };
  }

  // Rules that only matter once the answer is finished.
  function finalCheck(e, mods, targets) {
    if (!e.ok) return e.err;
    const n = e.used.length, min = mods.minCards || 1, max = mods.maxCards || 5;
    if (min === max && n !== min) return 'Use exactly ' + min + ' cards this round';
    if (n > max) return 'Use no more than ' + max + ' cards';
    if (n < min) return 'Use at least ' + min + ' cards';
    if (mods.noJoin && e.joins) return 'No joining this round';
    if (mods.needJoin && !e.joins) return 'Join at least 2 cards this round';
    if (mods.needOp && !e.ops) return 'Use at least one + − × ÷ this round';
    if (mods.under && targets && e.value > targets[0]) return 'That goes over the target';
    return null;
  }

  const RUNS = [[1, 2, 3], [2, 3, 4], [3, 4, 5]];
  const COMBO = ['', 'Run', 'Flush', 'Suited run'];
  function combo(cards) {
    const bySuit = {};
    for (const c of cards) (bySuit[c.s] = bySuit[c.s] || []).push(c.v);
    const suits = Object.values(bySuit);
    if (suits.some(vs => RUNS.some(r => r.every(v => vs.includes(v))))) return 3;
    if (suits.some(vs => vs.length >= 3)) return 2;
    const all = cards.map(c => c.v);
    return RUNS.some(r => r.every(v => all.includes(v))) ? 1 : 0;
  }
  function distance(value, targets) { return Math.min(...targets.map(t => Math.abs(value - t))); }
  function rankKey(value, used, targets, suit, mods) {
    return [distance(value, targets), (mods && mods.moreCards ? -1 : 1) * used.length,
      -combo(used), -used.filter(c => c.s === suit).length];
  }
  function cmp(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }

  const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷', '&': '&' };
  function lastCard(t) { while (!t.n) t = t.r; return t.n[t.n.length - 1]; }
  // Text form with only the brackets that are needed.
  function text(t, cards) {
    const v = new Map(cards.map(c => [c.id, c.v]));
    const P = { '+': 1, '-': 1, '*': 2, '/': 2, '&': 3 };
    return (function w(t, parent, right) {
      if (t.n) return t.n.map(i => v.get(i)).join('');
      const s = w(t.l, t.op, false) + ' ' + SIGN[t.op] + ' ' + w(t.r, t.op, true);
      const need = parent && (t.op === '&' ? parent !== '&' : P[t.op] < P[parent] || (P[t.op] === P[parent] && right && (parent === '-' || parent === '/' || (parent === '*' && t.op === '/'))));
      return need ? '(' + s + ')' : s;
    })(t, null, false);
  }

  // The same sum one step at a time, for people to read. A card or result put in a row gets its own step:
  // '(3 + 4) & 10' gives ['3 + 4 = 7', '7 then 10 = 710']. A sum with no such step stays on one line.
  function steps(text) {
    const T = String(text).match(/\d+|[-+−×÷&()]/g) || [], P = { '+': 1, '−': 1, '×': 2, '÷': 2, '&': 3 }, F = { '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => a / b, '&': (a, b) => +(String(a) + b) }, out = []; let i = 0;
    const say = x => { if (!x.n) out.push(x.t + ' = ' + x.v); return x.v; };
    const atom = () => { if (T[i] === '(') { i++; const x = part(1); i++; return x.n ? x : { ...x, t: '(' + x.t + ')', in: x.t }; } const v = +T[i++]; return { v, t: String(v), n: true }; };
    const bare = x => x.in ? { ...x, t: x.in } : x;
    function part(min) {
      let a = atom();
      while (i < T.length && P[T[i]] >= min) {
        const o = T[i++], b = part(P[o] + 1), v = F[o](a.v, b.v);
        if (o === '&') { const l = say(bare(a)), r = say(bare(b)); out.push(`${l} then ${r} = ${v}`); a = { v, t: String(v), n: true }; } else a = { v, t: `${a.t} ${o} ${b.t}` };
      }
      return a;
    }
    const x = bare(part(1)); if (!x.n || !out.length) out.push(x.n ? x.t : x.t + ' = ' + x.v); return out;
  }

  // ---------- solver ----------
  // For every set of numbers it works out each value they can make, and the fewest steps.
  // A value is kept in up to four forms: with or without a row (2), with or without a sum (1).
  // Steps: each sum is 1, and so is putting a result in a row. Plain cards in a row are free.
  const LIMIT = 3000;            // answers above this never matter
  const NONE = 255, tables = new Map(), tops = new Map(), lists = new Map();
  function splits(nums) {
    const n = nums.length, out = [], seen = new Set();
    for (let mask = 1; mask < (1 << (n - 1)); mask++) {
      const a = [], b = []; for (let i = 0; i < n; i++) (mask >> i & 1 ? a : b).push(nums[i]);
      const k = a.join() + '|' + b.join(); if (!seen.has(k)) { seen.add(k); out.push([a, b]); }
    }
    return out;
  }
  // Calls put(value, form, steps, op, swapped) for every way to combine two halves. Stops when put returns true.
  function pairs(A, B, o, put) {
    const all = o.ops === 'all';
    for (let i = 0; i < A.k.length; i++) {
      const x = A.k[i] >> 2, fx = A.k[i] & 3, cx = A.c[i];
      for (let j = 0; j < B.k.length; j++) {
        const y = B.k[j] >> 2, f = fx | B.k[j] & 3, c = cx + B.c[j], s = f | 1;
        if (put(x + y, s, c + 1, '+', false)) return;
        if (x > y ? put(x - y, s, c + 1, '-', false) : y > x && put(y - x, s, c + 1, '-', true)) return;
        if (all) {
          if (put(x * y, s, c + 1, '*', false)) return;
          if (x % y === 0 && put(x / y, s, c + 1, '/', false)) return;
          if (y % x === 0 && put(y / x, s, c + 1, '/', true)) return;
        }
        if (!o.noJoin) {
          const w = f & 1; let p = 10; while (p <= y) p *= 10; if (put(x * p + y, f | 2, c + w, '&', false)) return;
          p = 10; while (p <= x) p *= 10; if (put(y * p + x, f | 2, c + w, '&', true)) return;
        }
      }
    }
  }
  const tag = o => o.ops + (o.noJoin ? 'n' : '');
  function table(nums, o) {
    const key = tag(o) + nums.join(','); let t = tables.get(key); if (t) return t;
    const m = new Map(), cap = nums.length > 3 ? LIMIT * 30 + 30 : 5e8;   // one more card can bring a value down by a factor of 30 at most
    if (nums.length === 1) m.set(nums[0] * 4, 0);
    else for (const [a, b] of splits(nums)) pairs(table(a, o), table(b, o), o, (v, f, c) => { if (v <= cap) { const k = v * 4 + f, was = m.get(k); if (was === undefined || c < was) m.set(k, c); } });
    t = { k: Int32Array.from(m.keys()), c: Uint8Array.from(m.values()) }; tables.set(key, t); return t;
  }
  // fewest steps for each answer up to LIMIT, by form
  function top(nums, o) {
    const key = tag(o) + nums.join(','); let t = tops.get(key); if (t) return t;
    t = new Uint8Array((LIMIT + 1) * 4).fill(NONE);
    if (nums.length === 1) t[nums[0] * 4] = 0;
    else for (const [a, b] of splits(nums)) pairs(table(a, o), table(b, o), o, (v, f, c) => { if (v <= LIMIT && c < t[v * 4 + f]) t[v * 4 + f] = c; });
    tops.set(key, t); return t;
  }
  const fits = (f, o) => (!o.needJoin || f & 2) && (!o.needOp || f & 1);
  function full(nums, o) {
    const key = tag(o) + o.maxOps + (o.needJoin ? 'j' : '') + (o.needOp ? 'o' : '') + nums.join(','); let r = lists.get(key); if (r) return r;
    const t = top(nums, o); r = [];
    for (let v = 1; v <= LIMIT; v++) for (let f = 0; f < 4; f++) if (t[v * 4 + f] <= o.maxOps && fits(f, o)) { r.push(v); break; }
    lists.set(key, r); return r;
  }
  // how to make value v in form f with c steps: { n: [numbers] } or { op, l, r }
  function how(nums, v, f, c, o) {
    if (nums.length === 1) return { n: [nums[0]] };
    for (const [a, b] of splits(nums)) {
      const A = table(a, o), B = table(b, o); let hit = null;
      for (let i = 0; i < A.k.length && !hit; i++) pairs({ k: [A.k[i]], c: [A.c[i]] }, B, o, (w, g, d, op, swap) => { if (w !== v || g !== f || d !== c) return false; hit = { i, op, swap }; return true; });
      if (!hit) continue;
      const x = A.k[hit.i]; let y = -1;
      for (let j = 0; j < B.k.length && y < 0; j++) pairs({ k: [x], c: [A.c[hit.i]] }, { k: [B.k[j]], c: [B.c[j]] }, o, (w, g, d, op, swap) => { if (w !== v || g !== f || d !== c || op !== hit.op || swap !== hit.swap) return false; y = j; return true; });
      const p = how(a, x >> 2, x & 3, A.c[hit.i], o), q = how(b, B.k[y] >> 2, B.k[y] & 3, B.c[y], o), [l, r] = hit.swap ? [q, p] : [p, q];
      return hit.op === '&' && l.n && r.n ? { n: l.n.concat(r.n) } : { op: hit.op, l, r };
    }
    throw new Error('No way to make ' + v);
  }
  function nearest(values, t, under) {
    let lo = 0, hi = values.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (values[m] <= t) lo = m + 1; else hi = m; }
    const a = values[lo - 1], b = under ? undefined : values[lo];
    if (a === undefined) return b; if (b === undefined) return a;
    return t - a <= b - t ? a : b;
  }
  // Best answer for a hand. maxOps limits how many steps it can see (bots); perfect play has no limit.
  function best(cards, targets, suit, mods, maxOps) {
    mods = mods || {};
    const o = { ops: mods.ops ? 'as' : 'all', noJoin: !!mods.noJoin, needJoin: !!mods.needJoin, needOp: !!mods.needOp, maxOps: maxOps == null || maxOps >= 4 ? 9 : maxOps };
    const min = mods.minCards || 1, max = Math.min(mods.maxCards || 5, cards.length);
    let win = null;
    for (let mask = 1; mask < (1 << cards.length); mask++) {
      const used = cards.filter((c, i) => mask >> i & 1);
      if (used.length < min || used.length > max) continue;
      const vals = used.map(c => c.v).sort((x, y) => x - y), f = full(vals, o);
      if (!f.length) continue;
      for (const t of targets) {
        const v = nearest(f, t, mods.under); if (v === undefined) continue;
        const k = rankKey(v, used, targets, suit, mods);
        if (!win || cmp(k, win.key) < 0) win = { key: k, value: v, used, vals };
      }
    }
    if (!win) return null;
    let tree = null;
    return {
      value: win.value, key: win.key, used: win.used,
      get tree() {                 // worked out only when somebody asks for it
        if (tree) return tree;
        const t = top(win.vals, o), pool = win.used.slice(); let f = -1;
        for (let i = 0; i < 4; i++) if (fits(i, o) && t[win.value * 4 + i] <= o.maxOps && (f < 0 || t[win.value * 4 + i] < t[win.value * 4 + f])) f = i;
        const ids = x => x.n ? { n: x.n.map(v => pool.splice(pool.findIndex(c => c.v === v), 1)[0].id) } : { op: x.op, l: ids(x.l), r: ids(x.r) };
        return tree = ids(how(win.vals, win.value, f, t[win.value * 4 + f], o));
      },
    };
  }

  // The best next move for someone part of the way there. tiles = [{ tree, ids, value }], as they lie on the table.
  // Returns { a, op, b, value } with a and b as places in tiles, or { submit: place } when one tile is already the best they can do. dist says how close it leads.
  function hint(tiles, cards, targets, mods) {
    mods = mods || {}; const plain = tiles.every(t => t.ids.length === 1), min = mods.minCards || 1, max = Math.min(mods.maxCards || 5, 5), keep = [tables, tops, lists].map(m => plain ? null : new Map(m));
    const info = tiles.map(t => evaluate(t.tree, cards, {})); let win = null;
    try {
      for (let mask = 1; mask < 1 << tiles.length; mask++) {
        const at = tiles.map((_, i) => i).filter(i => mask >> i & 1), n = at.reduce((s, i) => s + tiles[i].ids.length, 0); if (n < min || n > max) continue;
        const o = { ops: mods.ops ? 'as' : 'all', noJoin: !!mods.noJoin, needJoin: !!mods.needJoin && !at.some(i => info[i].joins), needOp: !!mods.needOp && !at.some(i => info[i].ops), maxOps: 9 };
        const vals = at.map(i => tiles[i].value).sort((x, y) => x - y); if (vals.some(v => v > 1e6)) continue; const f = full(vals, o); if (!f.length) continue;
        for (const t of targets) { const v = nearest(f, t, mods.under); if (v === undefined) continue; const k = [Math.abs(v - t), (mods.moreCards ? -1 : 1) * n, at.length]; if (!win || cmp(k, win.k) < 0) win = { k, v, at, vals, o }; }
      }
      if (!win) return null; const dist = win.k[0]; if (win.at.length === 1) return { submit: win.at[0], value: win.v, dist };
      const t = top(win.vals, win.o); let f = -1; for (let i = 0; i < 4; i++) if (fits(i, win.o) && t[win.v * 4 + i] !== NONE && (f < 0 || t[win.v * 4 + i] < t[win.v * 4 + f])) f = i;
      let x = how(win.vals, win.v, f, t[win.v * 4 + f], win.o); const single = y => y.n && y.n.length === 1;
      while (!x.n && !(single(x.l) && single(x.r))) x = single(x.l) || x.l.n && x.l.n.length < 2 ? x.r : x.l;
      const [p, op, q] = x.n ? [x.n[0], '&', x.n[1]] : [x.l.n[0], x.op, x.r.n[0]], a = win.at.find(i => tiles[i].value === p), b = win.at.find(i => i !== a && tiles[i].value === q);
      return { a, op, b, value: calc(op, p, q).v, dist };
    } finally { [tables, tops, lists].forEach((m, i) => { if (keep[i]) { m.clear(); for (const [k, v] of keep[i]) m.set(k, v); } }); }   // odd numbers would fill the memory for good
  }

  // Playing alone: what an answer is worth. r = the solo settings; a = { distance, cards, bonus } or null for no answer.
  function soloPoints(r, a, hand) {
    const d = a ? a.distance : null, close = d !== null && d <= r.near.length;
    const hit = d === 0 ? r.exact : close ? r.near[d - 1] : -(d === null ? r.maxLoss : Math.min(r.maxLoss, d * r.miss)), spare = close ? (hand - a.cards) * r.spare : 0, bonus = close && a.bonus ? r.bonus : 0;
    return { hit, spare, bonus, total: hit + spare + bonus };
  }

  return { soloPoints, calc, evaluate, finalCheck, combo, COMBO, distance, rankKey, cmp, text, steps, lastCard, best, hint, SIGN };
});
