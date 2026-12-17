#!/usr/bin/env python3
"""
Build real rounds for When Am I? from Wikimedia Commons.

For each city it:
  1. asks Commons for geotagged photos around a grid of points,
  2. keeps photos with a clear year (DateTimeOriginal), a free licence and coordinates,
  3. groups photos taken within MAX_SPREAD_M metres and within YEAR_TOL years of each other,
  4. writes every group with at least MIN_PHOTOS photos as a candidate round.

Output: tools/out/candidates.json  (review, then copy the good ones into data/rounds.json)

Usage:  python3 tools/build_rounds_commons.py [city ...]
Only the Python standard library is needed. It waits between requests to respect Commons rate limits.
"""
import json
import math
import os
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request

API = "https://commons.wikimedia.org/w/api.php"
UA = "WhenAmIGame/0.1 (https://github.com/kiyo-poi/when-am-i; game data research)"
WAIT = float(os.environ.get("WAIT", "1.0"))
MIN_PHOTOS = 3
MAX_SPREAD_M = 150      # photos of one round lie within this distance of its first photo
YEAR_TOL = 1            # ... and within this many years of it
MIN_YEAR, MAX_YEAR = 1900, 2025
OUT_DIR = os.path.join(os.path.dirname(__file__), "out")

# name: (lat, lon, country)
CITIES = {
    "Amsterdam": (52.3731, 4.8922, "Netherlands"),
    "Rotterdam": (51.9225, 4.4792, "Netherlands"),
    "The Hague": (52.0786, 4.3000, "Netherlands"),
    "Helsinki": (60.1699, 24.9384, "Finland"),
    "Berlin": (52.5200, 13.4050, "Germany"),
    "Dresden": (51.0504, 13.7373, "Germany"),
    "Zurich": (47.3769, 8.5417, "Switzerland"),
    "London": (51.5072, -0.1276, "United Kingdom"),
    "Edinburgh": (55.9533, -3.1883, "United Kingdom"),
    "Dublin": (53.3498, -6.2603, "Ireland"),
    "Paris": (48.8566, 2.3522, "France"),
    "Stockholm": (59.3293, 18.0686, "Sweden"),
    "Oslo": (59.9139, 10.7522, "Norway"),
    "Copenhagen": (55.6761, 12.5683, "Denmark"),
    "Warsaw": (52.2297, 21.0122, "Poland"),
    "New York": (40.7128, -74.0060, "United States"),
    "San Francisco": (37.7749, -122.4194, "United States"),
    "Tokyo": (35.6812, 139.7671, "Japan"),
    "Seoul": (37.5665, 126.9780, "South Korea"),
    "Taipei": (25.0330, 121.5654, "Taiwan"),
    "Sydney": (-33.8688, 151.2093, "Australia"),
    "Melbourne": (-37.8136, 144.9631, "Australia"),
    "Auckland": (-36.8485, 174.7633, "New Zealand"),
    "Montevideo": (-34.9011, -56.1645, "Uruguay"),
    "Buenos Aires": (-34.6037, -58.3816, "Argentina"),
}

FREE = re.compile(r"^(public domain|pd|cc0|cc by(-sa)?( \d\.\d)?|cc-by(-sa)?-\d\.\d)", re.I)
NOT_PHOTO = re.compile(r"map|plan|drawing|painting|logo|diagram|chart|coat of arms|stamp|postcard|poster|sign of|svg", re.I)
INTERIOR = re.compile(r"interior|inside|indoor", re.I)


def get(params):
    params = dict(params, format="json", maxlag="5")
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(4):
        time.sleep(WAIT)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                body = r.read().decode("utf-8")
            if body.lstrip().startswith("{"):
                return json.loads(body)
        except Exception as e:  # network hiccup or rate limit
            print("   ! retry:", e)
        time.sleep(20 * (attempt + 1))
    return {}


def strip_html(s):
    return re.sub(r"<[^>]+>", "", s or "").strip()


def year_of(dt):
    dt = strip_html(dt)
    if re.search(r"circa|\bca\.?\b|\bc\.\s|before|after|between|\d{4}s|\?", dt, re.I):
        return None
    m = re.search(r"\b(1[89]\d\d|20[0-2]\d)\b", dt)
    if not m:
        return None
    y = int(m.group(1))
    return y if MIN_YEAR <= y <= MAX_YEAR else None


def metres(lat1, lon1, lat2, lon2):
    dx = (lon2 - lon1) * 111320 * math.cos(math.radians((lat1 + lat2) / 2))
    dy = (lat2 - lat1) * 110540
    return dx, dy


def photos_around(lat, lon):
    """Geotagged photos within 1 km of a point, with year, licence, author, image url.
    Lists up to 500 files first (cheap), then reads their details 50 at a time."""
    data = get({"action": "query", "list": "geosearch", "gscoord": f"{lat}|{lon}", "gsradius": "1000",
                "gsnamespace": "6", "gslimit": "500"})
    hits = {h["title"]: h for h in data.get("query", {}).get("geosearch", [])}
    titles = [t for t in hits if t.lower().endswith((".jpg", ".jpeg"))]
    found = {}
    for i in range(0, len(titles), 50):
        batch = titles[i:i + 50]
        data = get({"action": "query", "titles": "|".join(batch), "prop": "imageinfo",
                    "iiprop": "url|extmetadata|mime", "iiurlwidth": "1600",
                    "iiextmetadatafilter": "DateTimeOriginal|LicenseShortName|Artist|Categories"})
        for p in data.get("query", {}).get("pages", {}).values():
            ii = (p.get("imageinfo") or [{}])[0]
            co = hits.get(p.get("title"), {})
            if ii.get("mime") != "image/jpeg" or "lat" not in co:
                continue
            m = ii.get("extmetadata", {})
            lic = strip_html(m.get("LicenseShortName", {}).get("value"))
            cats = strip_html(m.get("Categories", {}).get("value"))
            title = p["title"]
            if not FREE.match(lic) or NOT_PHOTO.search(title + " " + cats):
                continue
            y = year_of(m.get("DateTimeOriginal", {}).get("value"))
            if not y:
                continue
            found[title] = {
                "title": title, "year": y, "lat": co["lat"], "lon": co["lon"],
                "img": ii.get("thumburl") or ii.get("url"), "page": ii.get("descriptionurl"),
                "license": lic, "author": strip_html(m.get("Artist", {}).get("value"))[:80] or "Unknown",
                "interior": bool(INTERIOR.search(title + " " + cats)),
            }
    return list(found.values())


def grid(lat, lon, step_m=1800, n=int(os.environ.get("GRID", "2"))):
    """n x n points around the centre, step_m apart."""
    half = (n - 1) / 2
    for i in range(n):
        for j in range(n):
            dy, dx = (i - half) * step_m, (j - half) * step_m
            yield lat + dy / 110540, lon + dx / (111320 * math.cos(math.radians(lat)))


def make_rounds(city, country, photos):
    photos.sort(key=lambda p: p["year"])
    used, rounds = set(), []
    for seed in photos:
        if seed["title"] in used:
            continue
        group = []
        for p in photos:
            if p["title"] in used or abs(p["year"] - seed["year"]) > YEAR_TOL:
                continue
            dx, dy = metres(seed["lat"], seed["lon"], p["lat"], p["lon"])
            if math.hypot(dx, dy) <= MAX_SPREAD_M:
                group.append((p, dx, dy))
        street = [g for g in group if not g[0]["interior"]]
        inside = [g for g in group if g[0]["interior"]]
        if len(street) < MIN_PHOTOS:
            continue
        street = street[:6]
        for g in street + inside[:2]:
            used.add(g[0]["title"])
        year = int(statistics.median([g[0]["year"] for g in street]))
        x0, y0 = street[0][1], street[0][2]
        rid = re.sub(r"[^a-z0-9]+", "-", city.lower()) + f"-{year}-{len(rounds) + 1:02d}"
        rnd = {
            "id": rid, "place": city, "country": country, "year": year, "start": "s1",
            "nodes": [{"id": f"s{k + 1}", "img": g[0]["img"], "x": round(g[1] - x0), "y": round(g[2] - y0)} for k, g in enumerate(street)],
            "doors": [], "interiors": [], "giveaways": [],
            "credits": [{"author": g[0]["author"], "license": g[0]["license"], "url": g[0]["page"]} for g in street + inside[:2]],
            "credit": "Photos: Wikimedia Commons contributors",
            "license": ", ".join(sorted({g[0]["license"] for g in street + inside[:2]})),
            "sourceUrl": street[0][0]["page"],
            "years": sorted({g[0]["year"] for g in street}),
        }
        for k, g in enumerate(inside[:2]):
            rnd["interiors"].append({"id": f"i{k + 1}", "img": g[0]["img"], "label": "a building", "clues": []})
            rnd["doors"].append({"node": "s1" if k == 0 else "s2", "label": "Step inside", "x": 55, "y": 42 + 8 * k, "interior": f"i{k + 1}"})
        rounds.append(rnd)
    return rounds


def main():
    names = sys.argv[1:] or list(CITIES)
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, "candidates.json")
    out = json.load(open(path)) if os.path.exists(path) else {"rounds": []}
    done = {r["place"] for r in out["rounds"]}
    for name in names:
        if name in done:
            print(f"{name}: already done, skipping")
            continue
        lat, lon, country = CITIES[name]
        print(f"{name}: collecting…")
        photos = {}
        for plat, plon in grid(lat, lon):
            for p in photos_around(plat, plon):
                photos[p["title"]] = p
        rounds = make_rounds(name, country, list(photos.values()))
        decades = sorted({r["year"] // 10 * 10 for r in rounds})
        print(f"{name}: {len(photos)} usable photos -> {len(rounds)} rounds, decades {decades}")
        out["rounds"].extend(rounds)
        json.dump(out, open(path, "w"), indent=1, ensure_ascii=False)
    print("total candidates:", len(out["rounds"]))


if __name__ == "__main__":
    main()
