/* Discover, Study, Compare and detail-page numbers against an independent Python calculation, plus edge cases.
 * Run: TZ=America/Los_Angeles node tests/insights.test.js */
const fs = require('fs'), cp = require('child_process');
const E = require('../docs/engine.js'), I = require('../docs/insights.js');
const DEMO = __dirname + '/../docs/data/demo.json', raw = JSON.parse(fs.readFileSync(DEMO, 'utf8'));
const X = JSON.parse(cp.execFileSync('python3', [__dirname + '/expected_insights.py', DEMO], { maxBuffer: 1e8 }).toString());
let fails = 0;
const ok = (c, m, got) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m + (c || got === undefined ? '' : '   got ' + JSON.stringify(got))); };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const data = E.prepare(raw); E.setMode(data, 'est');

const wk = E.periodRows(data, 'week');
ok(Object.keys(X.week).every((k) => near(wk.find((r) => r.key === k).v, X.week[k])) && near(wk.reduce((s, r) => s + r.v, 0), E.analyze(data, 'all', 'all').total), 'every week total matches, and the weeks add up to all time (' + wk.length + ' weeks)');
ok(E.labelOf('2026-12-28', 'week') === 'Dec 28, 2026 \u2013 Jan 3, 2027' && E.labelOf('2026-10-12', 'week') === 'Oct 12 \u2013 18, 2026', 'week names, also across a new year');
ok(E.keyOfDay(E.dayNumber(2027, 0, 1), 'week') === '2026-12-28', 'Jan 1, 2027 belongs to the week that began on Monday, Dec 28');

const r = I.records(data);
for (const k of ['time', 'plays', 'songs', 'artists', 'oneSong', 'oneArtist', 'week']) ok(near(r[k].v, X.rec[k]), 'record: ' + k, r[k].v);
const dis = I.discovery(data);
ok(dis.rows.every((m) => m.songs === (X.new[m.key] || 0) && m.kept === (X.kept[m.key] || 0) && m.artists === (X.newArtists[m.key] || 0)), 'new songs, new artists and songs that stayed, every month');
ok(dis.rows.filter((m) => m.warm).map((m) => m.key).join() === '2026-04,2026-05', 'months inside the first 30 days of history are set apart', dis.rows.filter((m) => m.warm).map((m) => m.key));
ok(!dis.rows[dis.rows.length - 1].settled && !dis.rows[dis.rows.length - 2].settled && dis.rows[dis.rows.length - 3].settled, 'recent months wait 30 days before saying what stayed');
ok(JSON.stringify(I.daily(data).runs.map((x) => x.v)) === JSON.stringify(X.runs), 'artist day streaks');
ok(JSON.stringify(I.crazes(data).map((c) => [c.artist, c.name, c.v, c.total])) === JSON.stringify(X.crazes), 'one-week crazes (' + X.crazes.length + ' in the sample data)');
ok(I.seasons(data).months.every((m, i) => near(m.v, X.months[i])), 'average day for each calendar month');
const g = I.genreMix(data, 'month', 6), keys = E.periodKeys(data, 'month');
ok(g.genres.every((x) => x.by.every((s, k) => near(s, X.mix[x.name + '|' + keys[k]] || 0))), 'genre shares in every month');

const all = E.analyze(data, 'all', 'all');
const s1 = I.study(data, all, { days: [0, 1, 2, 3, 4], from: 18, to: 23 }), s2 = I.study(data, all, { days: [4, 5], from: 22, to: 2 });
ok(near(s1.on.v, X.study[0]) && s1.on.n === X.study[1] && s1.on.hours === X.study[2], 'study hours: weekdays 6 to 11 PM', s1.on.v);
ok(near(s2.on.v, X.studyLate[0]) && s2.on.n === X.studyLate[1] && s2.on.hours === X.studyLate[2], 'study hours that run past midnight', [s2.on.v, s2.on.n, s2.on.hours]);
ok(near(s1.on.v + s1.off.v, all.total) && near(s1.weeks.reduce((s, w) => s + w.v, 0), s1.on.v), 'study plus other hours is everything, and the weeks add up');

const c = I.compare(data, 'month', '2026-10', '2026-09');
ok(c.days === X.compare[0] && near(c.a.total, X.compare[1]) && near(c.b.total, X.compare[2]) && c.b.n === X.compare[3], 'a running month is compared with the same number of days (' + c.days + ')');
ok(c.artists.up[0].name === X.mover[0] && near(c.artists.up[0].d, X.mover[1]), 'the artist that rose most');
ok(I.compare(data, 'month', '2026-09', '2026-08').days === 0, 'finished months are compared in full');
ok(I.compare(data, 'month', '2026-09', '2026-10').days === c.days, 'the same cut applies the other way around');

const d = I.detail(data, 'artists', I.findArtist(data, X.artist[0]));
ok(near(d.total, X.artist[1]) && d.n === X.artist[2] && d.songs.length === X.artist[3] && d.days === X.artist[4] && d.bigDay.n === X.artist[5] && d.place === 1, 'artist page: time, plays, songs, days and heaviest day of ' + d.name);
ok(near(d.months.reduce((s, m) => s + m.v, 0), d.total) && near(d.songs.reduce((s, m) => s + m.v, 0), d.total), 'artist page: months and songs add up');
let every = true; for (let t = 0; t < data.nT; t++) { const x = I.detail(data, 'tracks', t); if (x && I.findSong(data, x.artist, x.name.toUpperCase()) !== t) every = false; }
ok(every, 'every song page can be found again from its address');
ok(I.findArtist(data, 'Nobody') === -1 && I.findSong(data, 'Nobody', 'x') === -1, 'unknown names are reported, not guessed');

// on this day: short months
ok(I.monthsBack(E.dayNumber(2027, 2, 31), 1) === E.dayNumber(2027, 1, 28) && I.monthsBack(E.dayNumber(2028, 1, 29), 12) === E.dayNumber(2027, 1, 28), 'a month back from Mar 31 is Feb 28; a year back from Feb 29 is Feb 28');
ok(I.monthsBack(E.dayNumber(2027, 0, 15), 3) === E.dayNumber(2026, 9, 15), 'months back across a new year');

// one song under two album names is one song, and a craze is found
function make(list, asOf) { // list: [iso time, title, album]
  const titles = [...new Set(list.map((x) => x[1] + '|' + x[2]))], albums = ['', 'A', 'B'], ts = list.map((x) => Date.parse(x[0]) / 1000);
  return E.prepare({ v: 2, artists: ['X'], genreNames: [], genres: [[]], albums, albumArtist: [-1, 0, 0], asOf,
    tracks: { a: titles.map(() => 0), t: titles.map((x) => x.split('|')[0]), al: titles.map((x) => albums.indexOf(x.split('|')[1])), d: titles.map(() => 180) },
    plays: { t0: ts[0], dt: ts.map((t, i) => (i ? t - ts[i - 1] : 0)), tr: list.map((x) => titles.indexOf(x[1] + '|' + x[2])) } });
}
const few = [];
for (let k = 0; k < 10; k++) few.push(['2026-11-0' + (1 + (k >> 1)) + 'T1' + (k % 2) + ':00:00-08:00', k % 3 ? 'Song' : 'SONG', k % 2 ? 'A' : 'B']);
few.push(['2026-12-20T10:00:00-08:00', 'Song', 'A']);
const m = make(few, '2026-12-25T12:00:00-08:00'), ma = E.analyze(m, 'all', 'all');
ok(m.nSongs === 1 && ma.uniq.tracks === 1 && ma.item('tracks', ma.order('tracks', 'time')[0]).n === 11 && ma.uniq.albums === 2, 'the same song on two albums counts as one song and two albums');
const cz = I.crazes(m);
ok(cz.length === 1 && cz[0].v === 10 && cz[0].total === 11 && !cz[0].going, 'ten plays in five days, then one more: a one-week craze', cz);
ok(I.detail(m, 'tracks', 0).albums.length === 2, 'the song page lists both albums');

// a history of one play breaks nothing
const one = make([['2027-01-01T03:00:00-08:00', 'Only', 'A']], '2027-01-01T12:00:00-08:00');
let threw = null; try { I.records(one); I.discovery(one); I.crazes(one); I.seasons(one); I.genreMix(one, 'week', 6); I.onThisDay(one, one.asOfDay); I.study(one, E.analyze(one, 'all', 'all'), { days: [3], from: 22, to: 4 }); I.detail(one, 'tracks', 0); } catch (e) { threw = e.message; }
ok(threw === null, 'a history with a single play works on every page', threw);
ok(I.study(one, E.analyze(one, 'all', 'all'), { days: [3], from: 22, to: 4 }).on.n === 1, '3 AM on Friday belongs to Thursday night');
console.log(fails + ' failure(s)'); process.exit(fails ? 1 : 0);
