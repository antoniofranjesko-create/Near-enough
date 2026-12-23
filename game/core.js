// NEAR ENOUGH: answers, ranking and the solver. Runs in Node and in the browser.
// A card is { id, v, s }. An answer is a tree: { n: [cardId, ...] } for a card or
// a join, or { op: '+', l: tree, r: tree }.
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
      if (mods.ops && !mods.ops.includes(t.op)) { err = 'Only join, + and − this round'; return 0; }
      ops++;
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

  const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  function lastCard(t) { while (!t.n) t = t.r; return t.n[t.n.length - 1]; }
  // Text form with only the brackets that are needed.
  function text(t, cards) {
    const v = new Map(cards.map(c => [c.id, c.v]));
    const P = { '+': 1, '-': 1, '*': 2, '/': 2 };
    return (function w(t, parent, right) {
      if (t.n) return t.n.map(i => v.get(i)).join('');
      const s = w(t.l, t.op, false) + ' ' + SIGN[t.op] + ' ' + w(t.r, t.op, true);
      const need = parent && (P[t.op] < P[parent] || (P[t.op] === P[parent] && right && (parent === '-' || parent === '/' || (parent === '*' && t.op === '/'))));
      return need ? '(' + s + ')' : s;
    })(t, null, false);
  }

  // ---------- solver ----------
  const LIMIT = 3000;            // answers above this never matter
  let combMemo = new Map();
  const fullMemo = new Map();
  // every value from using ALL these numbers: Map value -> how
  function comb(nums, ops) {
    const key = ops + nums.join(',');
    let m = combMemo.get(key); if (m) return m;
    m = new Map();
    if (nums.length === 1) m.set(nums[0], null);
    else {
      const n = nums.length, seen = new Set();
      for (let mask = 1; mask < (1 << (n - 1)); mask++) {
        const a = [], b = [];
        for (let i = 0; i < n; i++) (mask >> i & 1 ? a : b).push(nums[i]);
        const sk = a.join() + '|' + b.join(); if (seen.has(sk)) continue; seen.add(sk);
        const A = comb(a, ops), B = comb(b, ops);
        for (const x of A.keys()) for (const y of B.keys()) {
          const put = (v, op, l, lv, r, rv) => { if (!m.has(v)) m.set(v, [op, l, lv, r, rv]); };
          put(x + y, '+', a, x, b, y);
          if (x > y) put(x - y, '-', a, x, b, y); else if (y > x) put(y - x, '-', b, y, a, x);
          if (ops === 'all') {
            put(x * y, '*', a, x, b, y);
            if (x % y === 0) put(x / y, '/', a, x, b, y);
            if (y % x === 0) put(y / x, '/', b, y, a, x);
          }
        }
      }
    }
    combMemo.set(key, m); return m;
  }
  function permutations(a) {
    const out = [], used = Array(a.length).fill(false), cur = [];
    (function go() {
      if (cur.length === a.length) { out.push(cur.slice()); return; }
      let last = null;
      for (let i = 0; i < a.length; i++) {
        if (used[i] || a[i] === last) continue;
        last = a[i]; used[i] = true; cur.push(a[i]); go(); cur.pop(); used[i] = false;
      }
    })();
    return out;
  }
  function groups(vals, o) {
    const res = new Map(), n = vals.length;
    for (const p of permutations(vals)) for (let cut = 0; cut < (1 << (n - 1)); cut++) {
      const g = [String(p[0])];
      let joined = false;
      for (let i = 1; i < n; i++) if (cut >> (i - 1) & 1) g.push(String(p[i])); else { g[g.length - 1] += p[i]; joined = true; }
      if (g.length > o.maxOps + 1) continue;
      if (o.noJoin && joined) continue;
      if (o.needJoin && !joined) continue;
      if (o.needOp && g.length < 2) continue;
      const nums = g.map(Number).sort((x, y) => x - y);
      res.set(nums.join(','), nums);
    }
    return [...res.values()];
  }
  function full(vals, o) {
    const key = vals.join(',') + '/' + o.ops + o.maxOps + (o.noJoin ? 'n' : '') + (o.needJoin ? 'j' : '') + (o.needOp ? 'o' : '');
    let r = fullMemo.get(key); if (r) return r;
    const gs = groups(vals, o), from = new Int16Array(LIMIT + 1).fill(-1);
    gs.forEach((g, i) => { for (const v of comb(g, o.ops).keys()) if (v <= LIMIT && from[v] < 0) from[v] = i; });
    if (combMemo.size > 1500) combMemo = new Map();
    const values = []; for (let v = 1; v <= LIMIT; v++) if (from[v] >= 0) values.push(v);
    r = { values, from, gs }; fullMemo.set(key, r); return r;
  }
  function nearest(values, t, under) {
    let lo = 0, hi = values.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (values[m] <= t) lo = m + 1; else hi = m; }
    const a = values[lo - 1], b = under ? undefined : values[lo];
    if (a === undefined) return b; if (b === undefined) return a;
    return t - a <= b - t ? a : b;
  }
  // Best answer for a hand. maxOps limits how many sums it can see (bots); 4 is perfect play.
  function best(cards, targets, suit, mods, maxOps) {
    mods = mods || {};
    const o = { ops: mods.ops ? 'as' : 'all', noJoin: !!mods.noJoin, needJoin: !!mods.needJoin, needOp: !!mods.needOp, maxOps: maxOps == null ? 4 : maxOps };
    const min = mods.minCards || 1, max = Math.min(mods.maxCards || 5, cards.length);
    let win = null;
    for (let mask = 1; mask < (1 << cards.length); mask++) {
      const used = cards.filter((c, i) => mask >> i & 1);
      if (used.length < min || used.length > max) continue;
      const vals = used.map(c => c.v).sort((x, y) => x - y), f = full(vals, o);
      if (!f.values.length) continue;
      for (const t of targets) {
        const v = nearest(f.values, t, mods.under); if (v === undefined) continue;
        const k = rankKey(v, used, targets, suit, mods);
        if (!win || cmp(k, win.key) < 0) win = { key: k, value: v, used, vals, f };
      }
    }
    if (!win) return null;
    const pool = win.used.slice();
    const leaf = num => {           // 4110 -> cards 4, 1, 10
      const s = String(num), ids = [];
      for (let i = 0; i < s.length; i++) {
        const v = s[i] === '1' && s[i + 1] === '0' ? (i++, 10) : +s[i];
        ids.push(pool.splice(pool.findIndex(c => c.v === v), 1)[0].id);
      }
      return { n: ids };
    };
    const build = (nums, v) => {
      if (nums.length === 1) return leaf(nums[0]);
      const [op, l, lv, r, rv] = comb(nums, o.ops).get(v);
      return { op, l: build(l, lv), r: build(r, rv) };
    };
    const tree = build(win.f.gs[win.f.from[win.value]], win.value);
    return { tree, value: win.value, key: win.key, used: win.used };
  }

  return { calc, evaluate, finalCheck, combo, COMBO, distance, rankKey, cmp, text, lastCard, best, SIGN };
});
