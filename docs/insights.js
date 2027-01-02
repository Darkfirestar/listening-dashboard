/* Deeper questions about the whole history: records, discovery, obsessions, seasons, genres over time,
 * study hours, comparisons, and one artist or song. Uses engine.js; no DOM, so it is tested in Node.
 * Every result is worked out once and cached, like the engine's. */
(function (root) {
  'use strict';
  const node = typeof require !== 'undefined' && typeof module !== 'undefined';
  const E = node ? require('./engine.js') : root.Engine;
  const S = node ? require('./stats.js') : root.Stats;

  const KEEP_DAYS = 30, KEEP_MIN = 3;       // a new song is "kept" when heard on 3+ days in its first 30
  const CRAZE_DAYS = 7, CRAZE_MIN = 8;      // a one-week craze: 8+ plays within 7 days...
  const CRAZE_SHARE = 0.5;                  // ...that are at least half of all its plays

  const song = (data, id) => ({ id, name: data.tTitle[id], artist: data.artists[data.tA[id]] });

  /* Calls fn(day, lo, hi) for every day that has plays. */
  function eachDay(data, fn) {
    for (let i = 0; i < data.n;) {
      let j = i; const d = data.day[i];
      while (j < data.n && data.day[j] === d) j++;
      fn(d, i, j);
      i = j;
    }
  }

  // ---------------------------------------------------------------- one day, and this day in the past
  function oneDay(data, dn) {
    const a = E.analyzeDays(data, dn, dn), rank = a.total > 0 ? 'time' : 'plays';
    const take = (kind, k) => Array.from(a.order(kind, 'plays').slice(0, k), (j) => a.item(kind, j));
    return { day: dn, total: a.total, n: a.n, songs: a.uniq.tracks, topSongs: take('tracks', 5), topArtist: a.n ? a.item('artists', a.order('artists', rank)[0]) : null };
  }
  function monthsBack(dn, k) { // same day of the month, or the last day when that month is shorter
    const p = E.dayParts(dn), last = E.dayParts(E.dayNumber(p.y, p.m - k + 1, 1) - 1).d;
    return E.dayNumber(p.y, p.m - k, Math.min(p.d, last));
  }
  function onThisDay(data, today) {
    const out = [];
    for (const k of [1, 3, 6]) out.push({ label: k === 1 ? 'One month ago' : k === 3 ? 'Three months ago' : 'Six months ago', day: monthsBack(today, k) });
    for (let y = 1; y < 60; y++) { const d = monthsBack(today, 12 * y); if (d < data.firstDay) break; out.push({ label: y === 1 ? 'One year ago' : y + ' years ago', day: d }); }
    return out.filter((x) => x.day >= data.firstDay && x.day <= data.asOfDay).map((x) => Object.assign(x, oneDay(data, x.day)));
  }

  // ---------------------------------------------------------------- records and repeats (one pass over the days)
  function daily(data) {
    return E.cached(data, 'in|daily', () => {
      const sN = new Int32Array(data.nT), aN = new Int32Array(data.nA);
      const bestSong = new Map(); // song -> its heaviest day
      const aLast = new Int32Array(data.nA).fill(-9), aRun = new Int32Array(data.nA), aBest = new Int32Array(data.nA), aEnd = new Int32Array(data.nA);
      const rec = {};
      const beat = (k, v, more) => { if (v > 0 && (!rec[k] || v > rec[k].v)) rec[k] = Object.assign({ v }, more); };
      eachDay(data, (d, lo, hi) => {
        const ss = [], as = []; let tot = 0, fresh = 0;
        for (let i = lo; i < hi; i++) {
          const t = data.tr[i], a = data.tA[t];
          tot += data.v[i];
          if (sN[t]++ === 0) ss.push(t);
          if (aN[a]++ === 0) as.push(a);
        }
        beat('time', tot, { day: d }); beat('plays', hi - lo, { day: d }); beat('songs', ss.length, { day: d }); beat('artists', as.length, { day: d });
        for (const t of ss) { beat('oneSong', sN[t], { day: d, id: t }); const b = bestSong.get(t); if (!b || sN[t] > b.v) bestSong.set(t, { id: t, v: sN[t], day: d }); }
        for (const a of as) {
          beat('oneArtist', aN[a], { day: d, id: a });
          if (data.artistFirstDay[a] === d) fresh++;
          aRun[a] = aLast[a] === d - 1 ? aRun[a] + 1 : 1; aLast[a] = d;
          if (aRun[a] > aBest[a]) { aBest[a] = aRun[a]; aEnd[a] = d; }
        }
        if (d >= data.firstDay + KEEP_DAYS) beat('newArtists', fresh, { day: d }); // everything is new at the very start
        for (const t of ss) sN[t] = 0;
        for (const a of as) aN[a] = 0;
      });
      const repeats = Array.from(bestSong.values()).filter((x) => x.v >= 3).sort((x, y) => y.v - x.v || x.day - y.day).slice(0, 10)
        .map((x) => Object.assign(x, song(data, x.id)));
      const runs = [];
      for (let a = 0; a < data.nA; a++) if (aBest[a] >= 2) runs.push({ id: a, name: data.artists[a], v: aBest[a], end: aEnd[a], start: aEnd[a] - aBest[a] + 1, going: aEnd[a] >= data.asOfDay - 1 });
      runs.sort((x, y) => y.v - x.v || x.end - y.end);
      return { rec, repeats, runs: runs.slice(0, 10) };
    });
  }
  function records(data) {
    return E.cached(data, 'in|records', () => {
      const d = daily(data).rec, all = E.analyze(data, 'all', 'all');
      const best = (g) => E.periodRows(data, g).reduce((m, r) => (r.v > (m ? m.v : 0) ? r : m), null);
      return Object.assign({}, d, { week: best('week'), month: best('month'), session: all.sessions ? all.sessions.longest : null, streak: all.streak });
    });
  }

  /* Songs with most of their plays packed into one week. */
  function crazes(data) {
    return E.cached(data, 'in|crazes', () => {
      const count = new Int32Array(data.nT + 1);
      for (let i = 0; i < data.n; i++) count[data.tr[i] + 1]++;
      for (let t = 0; t < data.nT; t++) count[t + 1] += count[t];
      const at = count.slice(), days = new Int32Array(data.n); // each song's play days, in order
      for (let i = 0; i < data.n; i++) days[at[data.tr[i]]++] = data.day[i];
      const out = [];
      for (let t = 0; t < data.nT; t++) {
        const lo = count[t], hi = count[t + 1], total = hi - lo;
        if (total < CRAZE_MIN) continue;
        let best = 0, s = 0, e = 0;
        for (let i = lo, j = lo; j < hi; j++) { while (days[j] - days[i] >= CRAZE_DAYS) i++; if (j - i + 1 > best) { best = j - i + 1; s = days[i]; e = days[j]; } }
        if (best >= CRAZE_MIN && best / total >= CRAZE_SHARE) out.push(Object.assign(song(data, t), { v: best, total, start: s, end: e, going: e > data.asOfDay - CRAZE_DAYS }));
      }
      return out.sort((x, y) => y.v - x.v || x.start - y.start).slice(0, 10);
    });
  }

  // ---------------------------------------------------------------- discovery
  function discovery(data) {
    return E.cached(data, 'in|discovery', () => {
      const first = new Int32Array(data.nT).fill(-1), last = new Int32Array(data.nT).fill(-1), nd = new Int32Array(data.nT);
      for (let i = 0; i < data.n; i++) {
        const t = data.tr[i], d = data.day[i];
        if (first[t] < 0) first[t] = d;
        if (d !== last[t]) { last[t] = d; if (d < first[t] + KEEP_DAYS) nd[t]++; }
      }
      const keys = E.periodKeys(data, 'month');
      const rows = keys.map((key) => {
        const [b0, b1] = E.boundsOf(key, 'month');
        return { key, label: E.labelOf(key, 'month'), short: E.shortLabel(key, 'month'), songs: 0, artists: 0, kept: 0,
          warm: b0 < data.firstDay + KEEP_DAYS,              // too close to the start of the data: old favorites look new
          settled: b1 + KEEP_DAYS - 1 <= data.asOfDay, inProgress: b1 > data.asOfDay };
      });
      const at = new Map(rows.map((r) => [r.key, r]));
      for (let t = 0; t < data.nT; t++) if (first[t] >= 0) { const r = at.get(E.keyOfDay(first[t], 'month')); r.songs++; if (nd[t] >= KEEP_MIN) r.kept++; }
      for (let a = 0; a < data.nA; a++) if (data.artistFirstDay[a] < 2147483647) at.get(E.keyOfDay(data.artistFirstDay[a], 'month')).artists++;
      const fair = rows.filter((r) => !r.warm && !r.inProgress), done = rows.filter((r) => !r.warm && r.settled);
      const sum = (l, k) => l.reduce((s, r) => s + r[k], 0);
      return { rows, perMonth: fair.length ? { songs: sum(fair, 'songs') / fair.length, artists: sum(fair, 'artists') / fair.length, months: fair.length } : null,
        keepRate: sum(done, 'songs') ? sum(done, 'kept') / sum(done, 'songs') : null, keepOf: sum(done, 'songs') };
    });
  }

  // ---------------------------------------------------------------- seasons
  const SEASONS = [['Winter', 'Dec to Feb', [11, 0, 1]], ['Spring', 'Mar to May', [2, 3, 4]], ['Summer', 'Jun to Aug', [5, 6, 7]], ['Autumn', 'Sep to Nov', [8, 9, 10]]];
  function seasons(data) {
    return E.cached(data, 'in|seasons', () => {
      const d = E.analyze(data, 'all', 'all').daily, v = new Float64Array(12), n = new Int32Array(12), years = Array.from({ length: 12 }, () => new Set());
      for (let k = 0; k < d.length; k++) { const p = E.dayParts(d.start + k); v[p.m] += d.v[k]; n[p.m]++; years[p.m].add(p.y); }
      const months = Array.from(v, (x, m) => ({ label: E.MONTHS[m], v: n[m] ? x / n[m] : 0, days: n[m], years: years[m].size }));
      const list = SEASONS.map(([name, range, ms]) => { let tv = 0, tn = 0; for (const m of ms) { tv += v[m]; tn += n[m]; } return { name, range, v: tn ? tv / tn : 0, days: tn }; });
      return { months, seasons: list, covered: months.filter((m) => m.days).length, repeated: months.some((m) => m.years > 1) };
    });
  }

  // ---------------------------------------------------------------- genres over time
  function genreMix(data, grain, top) {
    return E.cached(data, 'in|genres|' + grain + top, () => {
      const nG = data.genreNames.length, rows = E.periodRows(data, grain), val = data.unknownPlays === data.n ? null : data.v;
      const sums = rows.map(() => new Float64Array(nG + 1)), tot = new Float64Array(rows.length), all = new Float64Array(nG + 1);
      rows.forEach((r, k) => {
        const [lo, hi] = E.range(data, grain, r.key), g = sums[k];
        for (let i = lo; i < hi; i++) {
          const x = val ? val[i] : 1, tags = data.genres[data.tA[data.tr[i]]];
          tot[k] += x;
          if (!tags || !tags.length) { g[nG] += x; all[nG] += x; } else for (let q = 0; q < tags.length; q++) { g[tags[q]] += x / tags.length; all[tags[q]] += x / tags.length; }
        }
      });
      const total = tot.reduce((s, x) => s + x, 0);
      const ids = Array.from({ length: nG }, (_, q) => q).filter((q) => all[q] > 0).sort((x, y) => all[y] - all[x] || (data.genreNames[x] < data.genreNames[y] ? -1 : 1)).slice(0, top);
      return { periods: rows.map((r, k) => ({ label: r.label, short: r.short, total: tot[k], inProgress: r.inProgress })),
        genres: ids.map((q) => ({ id: q, name: data.genreNames[q], share: total ? all[q] / total : 0, by: Array.from(sums, (g, k) => (tot[k] ? g[q] / tot[k] : null)), secs: Array.from(sums, (g) => g[q]) })),
        untagged: total ? all[nG] / total : 0 };
    });
  }

  // ---------------------------------------------------------------- study hours
  /* rule: { days: [0..6, Monday = 0], from: 0-23, to: 1-24 }. When from >= to the block runs past midnight
     and the early hours belong to the day it started on. */
  function inBlock(rule, wd, hour) {
    if (rule.from < rule.to) return rule.days.indexOf(wd) >= 0 && hour >= rule.from && hour < rule.to;
    if (hour >= rule.from) return rule.days.indexOf(wd) >= 0;
    return hour < rule.to && rule.days.indexOf((wd + 6) % 7) >= 0;
  }
  function study(data, a, rule) {
    return E.cached(data, 'in|study|' + a.grain + a.key + '|' + rule.days.join('') + '|' + rule.from + '|' + rule.to, () => {
      const is = new Uint8Array(168), nG = data.genreNames.length;
      for (let w = 0; w < 7; w++) for (let hh = 0; hh < 24; hh++) is[w * 24 + hh] = inBlock(rule, w, hh) ? 1 : 0;
      const side = () => ({ v: 0, n: 0, hours: 0, songs: new Map(), artists: new Map(), g: new Float64Array(nG + 1), days: new Set() });
      const on = side(), off = side(), add = (m, k, x) => { const e = m.get(k); if (e) { e.v += x; e.n++; } else m.set(k, { id: k, v: x, n: 1 }); };
      for (let i = a.lo; i < a.hi; i++) {
        const o = is[data.wd[i] * 24 + data.hour[i]] ? on : off, x = data.v[i], t = data.tr[i], ar = data.tA[t], tags = data.genres[ar];
        o.v += x; o.n++; add(o.songs, t, x); add(o.artists, ar, x); o.days.add(data.day[i]);
        if (!tags || !tags.length) o.g[nG] += x; else for (let q = 0; q < tags.length; q++) o.g[tags[q]] += x / tags.length;
      }
      for (let k = 0; k < a.daily.length; k++) { const w = E.weekdayOf(a.daily.start + k); for (let hh = 0; hh < 24; hh++) (is[w * 24 + hh] ? on : off).hours++; }
      const best = (m, name) => Array.from(m.values()).sort((x, y) => y.v - x.v || y.n - x.n || x.id - y.id).slice(0, 5).map((x) => Object.assign(x, name(x.id)));
      const pack = (o) => ({ v: o.v, n: o.n, hours: o.hours, perHour: o.hours ? o.v / o.hours : 0, songs: o.songs.size, artists: o.artists.size, days: o.days.size,
        topSongs: best(o.songs, (id) => song(data, id)), topArtists: best(o.artists, (id) => ({ name: data.artists[id] })) });
      const genres = [];
      for (let q = 0; q < nG; q++) if (on.g[q] + off.g[q] > 0) { const s = on.v ? on.g[q] / on.v : 0, t = off.v ? off.g[q] / off.v : 0; genres.push({ name: data.genreNames[q], on: s, off: t, diff: s - t }); }
      genres.sort((x, y) => y.diff - x.diff);
      // by week, whole history inside this period
      const weeks = new Map();
      for (let k = 0; k < a.daily.length; k++) { const wk = E.keyOfDay(a.daily.start + k, 'week'); if (!weeks.has(wk)) weeks.set(wk, { key: wk, label: E.labelOf(wk, 'week'), short: E.shortLabel(wk, 'week'), v: 0 }); }
      for (let i = a.lo; i < a.hi; i++) if (is[data.wd[i] * 24 + data.hour[i]]) { const r = weeks.get(E.keyOfDay(data.day[i], 'week')); if (r) r.v += data.v[i]; }
      return { on: pack(on), off: pack(off), share: a.total ? on.v / a.total : 0, genres, weeks: Array.from(weeks.values()) };
    });
  }

  // ---------------------------------------------------------------- two periods side by side
  /* When either period is still running, both are cut to the same number of days from their start. */
  function compare(data, grain, keyA, keyB) {
    const A = E.boundsOf(keyA, grain), B = E.boundsOf(keyB, grain), last = data.asOfDay;
    const len = (p) => p[1] - p[0] + 1, seen = (p) => Math.min(len(p), last - p[0] + 1);
    const cut = A[1] > last || B[1] > last ? Math.min(seen(A), seen(B)) : 0;
    const end = (p) => (cut ? Math.min(p[1], p[0] + cut - 1) : p[1]);
    const a = E.analyzeDays(data, A[0], end(A)), b = E.analyzeDays(data, B[0], end(B));
    const lists = (x, kind) => { const m = new Map(); for (let j = 0; j < x.count(kind); j++) { const it = x.item(kind, j); m.set(it.id, it); } return m; };
    const moves = (kind) => {
      const x = lists(a, kind), y = lists(b, kind), useTime = a.total > 0 || b.total > 0, out = [];
      for (const id of new Set([...x.keys(), ...y.keys()])) {
        const p = x.get(id), q = y.get(id), it = p || q;
        if (it.untagged) continue;
        out.push({ id, name: it.name, sub: it.sub, a: p ? (useTime ? p.v : p.n) : 0, b: q ? (useTime ? q.v : q.n) : 0, isNew: !q });
      }
      out.forEach((m) => { m.d = m.a - m.b; });
      out.sort((m, n) => n.d - m.d);
      return { up: out.filter((m) => m.d > 0).slice(0, 3), down: out.filter((m) => m.d < 0).slice(-3).reverse(), useTime };
    };
    return { a, b, days: cut, partA: A[0] < data.firstDay, partB: B[0] < data.firstDay, artists: moves('artists'), genres: moves('genres') };
  }

  // ---------------------------------------------------------------- one artist or one song
  function findArtist(data, name) { return data.artists.indexOf(name); }
  function findSong(data, artist, title) {
    const a = findArtist(data, artist), low = title.toLowerCase();
    for (let t = 0; t < data.nT; t++) if (data.tA[t] === a && data.songOf[t] === t && data.tTitle[t].toLowerCase() === low) return t;
    return -1;
  }
  function detail(data, kind, id) {
    return E.cached(data, 'in|' + kind + id, () => {
      const at = [];
      for (let i = 0; i < data.n; i++) if (kind === 'artists' ? data.tA[data.tr[i]] === id : data.tr[i] === id) at.push(i);
      if (!at.length) return null;
      const all = E.analyze(data, 'all', 'all'), rank = all.total > 0 ? 'time' : 'plays', order = all.order(kind, rank);
      let place = 0; while (all.item(kind, order[place]).id !== id) place++;
      const months = new Map(E.periodKeys(data, 'month').map((k) => [k, { key: k, label: E.labelOf(k, 'month'), short: E.shortLabel(k, 'month'), v: 0, n: 0 }]));
      const songs = new Map(), albums = new Map(), days = new Map(), hours = new Float64Array(24), bump = (m, k, x) => { const e = m.get(k) || { id: k, v: 0, n: 0 }; e.v += x; e.n++; m.set(k, e); };
      let total = 0, len = 0;
      for (const i of at) {
        const x = data.v[i], t = data.tr[i], al = data.tAl[data.trRaw[i]], mo = months.get(E.keyOfDay(data.day[i], 'month'));
        total += x; mo.v += x; mo.n++; bump(songs, t, x); if (al > 0) bump(albums, al, x); bump(days, data.day[i], x); hours[data.hour[i]]++;
        if (!len && data.tDur[data.trRaw[i]]) len = data.tDur[data.trRaw[i]];
      }
      const big = Array.from(days.values()).sort((x, y) => y.n - x.n || y.v - x.v || x.id - y.id)[0];
      let peak = 0; for (let hh = 1; hh < 24; hh++) if (hours[hh] > hours[peak]) peak = hh;
      const byTime = (x, y) => y.v - x.v || y.n - x.n || x.id - y.id;
      const at0 = at[0], at1 = at[at.length - 1];
      return {
        kind, id, name: kind === 'artists' ? data.artists[id] : data.tTitle[id], artist: kind === 'artists' ? '' : data.artists[data.tA[id]],
        total, n: at.length, place: place + 1, of: order.length, share: all.total > 0 ? total / all.total : at.length / data.n, days: days.size,
        first: { ts: data.ts[at0], song: data.tTitle[data.tr[at0]] }, last: { ts: data.ts[at1], song: data.tTitle[data.tr[at1]] },
        bigDay: { day: big.id, n: big.n, v: big.v }, run: S.streaks(Array.from(days.keys()), data.asOfDay), peakHour: peak, peakShare: hours[peak] / at.length, length: len,
        months: Array.from(months.values()), songs: Array.from(songs.values()).sort(byTime).map((x) => Object.assign(x, song(data, x.id))),
        albums: Array.from(albums.values()).sort(byTime).map((x) => Object.assign(x, { name: data.albums[x.id] })),
        genres: Array.from(data.genres[kind === 'artists' ? id : data.tA[id]] || [], (q) => data.genreNames[q]),
      };
    });
  }

  const api = { KEEP_DAYS, KEEP_MIN, CRAZE_DAYS, CRAZE_MIN, oneDay, monthsBack, onThisDay, daily, records, crazes, discovery, seasons, genreMix, inBlock, study, compare, findArtist, findSong, detail };
  if (node && module.exports) module.exports = api; else root.Insights = api;
})(typeof self !== 'undefined' ? self : this);
