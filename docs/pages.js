/* The Discover, Statistics and Study pages, the artist and song pages, and the Compare section.
 * app.js owns the page and hands over its drawing tools (kit); the numbers come from insights.js. */
window.LDPages = function (kit) {
  'use strict';
  const E = window.Engine, I = window.Insights;
  const { h, sv, num, pct, plays, table, lazyDetails, delegate, niceScale, yAxis, roundTop, chartWidth, state, keep, store } = kit;
  const fmt = E.fmtHMS, hm = E.fmtHM;
  const data = () => kit.data();
  const dayName = (d) => E.dayLabel(d);
  const shortDay = (d) => { const p = E.dayParts(d); return E.MONTHS[p.m] + ' ' + p.d + ', ' + p.y; };
  const count = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many || one + 's');
  const enc = encodeURIComponent;
  const artistLink = (name, cls) => h('a', { class: 'plain-link ' + (cls || ''), href: '#/artist/' + enc(name) }, name);
  const songLink = (artist, title, cls) => h('a', { class: 'plain-link ' + (cls || ''), href: '#/song/' + enc(artist) + '/' + enc(title) }, title);

  function sec(id, title, cap) {
    return h('section', { id: id }, h('div', { class: 'head' }, h('div', null, h('h2', null, title), cap ? h('p', { class: 'cap' }, cap) : null)), Array.prototype.slice.call(arguments, 3));
  }
  /* One line of a list: rank or label, name with a smaller line under it, a value. */
  function line(name, sub, val, small) {
    return h('li', { class: 'line' }, h('div', null, h('div', { class: 'nm' }, name), sub ? h('div', { class: 'sb' }, sub) : null), h('div', { class: 'vl' }, val, small ? h('small', null, small) : null));
  }
  const list = (items) => h('ul', { class: 'lines' }, items);
  function segment(label, options, value, prefix, pick) {
    return h('div', { class: 'seg small', role: 'group', 'aria-label': label },
      options.map((o) => h('button', { type: 'button', 'data-fid': prefix + o[0], 'aria-pressed': String(value) === String(o[0]), onclick: () => pick(o[0]) }, o[1])));
  }

  /* A plain column chart. rows: { short, v, dim, part }; val(v) writes the label on the tallest bar. */
  function bars(rows, o) {
    const max = rows.reduce((m, r) => Math.max(m, r.v), 0), unit = o.unit || 1, sc = niceScale(max / unit || 1, o.ticks || 4);
    const L = 38, R = 8, T = 22, B = 28, Ht = o.height || 200, slot = Math.max(o.minSlot || 20, (chartWidth() - L - R) / Math.max(rows.length, 1));
    const W = Math.round(L + R + slot * rows.length), ih = Ht - T - B, scrolls = W > chartWidth() + 1;
    const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + Ht, width: W, height: Ht, role: 'group', 'aria-label': o.label });
    yAxis(svg, L, W - R, T, ih, sc, o.unitName || '', scrolls);
    const step = Math.max(1, Math.ceil((o.labelRoom || 42) / slot)), top = rows.findIndex((r) => r.v === max);
    rows.forEach((r, i) => {
      const cx = L + i * slot + slot / 2, bw = Math.min(24, slot - (slot > 12 ? 4 : 2)), hgt = (r.v / unit / sc.max) * ih, y = T + ih - hgt;
      const g = sv('g', { class: 'col', 'data-i': i, tabindex: 0, role: 'img', 'aria-label': o.info(r, i).title + ': ' + o.info(r, i).rows.map((x) => x.join(' ')).join(', ') });
      g.appendChild(sv('rect', { class: 'hit', x: L + i * slot, y: T - 4, width: slot, height: ih + B + 4 }));
      if (r.v > 0) g.appendChild(sv('path', { class: 'bar-mark' + (r.dim ? ' dim' : '') + (r.part ? ' part' : ''), d: roundTop(cx - bw / 2, y, bw, hgt, 4) }));
      if (i % step === 0) g.appendChild(sv('text', { x: cx, y: Ht - 9, 'text-anchor': 'middle' }, r.short));
      if (i === top && max > 0 && o.val) g.appendChild(sv('text', { x: Math.min(Math.max(cx, L + 16), W - R - 16), y: y - 6, 'text-anchor': 'middle', class: 'strong' }, o.val(r.v)));
      svg.appendChild(g);
    });
    delegate(svg, (i) => o.info(rows[i], i), o.pick ? (i) => o.pick(rows[i]) : null);
    const wrap = h('div', { class: 'scroll' }, svg);
    if (!scrolls) return h('div', { class: 'chart' }, wrap);
    // wider than the screen: start at the newest bar and keep the scale in place
    const scale = sv('svg', { class: 'y-fixed', viewBox: '0 0 ' + L + ' ' + Ht, width: L, height: Ht, 'aria-hidden': 'true' });
    yAxis(scale, L, L, T, ih, sc, o.unitName || '');
    requestAnimationFrame(() => { wrap.scrollLeft = wrap.scrollWidth; });
    return h('div', { class: 'scroll-wrap chart' }, wrap, scale);
  }
  function timeUnit(max) { return max >= 5400 ? { unit: 3600, unitName: 'hours' } : { unit: 60, unitName: 'minutes' }; }
  const maxOf = (rows) => rows.reduce((m, r) => Math.max(m, r.v), 0);

  // ================================================================== Discover
  let lookDay = null, mixGrain = 'month';
  function today() { return window.LD_DEMO ? data().asOfDay : E.localDay(Date.now()); }

  function dayCard(label, x) {
    return h('div', { class: 'daycard' },
      h('div', { class: 'l' }, label ? label + ', ' + dayName(x.day) : dayName(x.day)),
      x.n ? [h('div', { class: 'v' }, fmt(x.total)), h('div', { class: 'l' }, plays(x.n) + ' of ' + count(x.songs, 'song')),
        list(x.topSongs.slice(0, label ? 1 : 5).map((s) => line(songLink(s.sub, s.name), s.sub, plays(s.n))))]
        : h('div', { class: 'v quiet' }, 'No music that day'));
  }
  function onDay() {
    const d = data(), past = I.onThisDay(d, today());
    const out = h('div', { role: 'status' });
    const showDay = () => { out.textContent = ''; if (lookDay != null) out.appendChild(dayCard('', I.oneDay(d, lookDay))); };
    const input = h('input', { type: 'date', class: 'period', id: 'look-day', 'data-fid': 'look-day', min: E.isoDay(d.firstDay), max: E.isoDay(d.asOfDay), value: lookDay != null ? E.isoDay(lookDay) : null,
      onchange: (e) => { const v = e.target.value; lookDay = /^\d{4}-\d\d-\d\d$/.test(v) ? E.dayOfIso(v) : null; showDay(); } });
    showDay();
    return sec('onday', 'On this day', 'What you played on this date in the past.',
      past.length ? h('div', { class: 'daycards' }, past.map((x) => dayCard(x.label, x))) : h('p', { class: 'empty' }, 'Your history is not old enough yet. The first look back appears one month after it starts.'),
      d.firstDay > today() - 366 ? h('p', { class: 'cap', style: 'margin-top:12px' }, 'Past years join this list once your history goes back a full year. It starts on ' + shortDay(d.firstDay) + '.') : null,
      h('div', { class: 'field' }, h('label', { for: 'look-day' }, 'Look up any day'), input), out);
  }

  function recordsSec() {
    const d = data(), r = I.records(d), rows = [], sng = (id) => [songLink(d.artists[d.tA[id]], d.tTitle[id]), ' by ' + d.artists[d.tA[id]]];
    const put = (label, val, note) => rows.push(h('div', { class: 'fact' }, h('dt', null, label), h('dd', { class: 'v' }, val), h('dd', { class: 'n' }, note)));
    if (r.time) put('Most music in one day', fmt(r.time.v), dayName(r.time.day));
    if (r.plays) put('Most plays in one day', plays(r.plays.v), dayName(r.plays.day));
    if (r.songs) put('Most different songs in one day', num(r.songs.v), dayName(r.songs.day));
    if (r.artists) put('Most different artists in one day', num(r.artists.v), dayName(r.artists.day));
    if (r.oneSong) put('One song, most plays in a day', plays(r.oneSong.v), [sng(r.oneSong.id), '. ', dayName(r.oneSong.day)]);
    if (r.oneArtist) put('One artist, most plays in a day', plays(r.oneArtist.v), [artistLink(d.artists[r.oneArtist.id]), '. ', dayName(r.oneArtist.day)]);
    if (r.newArtists) put('Most new artists in one day', num(r.newArtists.v), dayName(r.newArtists.day) + '. The first 30 days of your history are left out, because everything was new then.');
    if (r.week) put('Biggest week', fmt(r.week.v), r.week.label + (r.week.inProgress ? ' (still running)' : ''));
    if (r.month) put('Biggest month', fmt(r.month.v), r.month.label + (r.month.inProgress ? ' (still running)' : ''));
    if (r.session) put('Longest session', fmt(r.session.dur), 'Started ' + kit.clockTime(r.session.start) + ' with ' + count(r.session.n, 'song') + '.');
    if (r.streak.longest) put('Longest streak', count(r.streak.longest, 'day'), 'Ended ' + dayName(r.streak.longestEnd) + '.');
    return sec('records', 'Records', 'The highest marks in your whole history.', h('dl', null, rows));
  }

  function discoverySec() {
    const x = I.discovery(data()), rows = x.rows;
    const top = maxOf(rows.map((r) => ({ v: r.songs })));
    const cards = [];
    if (x.perMonth) { cards.push([num(x.perMonth.songs), 'new songs in a typical month']); cards.push([num(x.perMonth.artists), 'new artists in a typical month']); }
    if (x.keepRate != null) cards.push([pct(x.keepRate), 'of new songs stay with you']);
    return sec('discovery', 'Discovery', 'New means the first time it appears anywhere in your history. A song stays with you when you play it on ' + I.KEEP_MIN + ' or more days within ' + I.KEEP_DAYS + ' days of finding it.',
      cards.length ? h('div', { class: 'dayparts three' }, cards.map((c) => h('div', { class: 'daypart' }, h('div', { class: 'v' }, c[0]), h('div', { class: 'l' }, c[1])))) : h('p', { class: 'cap' }, 'Averages appear once you have a full month after your first 30 days.'),
      h('p', { class: 'cap chart-title' }, 'New songs each month'),
      bars(rows.map((r) => Object.assign({ v: r.songs, dim: r.warm, part: r.inProgress }, r)), { label: 'New songs each month', unitName: 'songs', minSlot: 30, val: (v) => num(v),
        info: (r) => ({ title: r.label + (r.inProgress ? ' (so far)' : ''), rows: [[num(r.songs), 'new songs'], [num(r.artists), 'new artists'], r.settled ? [num(r.kept), 'stayed with you'] : ['Too early', 'to say what stays']] }) }),
      rows.some((r) => r.warm) ? h('div', { class: 'legend' }, h('span', null, h('i', { class: 'sq acc' }), 'New songs'), h('span', null, h('i', { class: 'sq' }), 'Start of your history, when old favorites also look new')) : null,
      lazyDetails('Table view', () => table(['Month', 'New songs', 'New artists', 'Stayed'], rows.slice().reverse().map((r) => [r.label + (r.inProgress ? ' (so far)' : ''), num(r.songs), num(r.artists), r.settled ? num(r.kept) + (r.songs ? ' (' + pct(r.kept / r.songs) + ')' : '') : 'Too early']))),
      top === 0 ? h('p', { class: 'empty' }, 'No songs yet.') : null);
  }

  function obsessions() {
    const d = data(), day = I.daily(d), cz = I.crazes(d);
    const block = (title, cap, items, none) => h('div', { class: 'group' }, h('h3', null, title), h('p', { class: 'cap' }, cap), items.length ? list(items) : h('p', { class: 'cap', style: 'padding:12px 0' }, none));
    return sec('obsess', 'Obsessions', 'What you played again and again.',
      block('On repeat in one day', 'Each song at its heaviest day.', day.repeats.map((x) => line(songLink(x.artist, x.name), x.artist + ', ' + shortDay(x.day), plays(x.v))), 'No song has been played three times in one day yet.'),
      block('One-week crazes', 'At least ' + I.CRAZE_MIN + ' plays inside ' + I.CRAZE_DAYS + ' days, and at least half of all the plays the song ever got.', cz.map((x) => line(songLink(x.artist, x.name), x.artist + ', ' + shortDay(x.start) + (x.going ? ', still going' : ''), plays(x.v), 'of ' + num(x.total) + ' ever')), 'None yet. Your favorites last longer than a week.'),
      block('Artists, days in a row', 'The longest run of days with at least one song by the artist.', day.runs.map((x) => line(artistLink(x.name), shortDay(x.start) + ' to ' + shortDay(x.end) + (x.going ? ', still going' : ''), count(x.v, 'day'))), 'No artist has been played two days in a row yet.'));
  }

  function seasonsSec() {
    const s = I.seasons(data()), u = timeUnit(maxOf(s.months));
    const known = s.seasons.filter((x) => x.days > 0);
    return sec('seasons', 'Time of year', 'Average listening per day in each calendar month.' + (s.repeated ? ' Months seen in more than one year are averaged together.' : ''),
      s.covered < 12 ? h('p', { class: 'cap' }, 'Your history covers ' + s.covered + ' of the 12 calendar months so far. Until months repeat, this shows what happened and not a seasonal habit.') : null,
      bars(s.months.map((m) => Object.assign({ short: m.label }, m)), Object.assign({ label: 'Average listening per day by month of the year', minSlot: 24, labelRoom: 26, val: (v) => hm(v),
        info: (m) => ({ title: m.label, rows: m.days ? [[fmt(m.v), 'a day on average'], [num(m.days), 'days of history'], [num(m.years), m.years === 1 ? 'year' : 'years']] : [['No history', 'in this month yet']] }) }, u)),
      h('div', { class: 'dayparts' }, known.map((x) => h('div', { class: 'daypart' }, h('div', { class: 'v' }, hm(x.v)), h('div', { class: 'l' }, x.name + ' (' + x.range + '), per day'), h('div', { class: 'l' }, count(x.days, 'day') + ' of history')))),
      lazyDetails('Table view', () => table(['Month', 'Per day', 'Days covered'], s.months.map((m) => [m.label, m.days ? fmt(m.v) : 'None', num(m.days)]))));
  }

  /* One small strip per genre on a shared scale, so they can be compared down the page. */
  function genreSec() {
    const g = I.genreMix(data(), mixGrain, 6), P = g.periods, W = chartWidth(), n = P.length, Ht = 54, B = 0;
    let max = 0; g.genres.forEach((x) => x.by.forEach((s) => { if (s > max) max = s; }));
    const slot = W / Math.max(n, 1), thin = (k) => P[k].total < 3600;
    const strips = g.genres.map((x) => {
      const svg = sv('svg', { class: 'fluid', viewBox: '0 0 ' + W + ' ' + Ht, role: 'group', 'aria-label': x.name + ', share of listening over time' });
      svg.appendChild(sv('line', { class: 'axis-line', x1: 0, x2: W, y1: Ht - B - 0.5, y2: Ht - B - 0.5 }));
      x.by.forEach((s, k) => {
        const m = sv('g', { class: 'col', 'data-i': k });
        m.appendChild(sv('rect', { class: 'hit', x: k * slot, y: 0, width: slot, height: Ht }));
        const hgt = s && max ? (s / max) * (Ht - B - 4) : 0, bw = Math.max(1.5, Math.min(24, slot - 2));
        if (hgt > 0) m.appendChild(sv('path', { class: 'bar-mark' + (thin(k) ? ' dim' : '') + (P[k].inProgress ? ' part' : ''), d: roundTop(k * slot + (slot - bw) / 2, Ht - B - hgt, bw, hgt, 3) }));
        svg.appendChild(m);
      });
      delegate(svg, (k) => ({ title: x.name + ', ' + P[k].label + (P[k].inProgress ? ' (so far)' : ''), rows: [[x.by[k] == null ? 'No listening' : pct(x.by[k], 1), x.by[k] == null ? '' : 'of the time'], [fmt(x.secs[k]), 'listened']] }));
      let hi = -1; x.by.forEach((s, k) => { if (!thin(k) && (hi < 0 || s > x.by[hi])) hi = k; });
      return h('div', { class: 'strip' }, h('div', { class: 'strip-head' }, h('strong', null, x.name), h('span', null, pct(x.share) + ' overall' + (hi >= 0 && n > 1 ? ', most in ' + P[hi].label + ' (' + pct(x.by[hi]) + ')' : ''))), svg);
    });
    return sec('mix', 'Genres over time', 'Your six biggest genres, each as a share of the time you listened. All strips use the same scale.',
      segment('Group by', [['week', 'Weeks'], ['month', 'Months'], ['quarter', 'Quarters']], mixGrain, 'mix-', (v) => { mixGrain = v; kit.redraw('mix', genreSec); }),
      strips.length ? h('div', { class: 'strips' }, strips, h('div', { class: 'strip-axis' }, h('span', null, P[0].label), n > 1 ? h('span', null, P[n - 1].label) : null)) : h('p', { class: 'empty' }, 'No genres are known yet.'),
      P.some((p, k) => thin(k) && p.total > 0) ? h('p', { class: 'cap' }, 'Paler bars had less than an hour of music, so their shares mean little.') : null,
      h('p', { class: 'cap' }, 'Artists with several tags split their time evenly between them. ' + (g.untagged > 0.005 ? pct(g.untagged) + ' of your time is by artists with no genre tag.' : '')),
      lazyDetails('Table view', () => h('div', { class: 'scroll' }, table(['Period'].concat(g.genres.map((x) => x.name)), P.map((p, k) => [p.label].concat(g.genres.map((x) => (x.by[k] == null ? 'None' : pct(x.by[k]))))).reverse()))));
  }
  function discover() {
    return [h('section', { class: 'page-intro' }, h('p', { class: 'cap' }, 'This page always looks at your whole history.')), onDay(), recordsSec(), discoverySec(), obsessions(), seasonsSec(), genreSec()];
  }

  // ================================================================== Compare (on the overview)
  let other = null; // the period chosen to compare with; null = the one just before
  function compare() {
    const d = data(), grain = state.grain === 'all' ? 'month' : state.grain, keys = E.periodKeys(d, grain);
    const A = state.grain === 'all' ? keys[keys.length - 1] : state.key, at = keys.indexOf(A);
    const head = 'Compare';
    if (keys.length < 2) return sec('compare', head, null, h('p', { class: 'empty' }, 'There is only one ' + grain + ' in your history so far, so there is nothing to compare it with.'));
    let B = other && other.grain === grain && other.key !== A && keys.indexOf(other.key) >= 0 ? other.key : keys[at > 0 ? at - 1 : 1];
    const c = I.compare(d, grain, A, B), a = c.a, b = c.b, nA = E.labelOf(A, grain), nB = E.labelOf(B, grain);
    const pick = h('select', { class: 'period', id: 'cmp', 'data-fid': 'cmp', onchange: (e) => { other = { grain, key: e.target.value }; kit.redraw('compare', compare); } },
      keys.slice().reverse().filter((k) => k !== A).map((k) => h('option', { value: k, selected: k === B }, E.labelOf(k, grain))));
    const diff = (x, y, unit) => { // change from B to A
      if (!(y > 0)) return x > 0 ? 'New' : 'Same';
      if (unit === 'pts') { const p = Math.round(x * 100) - Math.round(y * 100); return p === 0 ? 'Same' : (p > 0 ? '+' : '\u2212') + count(Math.abs(p), 'point'); }
      const r = Math.round((x / y - 1) * 100); return r === 0 ? 'Same' : (r > 0 ? '+' : '\u2212') + Math.abs(r) + '%';
    };
    const rows = [
      ['Time listened', hm(a.total), hm(b.total), diff(a.total, b.total)],
      ['Plays', num(a.n), num(b.n), diff(a.n, b.n)],
      ['Average day', hm(a.day.mean || 0), hm(b.day.mean || 0), diff(a.day.mean, b.day.mean)],
      ['Days with music', num(a.day.active), num(b.day.active), diff(a.day.active, b.day.active)],
      ['Different songs', num(a.uniq.tracks), num(b.uniq.tracks), diff(a.uniq.tracks, b.uniq.tracks)],
      ['Different artists', num(a.uniq.artists), num(b.uniq.artists), diff(a.uniq.artists, b.uniq.artists)],
      ['Replay rate', pct(a.mix.replayRate), pct(b.mix.replayRate), diff(a.mix.replayRate, b.mix.replayRate, 'pts')],
    ];
    const notes = [];
    if (c.days) notes.push('One of these is still running, so both are cut to their first ' + count(c.days, 'day') + '. Today is not over yet.');
    if (c.partA || c.partB) notes.push((c.partA ? nA : nB) + ' began before your history starts on ' + shortDay(d.firstDay) + ', so part of it is missing and the comparison is not fair.');
    const two = (v, max, cls) => h('div', { class: 'trk' }, h('b', { class: cls, style: 'width:' + (v > 0 ? Math.max(1, (v / max) * 100) : 0).toFixed(1) + '%' }));
    const mover = (m, kind, max) => h('li', { class: 'mover' },
      h('div', { class: 'nm' }, kind === 'artists' ? artistLink(m.name) : m.name, m.isNew ? h('span', { class: 'tag' }, 'not in ' + nB) : null),
      h('div', { class: 'vl' }, (m.d > 0 ? '+' : '\u2212') + (c.artists.useTime ? hm(Math.abs(m.d)) : num(Math.abs(m.d)))),
      two(m.a, max, ''), two(m.b, max, 'was'));
    const moves = (title, kind, x) => {
      const all = x.up.concat(x.down), max = all.reduce((s, m) => Math.max(s, m.a, m.b), 0) || 1;
      return all.length ? h('div', { class: 'group' }, h('h3', null, title), h('ul', { class: 'lines' }, all.map((m) => mover(m, kind, max)))) : null;
    };
    return sec('compare', head, state.grain === 'all' ? 'Your newest month against the one before. Pick a year, quarter, month or week above to compare that instead.' : null,
      h('div', { class: 'field' }, h('label', { for: 'cmp' }, nA + ' against'), pick),
      notes.map((n) => h('p', { class: 'cap' }, n)),
      a.n || b.n ? [h('table', { class: 'tbl plain cmp' }, h('thead', null, h('tr', null, ['', E.shortLabel(A, grain), E.shortLabel(B, grain), 'Change'].map((t, i) => h('th', { class: i ? 'r' : '' }, t)))),
        h('tbody', null, rows.map((r) => h('tr', null, r.map((v, i) => h('td', { class: (i ? 'r ' : '') + 'num' }, h('span', null, v))))))),
      h('div', { class: 'legend' }, h('span', null, h('i', { class: 'sq acc' }), nA), h('span', null, h('i', { class: 'sq' }), nB)),
      moves('Artists that moved most', 'artists', c.artists), c.genres.up.length + c.genres.down.length ? lazyDetails('Genres that moved most', () => moves('Genres that moved most', 'genres', c.genres)) : null] : h('p', { class: 'empty' }, 'There is no listening in either period.'));
  }

  // ================================================================== Statistics
  function more(label, value, plain, how) {
    return h('details', { class: 'fact xfact' }, h('summary', null, h('span', { class: 'k' }, label), h('span', { class: 'v' }, value), h('span', { class: 'n' }, plain)),
      h('div', { class: 'how' }, how.map((t) => h('p', null, t))));
  }
  const P = E.fmtP;
  function histogram(a) {
    const v = Array.from(a.daily.v), max = Math.max.apply(null, v), zero = v.filter((x) => x === 0).length;
    const steps = [300, 600, 900, 1800, 3600, 7200, 10800, 14400], step = steps.find((s) => max / s <= 12) || 21600;
    const nb = Math.max(1, Math.ceil((max + 1e-9) / step)), bins = Array.from({ length: nb }, (_, k) => ({ v: 0, lo: k * step, hi: (k + 1) * step }));
    v.forEach((x) => { if (x > 0) bins[Math.min(nb - 1, Math.floor(x / step))].v++; });
    const lab = (s) => (step >= 3600 ? s / 3600 + 'h' : step === 1800 ? s / 3600 + 'h' : s / 60 + 'm');
    const range = (r) => (r.zero ? 'No music' : hm(r.lo) + ' to ' + hm(r.hi));
    const rows = [{ v: zero, zero: true, short: 'None', dim: true }].concat(bins.map((b) => Object.assign(b, { short: lab(b.lo) })));
    return [h('p', { class: 'cap chart-title' }, 'How many days fall in each range'),
      bars(rows, { label: 'Number of days by time listened', unitName: 'days', minSlot: 18, labelRoom: 34, val: (x) => num(x), info: (r) => ({ title: range(r), rows: [[num(r.v), r.v === 1 ? 'day' : 'days'], [pct(r.v / v.length), 'of all days']] }) }),
      h('p', { class: 'cap' }, 'Each bar starts at the time written under it. The average day is ' + hm(a.day.mean) + ' and the typical day is ' + hm(a.day.median) + '.' + (a.day.mean > a.day.median * 1.15 ? ' The average is higher because a few very long days pull it up.' : ''))];
  }
  function weekdayChart(a) {
    const n = new Int32Array(7); for (let k = 0; k < a.daily.length; k++) n[E.weekdayOf(a.daily.start + k)]++;
    const rows = Array.from(a.hr.wd, (s, i) => ({ short: E.WEEKDAYS[i], v: n[i] ? s / n[i] : 0, days: n[i], dim: i < 5 }));
    return [h('p', { class: 'cap chart-title' }, 'Average time for each day of the week'),
      bars(rows, Object.assign({ label: 'Average time by day of the week', height: 180, val: (x) => hm(x), info: (r) => ({ title: r.short, rows: [[fmt(r.v), 'on average'], [num(r.days), 'of these in the period']] }) }, timeUnit(maxOf(rows)))),
      h('div', { class: 'legend' }, h('span', null, h('i', { class: 'sq acc' }), 'Weekend'), h('span', null, h('i', { class: 'sq' }), 'Weekday'))];
  }
  function trendChart(a) {
    const d = a.daily, t = a.trend, W = chartWidth(), Ht = 200, L = 38, R = 12, T = 22, B = 28, iw = W - L - R, ih = Ht - T - B;
    let max = 0; for (const x of d.v) if (x > max) max = x;
    const u = timeUnit(max), sc = niceScale(max / u.unit || 1, 4), X = (k) => L + (k + 0.5) * iw / d.length, Y = (s) => T + ih - (Math.max(0, s) / u.unit / sc.max) * ih;
    const svg = sv('svg', { class: 'fluid', viewBox: '0 0 ' + W + ' ' + Ht, role: 'img', 'aria-label': 'Daily totals with the fitted straight line' });
    yAxis(svg, L, W - R, T, ih, sc, u.unitName);
    let dots = ''; for (let k = 0; k < d.length; k++) dots += 'M' + X(k).toFixed(1) + ',' + Y(d.v[k]).toFixed(1) + 'h0';
    svg.appendChild(sv('path', { class: 'day-dots', d: dots }));
    svg.appendChild(sv('line', { class: 'avg-line', x1: X(0), x2: X(d.length - 1), y1: Y(t.intercept), y2: Y(t.intercept + t.slope * (d.length - 1)) }));
    [[0, 'start'], [d.length - 1, 'end']].forEach((x) => { const p = E.dayParts(d.start + x[0]); svg.appendChild(sv('text', { x: x[0] ? W - R : L, y: Ht - 9, 'text-anchor': x[1] }, E.MONTHS[p.m] + ' ' + p.d)); });
    svg.setAttribute('data-tipzone', '');
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect(), k = Math.max(0, Math.min(d.length - 1, Math.floor(((e.clientX - r.left) * (W / r.width) - L) / iw * d.length)));
      kit.showTip(e.clientX, e.clientY, dayName(d.start + k), [[fmt(d.v[k]), 'listened'], [fmt(Math.max(0, t.intercept + t.slope * k)), 'on the line']]);
    });
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') kit.hideTip(); });
    return [h('p', { class: 'cap chart-title' }, 'Every day, and the straight line that fits best'), h('div', { class: 'chart' }, svg),
      h('div', { class: 'legend' }, h('span', null, h('i', { class: 'sq' }), 'One day'), h('span', null, h('i', { class: 'ln' }), 'Best-fitting line'))];
  }

  function stats(a) {
    const d = a.day, m = a.mix, unit = a.total > 0 ? 'time' : 'plays', out = [];
    const where = state.grain === 'all' ? 'all time' : a.label;
    const open = h('button', { class: 'pill', type: 'button', 'data-fid': 'open-all', 'aria-expanded': false, onclick: (e) => {
      const on = e.currentTarget.getAttribute('aria-expanded') !== 'true';
      document.querySelectorAll('.xfact').forEach((x) => { x.open = on; });
      e.currentTarget.setAttribute('aria-expanded', String(on)); e.currentTarget.textContent = on ? 'Hide all the working' : 'Show all the working';
    } }, 'Show all the working');
    out.push(h('section', { class: 'page-intro' }, h('p', { class: 'cap' }, 'These numbers cover ' + where + '. Tap any of them to see how it is worked out.'), h('p', { style: 'margin-top:10px' }, open)));

    out.push(sec('stats', 'Your days', null, h('div', null,
      more('Average day', fmt(d.mean), 'Across ' + count(d.count, 'calendar day') + '.', ['Total time divided by the number of days: ' + fmt(a.total) + ' \u00f7 ' + num(d.count) + ' = ' + fmt(d.mean) + '.', 'Days with no music count as zero. The newest day may still be running, which pulls the average down a little.']),
      more('Typical day (median)', fmt(d.median), 'Half of your days are above this and half are below.', ['All ' + num(d.count) + ' daily totals are sorted from smallest to largest, and this is the middle one.', 'One huge day barely moves the median, so it describes an ordinary day better than the average does.']),
      more('Spread (standard deviation)', fmt(d.sd), isFinite(d.cv) ? 'That is ' + pct(d.cv) + ' of the average. A higher share means more uneven days.' : 'Needs at least two days.', ['Take how far each day is from the average, square it, add them up, divide by the number of days minus one, and take the square root.', 'The percentage is the spread divided by the average, called the coefficient of variation.']),
      more('Biggest day', fmt(d.max), d.maxDay != null ? dayName(d.maxDay) + '.' : '', ['The largest daily total. A song belongs to the day it started on.']),
      more('Top 10% of days', 'Above ' + hm(d.p90), 'On your heaviest days you listen at least this much.', ['The 90th percentile of daily totals: nine days in ten are at or below it. When it falls between two days, the value is read off in between.']),
      more('Days with music', num(d.active) + ' of ' + num(d.count), pct(d.count ? d.active / d.count : 0) + ' of days.', ['Calendar days with at least one play, divided by all calendar days in the period.'])),
    a.total > 0 && d.count >= 7 ? histogram(a) : null));

    const pat = [];
    if (a.trend) {
      const t = a.trend, up = t.perWeek >= 0, clear = t.p < 0.05;
      pat.push(more('Trend', (up ? '+' : '\u2212') + hm(Math.abs(t.perWeek)) + ' per week', clear ? 'Your daily listening is ' + (up ? 'rising' : 'falling') + ' over this period.' : 'This is too small to tell apart from ordinary ups and downs.',
        ['A straight line is fitted to the ' + num(t.n) + ' daily totals by least squares. Its slope, times seven, is the change per week.', 'R\u00b2 = ' + t.r2.toFixed(2) + ': the line explains ' + pct(t.r2) + ' of the day-to-day differences. ' + P(t.p) + ' is the chance of a slope at least this steep if there were no trend.', 'The test assumes each day is independent of the day before. Listening is not quite like that, so the p-value looks more certain than it should.']));
    } else pat.push(more('Trend', 'Not yet', 'A trend needs at least 14 days in the period.', ['With fewer days, a single busy weekend would decide the answer.']));
    if (a.weekend) {
      const w = a.weekend, hi = w.weekend > w.weekday ? 'weekends' : 'weekdays', clear = w.p < 0.05;
      pat.push(more('Weekdays and weekends', hm(w.weekday) + ' and ' + hm(w.weekend), clear ? 'You listen more on ' + hi + '.' : 'The difference is too small to call.',
        ['The average of ' + num(w.nWeekday) + ' weekdays against ' + num(w.nWeekend) + ' weekend days (Saturday and Sunday).', 'Welch t-test, which allows the two groups to have different spreads: ' + P(w.p) + '. Effect size (Cohen\u2019s d) ' + Math.abs(w.d).toFixed(2) + ', which is ' + kit.effectWord(w.d) + '.', Math.min(w.nWeekday, w.nWeekend) < 30 ? 'One group has fewer than 30 days, so treat this with caution.' : 'Both groups have at least 30 days.']));
    }
    if (a.peakHour != null) pat.push(more('Busiest hour', E.fmtHour(a.peakHour), pct(a.hr.sec[a.peakHour] / a.total, 1) + ' of your listening time falls in this hour.', ['Time is added up for each of the 24 hours by when each song started, on the clock of this device. This is the hour with the most.']));
    pat.push(more('Morning share', pct(a.dayparts[0].share), 'From 5 AM to noon.', ['Time in songs started between 5:00 and 11:59, divided by all time: ' + fmt(a.dayparts[0].v) + ' \u00f7 ' + fmt(a.total) + '.']));
    pat.push(more('Late-night share', pct(a.dayparts[3].share), 'From 10 PM to 5 AM.', ['Time in songs started between 22:00 and 4:59, divided by all time: ' + fmt(a.dayparts[3].v) + ' \u00f7 ' + fmt(a.total) + '.']));
    out.push(sec('patterns', 'Patterns', null, h('div', null, pat), a.trend && a.total > 0 ? trendChart(a) : null, a.total > 0 && d.count >= 14 ? weekdayChart(a) : null));

    const va = [
      more('Effective number of artists', m.effectiveArtists.toFixed(1), 'Your variety is the same as ' + num(Math.max(1, m.effectiveArtists)) + ' equally played ' + (Math.round(m.effectiveArtists) <= 1 ? 'artist' : 'artists') + ', out of ' + num(a.uniq.artists) + '.', ['Each artist has a share p of your ' + unit + '. The Shannon entropy is H = \u2212\u03a3 p \u00d7 ln(p), and this number is e to the power H.', 'If you played every artist equally it would equal ' + num(a.uniq.artists) + '. If you played only one artist it would be 1.']),
      more('Top artist share', pct(m.topArtistShare, 1), 'Share of ' + unit + ' that goes to your number one artist.', ['The ' + unit + ' of your top artist divided by your total ' + unit + '.']),
      more('Top 5 artists share', pct(m.top5Share, 1), 'Share of ' + unit + ' that goes to your five biggest artists.', ['The ' + unit + ' of your top five artists added together, divided by your total ' + unit + '.']),
      more('Concentration (Gini)', m.gini.toFixed(2), '0 means every artist gets the same share. Near 1 means one artist takes nearly everything.', ['Artists are sorted from least to most played, and the running total is compared with a perfectly even split. This is the same measure economists use for income.', 'Most listeners score high, because almost everyone has many artists they played only once or twice.']),
      more('Replay rate', pct(m.replayRate), 'Share of plays that repeat a song already played in this period.', ['1 minus different songs divided by plays: 1 \u2212 ' + num(a.uniq.tracks) + ' \u00f7 ' + num(a.n) + '.', 'Longer periods always score higher, because there is more time to repeat. Compare periods of the same length only.']),
    ];
    if (a.discovery) va.push(more('New artists', num(a.discovery.fresh) + ' of ' + num(a.discovery.of), 'Artists whose first play ever falls in this period.', ['For each artist in the period, the script looks up the first play in your whole history and checks whether it falls inside these dates.']));
    out.push(sec('variety', 'Variety', null, h('div', null, va)));

    const se = [];
    if (a.sessions) {
      const s = a.sessions, gap = E.SESSION_GAP / 60;
      se.push(more('Sessions', num(s.count), 'Separate sittings with music.', ['A session is a run of songs with no break longer than ' + gap + ' minutes. A break is measured from the end of one song to the start of the next.']));
      se.push(more('Typical session', fmt(s.median), 'The average is ' + fmt(s.mean) + ', with about ' + s.tracksMean.toFixed(1) + ' songs.', ['The middle value of all ' + num(s.count) + ' session lengths, each from the start of its first song to the end of its last.', 'Songs of unknown length are counted at your typical song length here.']));
      se.push(more('Longest session', fmt(s.longest.dur), 'Started ' + kit.clockTime(s.longest.start) + ' with ' + count(s.longest.n, 'song') + '.', ['Short breaks inside a session are included, so this can be longer than the music itself.']));
    }
    const st = a.streak;
    se.push(more('Longest streak', count(st.longest, 'day'), st.longestEnd != null ? 'Ended ' + dayName(st.longestEnd) + '.' : 'No music in this period.', ['The longest run of calendar days in a row with at least one play.']));
    se.push(a.periodOver ? more('Streak at the end', count(st.current, 'day'), 'Days in a row with music up to the last day of ' + a.label + '.', ['Counted backward from the last day of the period.'])
      : more('Current streak', count(st.current, 'day'), 'Days in a row with music up to the latest update.', ['Counted backward from the newest day. Today does not break the streak until it is over.']));
    out.push(sec('sittings', 'Sessions and streaks', null, h('div', null, se)));
    out.push(h('section', { class: 'page-intro' }, h('p', { class: 'cap' }, 'Time is an estimate for everything except Spotify plays. Scrobbles record when a song started and not how long you heard it. The overview page explains how time is counted and lets you change it.')));
    return out;
  }

  // ================================================================== Study
  const RULE0 = { days: [0, 1, 2, 3, 4], from: 18, to: 23 };
  let rule = null;
  function loadRule() {
    try { const r = JSON.parse(store('study', '')); if (Array.isArray(r.days) && r.from >= 0 && r.from < 24 && r.to > 0 && r.to <= 24 && r.from !== r.to) return { days: r.days.filter((d) => d >= 0 && d < 7), from: r.from, to: r.to, own: true }; } catch (e) { /* not set yet */ }
    return Object.assign({}, RULE0);
  }
  function setRule(ch) { rule = Object.assign({}, rule, ch, { own: true }); rule.days = rule.days.slice().sort(); keep('study', JSON.stringify(rule)); kit.redrawPage(); }
  const hourName = (x) => (x === 24 ? 'Midnight' : E.fmtHour(x));
  function study(a) {
    const d = data(); rule = rule || loadRule();
    const sel = (id, label, from, to, val, pick) => h('div', { class: 'field half' }, h('label', { for: id }, label), h('select', { class: 'period', id: id, 'data-fid': id, onchange: (e) => pick(+e.target.value) },
      Array.from({ length: to - from + 1 }, (_, i) => i + from).map((x) => h('option', { value: x, selected: x === val }, hourName(x)))));
    const late = rule.from >= rule.to;
    const set = sec('rule', 'Study hours', rule.own ? 'Saved on this device only.' : 'Weekday evenings are only a starting guess. Set your own days and hours here.',
      h('div', { class: 'seg small days', role: 'group', 'aria-label': 'Study days' }, E.WEEKDAYS.map((w, i) => h('button', { type: 'button', 'data-fid': 'sd-' + i, 'aria-pressed': rule.days.indexOf(i) >= 0,
        onclick: () => setRule({ days: rule.days.indexOf(i) >= 0 ? rule.days.filter((x) => x !== i) : rule.days.concat(i) }) }, w))),
      h('div', { class: 'fields' },
        sel('st-from', 'From', 0, 23, rule.from, (v) => setRule({ from: v, to: v === rule.to ? (v % 24) + 1 : rule.to })),
        sel('st-to', 'Until', 1, 24, rule.to, (v) => setRule({ to: v, from: v === rule.from ? v - 1 : rule.from }))),
      late && rule.days.length ? h('p', { class: 'cap' }, 'These hours run past midnight. The early hours count toward the day they started on.') : null,
      h('p', { class: 'cap' }, 'Scrobbles do not say what you were doing, so this counts all music in these hours as study music.'));
    if (!rule.days.length) return [set, h('p', { class: 'empty' }, 'Pick at least one day.')];
    const x = I.study(d, a, rule), on = x.on, off = x.off;
    if (!on.n) return [set, h('p', { class: 'empty' }, 'There is no music in these hours in this period.')];
    const mins = (o) => (o.perHour / 60).toFixed(0) + ' min';
    const result = sec('studied', 'While you study', null,
      h('div', { class: 'hero-num mini', 'aria-label': fmt(on.v) }, fmt(on.v)),
      h('p', { class: 'cap' }, pct(x.share) + ' of your listening' + (state.grain === 'all' ? '' : ' in ' + a.label) + ', on ' + count(on.days, 'day') + '.'),
      h('table', { class: 'tbl plain cmp' }, h('thead', null, h('tr', null, ['', 'Study hours', 'Other hours'].map((t, i) => h('th', { class: i ? 'r' : '' }, t)))),
        h('tbody', null, [['Music per hour', mins(on), mins(off)], ['Plays', num(on.n), num(off.n)], ['Different songs', num(on.songs), num(off.songs)], ['Different artists', num(on.artists), num(off.artists)]]
          .map((r) => h('tr', null, r.map((v, i) => h('td', { class: (i ? 'r ' : '') + 'num' }, h('span', null, v))))))),
      h('p', { class: 'cap' }, 'Music per hour spreads your listening over every hour in the block, whether or not you were listening. Other hours include sleep.'),
      x.weeks.length > 1 ? [h('p', { class: 'cap chart-title' }, 'Music in study hours, week by week'),
        bars(x.weeks.slice(-26), Object.assign({ label: 'Music in study hours each week', minSlot: 20, height: 180, val: (v) => hm(v), info: (r) => ({ title: r.label, rows: [[fmt(r.v), 'in study hours']] }) }, timeUnit(maxOf(x.weeks.slice(-26))))),
        x.weeks.length > 26 ? h('p', { class: 'cap' }, 'Showing the latest 26 weeks.') : null] : null);
    const g = x.genres.filter((y) => y.on >= 0.01 || y.off >= 0.01), more2 = g.filter((y) => y.diff >= 0.01).slice(0, 4), less = g.filter((y) => y.diff <= -0.01).slice(-4).reverse();
    const row = (y) => line(y.name, pct(y.on) + ' while studying, ' + pct(y.off) + ' otherwise', (y.diff > 0 ? '+' : '\u2212') + count(Math.round(Math.abs(y.diff) * 100), 'point'));
    const sound = sec('studymix', 'Your study sound', 'How your genres shift when you study. Small totals make these jump around.',
      more2.length ? h('div', { class: 'group' }, h('h3', null, 'More when studying'), list(more2.map(row))) : null, less.length ? h('div', { class: 'group' }, h('h3', null, 'Less when studying'), list(less.map(row))) : null,
      !more2.length && !less.length ? h('p', { class: 'empty' }, 'Your genres are the same in and out of study hours.') : null);
    const tops = sec('studytop', 'Top study music', null,
      h('div', { class: 'group' }, h('h3', null, 'Artists'), list(on.topArtists.map((y) => line(artistLink(y.name), null, fmt(y.v), plays(y.n))))),
      h('div', { class: 'group' }, h('h3', null, 'Songs'), list(on.topSongs.map((y) => line(songLink(y.artist, y.name), y.artist, fmt(y.v), plays(y.n))))));
    return [set, result, sound, tops];
  }

  // ================================================================== one artist or song
  function detail(kind, id) {
    const d = data(), x = id >= 0 ? I.detail(d, kind, id) : null, art = kind === 'artists';
    const back = h('p', { class: 'back' }, h('button', { class: 'pill', type: 'button', 'data-fid': 'back', onclick: kit.back }, 'Back'));
    if (!x) return [h('section', { class: 'page-intro' }, back, h('p', { class: 'empty' }, 'That ' + (art ? 'artist' : 'song') + ' is not in your history.'))];
    const date = (ts) => new Date(ts * 1000).toLocaleDateString([], { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
    const kp = [[plays(x.n).replace(/ plays?/, ''), x.n === 1 ? 'Play' : 'Plays'], ['#' + num(x.place), 'of ' + count(x.of, art ? 'artist' : 'song')], [pct(x.share, 1), 'of all time'], [num(x.days), x.days === 1 ? 'Day' : 'Days'],
      art ? [num(x.songs.length), x.songs.length === 1 ? 'Song' : 'Songs'] : [x.length ? fmt(x.length) : 'Unknown', 'Length'], [count(x.run.longest, 'day'), 'Longest run']];
    const head = h('section', { class: 'hero' }, back, h('p', { class: 'what' }, art ? 'Artist' : ['Song by ', artistLink(x.artist)]), h('h2', { class: 'big-name' }, x.name),
      h('div', { class: 'hero-num', 'aria-label': fmt(x.total) }, x.total > 0 ? kit.bigTime(x.total) : plays(x.n)),
      x.total > 0 ? null : h('p', { class: 'note' }, 'No source knows the length, so plays are shown instead of time.'),
      h('div', { class: 'kpis' }, kp.map((k) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, k[0]), h('div', { class: 'l' }, k[1])))));
    const f = (l, v, n) => h('div', { class: 'fact' }, h('dt', null, l), h('dd', { class: 'v' }, v), n ? h('dd', { class: 'n' }, n) : null);
    const facts = sec('story', 'The story so far', null, h('dl', null,
      f('First play', date(x.first.ts), art ? x.first.song : null), f('Latest play', date(x.last.ts), art ? x.last.song : null),
      f('Heaviest day', plays(x.bigDay.n), dayName(x.bigDay.day)),
      x.n >= 5 ? f('Favorite hour', E.fmtHour(x.peakHour), pct(x.peakShare) + ' of plays start in this hour.') : null,
      x.genres.length ? f('Genres', x.genres.join(', '), art ? null : 'These are the tags of the artist.') : null));
    const byTime = x.total > 0, rows = x.months.map((m) => ({ label: m.label, short: m.short, v: byTime ? m.v : m.n, t: m.v, n: m.n })), u = byTime ? timeUnit(maxOf(rows)) : { unit: 1, unitName: 'plays' };
    const line1 = sec('timeline', 'Month by month', null, bars(rows, Object.assign({ label: x.name + ' by month', minSlot: 26, val: (v) => (byTime ? hm(v) : num(v)), info: (r) => ({ title: r.label, rows: [[fmt(r.t), 'listened'], [plays(r.n), '']] }) }, u)),
      lazyDetails('Table view', () => table(['Month', 'Time listened', 'Plays'], x.months.slice().reverse().map((m) => [m.label, fmt(m.v), num(m.n)]))));
    const cut = (title, items, make) => { const SHOW = 10, ul = list(items.slice(0, SHOW).map(make)); let btn = null;
      if (items.length > SHOW) btn = h('div', { class: 'more' }, h('button', { class: 'pill', type: 'button', onclick: (e) => { items.slice(SHOW).forEach((y) => ul.appendChild(make(y))); e.currentTarget.remove(); } }, 'Show all ' + num(items.length)));
      return sec(title === 'Songs' ? 'dsongs' : 'dalbums', title, null, ul, btn); };
    return [head, facts, line1, art ? cut('Songs', x.songs, (s) => line(songLink(x.name, s.name), null, fmt(s.v), plays(s.n))) : null,
      x.albums.length ? cut(x.albums.length === 1 && !art ? 'Album' : 'Albums', x.albums, (s) => line(s.name, null, fmt(s.v), plays(s.n))) : null];
  }

  return { discover, stats, study, detail, compare, artistLink, songLink };
};
