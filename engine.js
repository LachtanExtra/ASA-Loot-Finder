// Loot maths. Model: crate = {minS,maxS,u,sets}, set = {label,min,max,w,u,entries}, entry = {w,qmin,qmax,t0,t1,bp,single,o}
// pool[o] = [[itemIndex, weight], ...]
var Engine = (function () {
  function shares(ws) {
    var s = 0, i;
    for (i = 0; i < ws.length; i++) s += ws[i];
    var out = new Array(ws.length);
    for (i = 0; i < ws.length; i++) out[i] = s > 0 ? ws[i] / s : 1 / ws.length;
    return out;
  }
  // Probability that none of the picks is "a hit", where r[i] = P(no hit | i picked).
  // withoutRepl: successive weighted sampling without replacement (zero weights only once all others are gone).
  function noneOf(weights, r, k, withoutRepl) {
    var n = weights.length, i;
    if (k <= 0 || n === 0) return 1;
    if (!withoutRepl) {
      var sh = shares(weights), p = 0;
      for (i = 0; i < n; i++) p += sh[i] * r[i];
      return Math.pow(p, k);
    }
    if (k >= n) { var prod = 1; for (i = 0; i < n; i++) prod *= r[i]; return prod; }
    var memo = new Map();
    function f(mask, left) {
      if (left === 0) return 1;
      var hit = memo.get(mask);
      if (hit !== undefined) return hit;
      var W = 0, cnt = 0, j;
      for (j = 0; j < n; j++) if (!((mask >>> j) & 1)) { W += weights[j]; cnt++; }
      var res = 0;
      for (j = 0; j < n; j++) {
        if ((mask >>> j) & 1) continue;
        var p = W > 0 ? weights[j] / W : 1 / cnt;
        if (p === 0) continue;
        res += p * r[j] * f(mask | (1 << j), left - 1);
      }
      memo.set(mask, res);
      return res;
    }
    return f(0, k);
  }
  // share of item X within an entry's option list
  function optShare(pool, e, X) {
    var opts = pool[e.o], ws = [], i;
    for (i = 0; i < opts.length; i++) ws.push(opts[i][1]);
    var sh = shares(ws), p = 0;
    for (i = 0; i < opts.length; i++) if (opts[i][0] === X) p += sh[i];
    return p;
  }
  function lohi(a, b, hi) { var mn = Math.min(a, b), mx = Math.max(a, b); return hi ? Math.ceil(mx) : Math.floor(mn); }
  // P(no X from one pick of entry e)
  function entryNone(pool, e, X, asBP, bpOK, hi) {
    var p = optShare(pool, e, X);
    if (asBP) p *= bpOK ? e.bp : 0;
    if (p <= 0) return 1;
    var n = lohi(e.qmin, e.qmax, hi);
    if (e.single) return n >= 1 ? 1 - p : 1;
    return Math.pow(1 - p, Math.max(0, n));
  }
  function setNone(pool, s, X, asBP, bpOK, hi) {
    var w = [], r = [], i, any = false;
    for (i = 0; i < s.entries.length; i++) {
      var e = s.entries[i];
      w.push(e.w);
      var v = entryNone(pool, e, X, asBP, bpOK, hi);
      if (v < 1) any = true;
      r.push(v);
    }
    if (!any) return 1;
    return noneOf(w, r, lohi(s.min, s.max, hi), !!s.u);
  }
  // Chance (0..1) that a crate gives at least one X. hi=false -> fewest rolls, hi=true -> most rolls.
  function crateChance(pool, cr, X, asBP, bpOK, hi) {
    var w = [], r = [], i, any = false;
    for (i = 0; i < cr.sets.length; i++) {
      w.push(cr.sets[i].w);
      var v = setNone(pool, cr.sets[i], X, asBP, bpOK, hi);
      if (v < 1) any = true;
      r.push(v);
    }
    if (!any) return 0;
    return 1 - noneOf(w, r, lohi(cr.minS, cr.maxS, hi), !!cr.u);
  }
  return { shares: shares, noneOf: noneOf, optShare: optShare, entryNone: entryNone, setNone: setNone, crateChance: crateChance, lohi: lohi };
})();
if (typeof module !== 'undefined') module.exports = Engine;
