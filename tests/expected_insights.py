"""Independent calculation of the Discover, Study and Compare numbers. Shares no code with insights.js.

Usage: python3 expected_insights.py <listening.json>   (time mode: estimated)
"""
import json
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

raw = json.load(open(sys.argv[1]))
tz = ZoneInfo("America/Los_Angeles")
T, P = raw["tracks"], raw["plays"]
H = P.get("h") or [0] * len(P["tr"])
ts, t = [], P["t0"]
for d in P["dt"]:
    t += d
    ts.append(t)
rows = []
for i, (u, tr) in enumerate(zip(ts, P["tr"])):
    full = T["d"][tr] or H[i]
    gap = ts[i + 1] - u if i + 1 < len(ts) else 0
    v = H[i] or (min(full, gap) if gap > 0 and full else full)
    w = datetime.fromtimestamp(u, tz)
    rows.append((w.date(), w.hour, raw["artists"][T["a"][tr]], T["t"][tr], v, raw["genres"][T["a"][tr]]))
first = rows[0][0]
last = max(rows[-1][0], datetime.fromisoformat(raw["asOf"]).astimezone(tz).date())
out = {}
iso = lambda d: d.isoformat()

# weeks start on Monday
wk = defaultdict(float)
for d, h, a, s, v, g in rows:
    wk[iso(d - timedelta(days=d.weekday()))] += v
out["week"] = wk

byday = defaultdict(list)
for r in rows:
    byday[r[0]].append(r)
out["rec"] = {
    "time": max(sum(r[4] for r in l) for l in byday.values()), "plays": max(len(l) for l in byday.values()),
    "songs": max(len({(r[2], r[3]) for r in l}) for l in byday.values()), "artists": max(len({r[2] for r in l}) for l in byday.values()),
    "oneSong": max(max(Counter((r[2], r[3]) for r in l).values()) for l in byday.values()),
    "oneArtist": max(max(Counter(r[2] for r in l).values()) for l in byday.values()), "week": max(wk.values())}

songdays, artdays = defaultdict(list), defaultdict(set)
for d, h, a, s, v, g in rows:
    songdays[(a, s)].append(d)
    artdays[a].add(d)
new, kept, newa = Counter(), Counter(), Counter()
for k, l in songdays.items():
    f = min(l)
    new[f.strftime("%Y-%m")] += 1
    if len({x for x in l if (x - f).days < 30}) >= 3:
        kept[f.strftime("%Y-%m")] += 1
for a, l in artdays.items():
    newa[min(l).strftime("%Y-%m")] += 1
out["new"], out["kept"], out["newArtists"] = new, kept, newa

runs = {}
for a, l in artdays.items():
    best = 0
    for d in l:
        if d - timedelta(days=1) not in l:
            n = 1
            while d + timedelta(days=n) in l:
                n += 1
            best = max(best, n)
    runs[a] = best
out["runs"] = sorted(runs.values(), reverse=True)[:10]
cr = []
for k, l in songdays.items():
    best = max(sum(1 for y in l if 0 <= (y - x).days < 7) for x in set(l))
    if best >= 8 and best / len(l) >= 0.5:
        cr.append([k[0], k[1], best, len(l)])
out["crazes"] = sorted(cr, key=lambda c: -c[2])

mon_v, mon_n, d = defaultdict(float), Counter(), first
while d <= last:
    mon_n[d.month] += 1
    mon_v[d.month] += sum(r[4] for r in byday.get(d, []))
    d += timedelta(days=1)
out["months"] = [mon_v[m] / mon_n[m] if mon_n[m] else 0 for m in range(1, 13)]

mix, tot = defaultdict(float), defaultdict(float)
for d, h, a, s, v, g in rows:
    tot[d.strftime("%Y-%m")] += v
    for q in g:
        mix[raw["genreNames"][q] + "|" + d.strftime("%Y-%m")] += v / len(g)
out["mix"] = {k: v / tot[k.split("|")[1]] for k, v in mix.items()}

def study(days, f, to):
    o = [0.0, 0, 0]
    d = first
    inb = lambda d, h: (f <= h < to and d.weekday() in days) if f < to else ((h >= f and d.weekday() in days) or (h < to and (d - timedelta(days=1)).weekday() in days))
    for r in rows:
        if inb(r[0], r[1]):
            o[0] += r[4]
            o[1] += 1
    while d <= last:
        o[2] += sum(inb(d, h) for h in range(24))
        d += timedelta(days=1)
    return o

out["study"] = study({0, 1, 2, 3, 4}, 18, 23)
out["studyLate"] = study({4, 5}, 22, 2)

n = (last - date(2026, 10, 1)).days + 1
part = lambda m: [r for r in rows if date(2026, m, 1) <= r[0] < date(2026, m, 1) + timedelta(days=n)]
out["compare"] = [n, sum(r[4] for r in part(10)), sum(r[4] for r in part(9)), len(part(9))]
up = Counter()
for r in part(10):
    up[r[2]] += r[4]
for r in part(9):
    up[r[2]] -= r[4]
out["mover"] = up.most_common(1)[0]
art = Counter()
for r in rows:
    art[r[2]] += r[4]
name = art.most_common(1)[0][0]
mine = [r for r in rows if r[2] == name]
out["artist"] = [name, sum(r[4] for r in mine), len(mine), len({r[3] for r in mine}), len({r[0] for r in mine}), max(Counter(r[0] for r in mine).values())]
json.dump(out, sys.stdout)
