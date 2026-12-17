# When Am I?

A time-travel guessing game. You wake up somewhere. You know **where** — but not **when**.
Walk the streets, step inside buildings, collect clues, then guess the year.

- Production: https://kiyo-poi.github.io/when-am-i/
- Staging: https://kiyo-poi.github.io/when-am-i/stg/

## How it works

- Plain HTML, CSS and JavaScript. No build step.
- Questions live in `data/rounds.json`.
- `main` is production, `stg` is staging. Pushing to either branch runs `.github/workflows/pages.yml`, which publishes both to one GitHub Pages site.

## Rules (set in `js/config.js`)

| Setting | Value |
|---|---|
| Rounds per game | 5 |
| Time per round | 120 s |
| Walking budget | 500 m per round |
| Roaming radius | 200 m from where you land |
| Going inside | caps the round at 70% of the points |
| Score | 5,000 for the exact year, 4,500+ within 2 years, 0 at 25+ years off |

## Round data format (`data/rounds.json`)

```json
{
  "version": 1,
  "rounds": [{
    "id": "ams-1975-01",
    "place": "Amsterdam", "country": "Netherlands",
    "year": 1975,
    "start": "s1",
    "sky": { "img": "https://…/aerial.jpg" },
    "nodes": [ { "id": "s1", "img": "https://…/street1.jpg", "x": 0, "y": 0 } ],
    "doors": [ { "node": "s1", "label": "Step into this café", "x": 55, "y": 42, "interior": "i1" } ],
    "interiors": [ { "id": "i1", "img": "https://…/inside.jpg", "label": "a café",
                     "clues": [ { "x": 30, "y": 45, "title": "Rotary phone", "note": "…" } ] } ],
    "giveaways": ["Rotary phone"],
    "credit": "Photographer, Archive", "license": "CC0", "sourceUrl": "https://…",
    "now": { "img": "https://…/today.jpg", "credit": "Mapillary user, CC BY-SA 4.0" }
  }]
}
```

- `x`, `y` on nodes: metres east and north of the landing spot. Players can walk to nodes within 120 m of where they stand.
- `x`, `y` on doors and clues: percent across and down the photo.
- Only use photos whose licence allows reuse (public domain, CC0, CC BY, CC BY-SA) and always fill in `credit` and `license`.

`data/rounds.json` holds the real rounds and is empty for now, so production shows a "being serviced" page. Staging falls back to `data/rounds.demo.json` (placeholder pictures) while `rounds.json` is empty.
