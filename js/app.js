/* When Am I? — a time-travel guessing game. Plain JS, no build step. */
(function () {
  "use strict";

  const CFG = window.WHEN_AM_I_CONFIG;
  const app = document.getElementById("app");

  // ---------- small helpers ----------
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("wai:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("wai:" + k, JSON.stringify(v)); } catch (e) { /* storage off: fine */ } }
  };
  const todayKey = () => new Date().toISOString().slice(0, 10);
  const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function seededRandom(seedText) {
    let h = 2166136261;
    for (let i = 0; i < seedText.length; i++) { h ^= seedText.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function pick(list, n, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, n);
  }

  // Pick rounds from different decades first, so a game is not all recent photos.
  function pickSpread(list, n, rand) {
    const byDecade = {};
    list.forEach((r) => { const d = Math.floor(r.year / 10) * 10; (byDecade[d] = byDecade[d] || []).push(r); });
    const decades = pick(Object.keys(byDecade), Object.keys(byDecade).length, rand);
    const buckets = decades.map((d) => pick(byDecade[d], byDecade[d].length, rand));
    const out = [];
    for (let i = 0; out.length < n && i < 1000; i++) {
      const b = buckets[i % buckets.length];
      if (b.length) out.push(b.shift());
      if (buckets.every((x) => !x.length)) break;
    }
    return out;
  }

  // Score: exact = 5000, within 2 years >= 4500, 25+ years = 0.
  function scoreFor(diff, wentInside) {
    let s;
    if (diff <= 2) s = 5000 - 250 * diff;
    else if (diff >= 25) s = 0;
    else s = 4500 * Math.pow(1 - (diff - 2) / 23, 1.3);
    return Math.round(s * (wentInside ? CFG.insideMaxRatio : 1));
  }
  function verdict(diff) {
    if (diff === 0) return "Spot on — <em>exactly right.</em>";
    if (diff <= 3) return "So close — <em>" + diff + " year" + (diff > 1 ? "s" : "") + " off.</em>";
    if (diff <= 10) return "Not bad — <em>" + diff + " years off.</em>";
    if (diff <= 25) return "Wrong decade — <em>" + diff + " years off.</em>";
    return "Lost in time — <em>" + diff + " years off.</em>";
  }

  const icon = {
    pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6EC5D6" stroke-width="2" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    door: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16"/><path d="M2 21h20"/><circle cx="15" cy="13" r="1"/></svg>',
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    arrow: (deg) => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true" style="transform:rotate(' + deg + 'deg)"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    clock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F2A93B" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
  };
  const flap = (year, cls) => '<div class="flap ' + (cls || "") + '" aria-label="' + year + '">' + String(year).split("").map((d) => "<span>" + d + "</span>").join("") + "</div>";
  const ticks = () => '<div class="ticks" aria-hidden="true">' + [1900, 1920, 1940, 1960, 1980, 2000, 2020].map((t) => "<span>" + t + "</span>").join("") + "</div>";

  // ---------- state ----------
  let ROUNDS = [];
  let game = null;   // { mode, rounds, index, results: [] }
  let round = null;  // live round state
  let timerId = null;

  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }

  // ---------- title ----------
  function renderTitle() {
    stopTimer();
    const daily = store.get("daily", null);
    const playedToday = daily && daily.date === todayKey();
    const expertCount = ROUNDS.filter((r) => r.year >= 2013).length;
    const best = store.get("best", []);
    app.innerHTML =
      '<section class="title">' +
        '<div class="title-left">' +
          '<div class="eyebrow mono" style="display:flex;gap:12px;align-items:center;letter-spacing:.2em">' + icon.clock + " A time-travel guessing game</div>" +
          '<div style="display:flex;flex-direction:column;gap:20px">' +
            '<p style="margin:0;font-size:20px;color:var(--muted)">You wake up. You know where. But not when.</p>' +
            "<h1>When<br>Am I?</h1>" +
            '<p class="lead">Walk the streets, step inside buildings, collect clues — then guess the year. The closer you get, the more you score.</p>' +
          "</div>" +
          '<p style="margin:0;font-size:14px;color:var(--muted)">' + ROUNDS.length + " places in the archive · photos from open archives, credited after each round</p>" +
        "</div>" +
        '<div class="title-right">' +
          '<h2 class="eyebrow" style="margin:0 0 8px">Choose a mode</h2>' +
          '<button class="mode primary" data-mode="daily"' + (playedToday ? " disabled" : "") + '><div><strong>Daily Jump</strong><span>' +
            (playedToday ? "Played today: " + fmt(daily.total) + " pts. Back tomorrow." : CFG.roundsPerGame + " rounds, same for everyone, once a day") +
          '</span></div>' + icon.arrow(90) + "</button>" +
          '<button class="mode" data-mode="free"><div><strong>Free Play</strong><span>' + CFG.roundsPerGame + " random places, any era</span></div></button>" +
          '<button class="mode" data-mode="expert"' + (expertCount < 1 ? " disabled" : "") + '><div><strong>Expert: Recent Streets</strong><span>' +
            (expertCount < 1 ? "Coming soon" : "2013 onward. Spot the tiny changes in signs and cars") + "</span></div></button>" +
          '<div class="board"><div class="board-row" style="font-size:14px;color:var(--muted)"><span>Your best runs</span></div>' +
            (best.length ? best.slice(0, 3).map((b, i) => '<div class="board-row"><span><span class="mono" style="color:var(--amber);margin-right:12px">0' + (i + 1) + "</span>" + esc(b.mode) + " · " + esc(b.date) + '</span><span class="mono">' + fmt(b.total) + "</span></div>").join("")
              : '<div style="color:var(--muted);font-size:15px">No runs yet. Take your first jump.</div>') +
          "</div>" +
        "</div>" +
      "</section>";
    app.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => startGame(b.dataset.mode)));
  }

  // ---------- game flow ----------
  function startGame(mode) {
    let pool = ROUNDS;
    let rand = Math.random;
    if (mode === "daily") rand = seededRandom("daily:" + todayKey());
    if (mode === "expert") pool = ROUNDS.filter((r) => r.year >= 2013);
    const n = Math.min(CFG.roundsPerGame, pool.length);
    game = { mode: mode, rounds: pickSpread(pool, n, rand), index: 0, results: [] };
    startRound();
  }

  function startRound() {
    const r = game.rounds[game.index];
    const byId = {}; r.nodes.forEach((nd) => { byId[nd.id] = nd; });
    round = {
      data: r, byId: byId, at: r.start || r.nodes[0].id, start: r.start || r.nodes[0].id,
      walked: 0, inside: null, wentInside: false, found: {}, guess: Math.round((CFG.minYear + CFG.maxYear) / 2) + 15,
      timeLeft: CFG.roundSeconds, locked: false, toast: ""
    };
    if (r.sky && r.sky.img && !reduceMotion()) {
      app.innerHTML = '<div class="sky"><img src="' + esc(r.sky.img) + '" alt="Seen from the sky: ' + esc(r.place) + '"><p>Landing in ' + esc(r.place) + "…</p></div>";
      setTimeout(beginPlay, 1700);
    } else beginPlay();
  }

  function beginPlay() {
    stopTimer();
    timerId = setInterval(() => {
      if (!round || round.locked) return;
      round.timeLeft -= 1;
      const el = document.getElementById("time");
      if (el) el.textContent = mmss(round.timeLeft);
      if (round.timeLeft <= 0) lockIn();
    }, 1000);
    renderPlay();
  }
  const mmss = (s) => String(Math.floor(Math.max(0, s) / 60)).padStart(2, "0") + ":" + String(Math.max(0, s) % 60).padStart(2, "0");

  function neighbours() {
    const here = round.byId[round.at];
    const start = round.byId[round.start];
    const left = CFG.walkBudgetMeters - round.walked;
    return round.data.nodes
      .filter((nd) => nd.id !== here.id)
      .map((nd) => ({ nd: nd, d: dist(here, nd), ang: Math.atan2(nd.x - here.x, nd.y - here.y) * 180 / Math.PI }))
      .filter((o) => o.d <= 120)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4)
      .map((o) => Object.assign(o, { ok: o.d <= left && dist(start, o.nd) <= CFG.roamRadiusMeters }));
  }

  function renderPlay() {
    const r = round.data;
    const totalSoFar = game.results.reduce((a, b) => a + b.score, 0);
    const left = Math.max(0, CFG.walkBudgetMeters - round.walked);
    const pct = Math.round(left / CFG.walkBudgetMeters * 100);
    const interior = round.inside ? r.interiors.find((i) => i.id === round.inside) : null;
    const here = round.byId[round.at];
    const img = interior ? interior.img : here.img;
    const alt = interior ? "Inside: " + (interior.label || "a building") : "Street view in " + r.place;

    let stage =
      '<img class="photo" src="' + esc(img) + '" alt="' + esc(alt) + '">' +
      '<div class="hud">' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
          (interior
            ? '<button class="chip" id="leave" style="cursor:pointer">' + icon.back + " Back to the street</button>" +
              '<span class="chip" style="border-color:var(--cyan);color:var(--cyan);font-weight:700">Inside · max ' + Math.round(CFG.insideMaxRatio * 100) + "% points</span>"
            : '<span class="chip">' + icon.pin + " You are in <b>" + esc(r.place) + (r.country ? ", " + esc(r.country) : "") + "</b></span>" +
              '<span class="chip when" style="color:var(--soft)">When? No idea.</span>') +
        "</div>" +
        '<div class="stats">' +
          '<span class="stat walk"><span class="eyebrow">Walk left</span><b>' + left + ' m</b><span class="bar"><i style="width:' + pct + '%"></i></span></span>' +
          '<span class="stat"><span class="eyebrow">Round</span><b>' + (game.index + 1) + " / " + game.rounds.length + "</b></span>" +
          '<span class="stat"><span class="eyebrow">Time</span><b id="time">' + mmss(round.timeLeft) + "</b></span>" +
          '<span class="stat"><span class="eyebrow">Score</span><b>' + fmt(totalSoFar) + "</b></span>" +
        "</div>" +
      "</div>";

    if (!interior) {
      stage +=
        '<div class="depth"><span class="eyebrow">How deep you are</span>' +
          '<div class="row done"><span>From the sky</span><span class="mono">done</span></div>' +
          '<div class="row on"><span>On the street</span><span class="mono">' + (round.wentInside ? Math.round(CFG.insideMaxRatio * 100) : 100) + "%</span></div>" +
          '<div class="row"><span>Inside</span><span class="mono">max ' + Math.round(CFG.insideMaxRatio * 100) + "%</span></div>" +
          "<small>Go deeper for more clues — but fewer points. Roam up to " + CFG.roamRadiusMeters + " m from where you landed.</small>" +
        "</div>";
      (r.doors || []).filter((d) => d.node === round.at).forEach((d) => {
        stage += '<button class="enter" data-door="' + esc(d.interior) + '" style="left:' + clamp(d.x, 10, 90) + "%;top:" + clamp(d.y, 20, 70) + '%">' + icon.door + " " + esc(d.label || "Step inside") + "</button>";
      });
      const nb = neighbours();
      stage += '<div class="walkpad" role="group" aria-label="Walk">' + (nb.length ? nb.map((o, i) =>
        '<button class="round-btn" data-go="' + i + '"' + (o.ok ? "" : " disabled") + ' aria-label="Walk ' + Math.round(o.d) + ' metres">' + icon.arrow(o.ang) + "<span>" + Math.round(o.d) + "m</span></button>").join("")
        : '<span class="chip" style="color:var(--muted)">Nowhere else to walk here</span>') + "</div>";
      round._nb = nb;
    } else {
      (interior.clues || []).forEach((c, i) => {
        const on = !!round.found[interior.id + ":" + i];
        stage += '<button class="spot' + (on ? " found" : "") + '" data-clue="' + i + '" style="left:' + clamp(c.x, 5, 95) + "%;top:" + clamp(c.y, 15, 75) + '%" aria-label="Look closer">' + (on ? "✓" : "+") + "</button>";
      });
    }
    if (round.toast) stage += '<div class="toast" role="status">' + esc(round.toast) + "</div>";

    stage +=
      '<div class="answer">' + flap(round.guess) +
        '<div class="slider"><label for="year">Slide to pick a year</label>' +
          '<input id="year" type="range" min="' + CFG.minYear + '" max="' + CFG.maxYear + '" step="1" value="' + round.guess + '">' + ticks() + "</div>" +
        '<button class="btn btn-primary" id="lock">Lock it in</button>' +
      "</div>";

    let html = '<section class="play"><div class="stage">' + stage + "</div>";
    if (interior) {
      const clues = interior.clues || [];
      const count = clues.filter((c, i) => round.found[interior.id + ":" + i]).length;
      html += '<aside class="notebook"><div style="display:flex;justify-content:space-between;align-items:baseline"><h2>Clue notebook</h2>' + (clues.length ? '<span class="mono" style="color:var(--muted)">' + count + " / " + clues.length + "</span>" : "") + "</div>" +
        '<p style="margin:0;font-size:15px;line-height:1.5;color:var(--muted)">' + (clues.length ? "Tap the glowing spots to inspect objects in the photo." : "No marked clues in this room. Look closely at the furniture, the fittings and anything with writing on it.") + "</p>" +
        clues.map((c, i) => round.found[interior.id + ":" + i]
          ? '<div class="clue"><b>' + esc(c.title) + "</b><span>" + esc(c.note) + "</span></div>"
          : '<div class="clue missing"><b>Not found yet</b><span>Look around the room.</span></div>').join("") +
        '<div class="credit">Photo credits are shown after you answer.</div></aside>';
    }
    html += "</section>";
    app.innerHTML = html;
    round.toast = "";

    const slider = document.getElementById("year");
    slider.addEventListener("input", () => {
      round.guess = Number(slider.value);
      const f = app.querySelector(".answer .flap");
      f.outerHTML = flap(round.guess);
    });
    document.getElementById("lock").addEventListener("click", lockIn);
    app.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => {
      const o = round._nb[Number(b.dataset.go)];
      if (!o || !o.ok) return;
      round.walked += Math.round(o.d); round.at = o.nd.id; renderPlay();
    }));
    app.querySelectorAll("[data-door]").forEach((b) => b.addEventListener("click", () => {
      round.inside = b.dataset.door; round.wentInside = true; renderPlay();
    }));
    const leave = document.getElementById("leave");
    if (leave) leave.addEventListener("click", () => { round.inside = null; renderPlay(); });
    app.querySelectorAll("[data-clue]").forEach((b) => b.addEventListener("click", () => {
      round.found[round.inside + ":" + b.dataset.clue] = true; renderPlay();
    }));
  }

  function lockIn() {
    if (!round || round.locked) return;
    round.locked = true; stopTimer();
    const r = round.data;
    const diff = Math.abs(round.guess - r.year);
    const score = scoreFor(diff, round.wentInside);
    const foundTitles = [];
    (r.interiors || []).forEach((it) => (it.clues || []).forEach((c, i) => { if (round.found[it.id + ":" + i]) foundTitles.push(c.title); }));
    game.results.push({ place: r.place, year: r.year, guess: round.guess, diff: diff, score: score, inside: round.wentInside, found: foundTitles });
    renderResult();
  }

  // ---------- result ----------
  function renderResult() {
    const r = round.data;
    const res = game.results[game.results.length - 1];
    const total = game.results.reduce((a, b) => a + b.score, 0);
    const span = CFG.maxYear - CFG.minYear;
    const pos = (y) => ((y - CFG.minYear) / span * 100).toFixed(2) + "%";
    const lo = Math.min(res.guess, r.year), hi = Math.max(res.guess, r.year);
    const missed = (r.giveaways || []).filter((g) => res.found.indexOf(g) === -1);
    const last = game.index >= game.rounds.length - 1;
    const firstImg = r.nodes[0].img;
    app.innerHTML =
      '<section class="result"><div class="result-main">' +
        '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap" class="eyebrow mono"><span>Round ' + (game.index + 1) + " / " + game.rounds.length + " · " + esc(r.place) + (r.country ? ", " + esc(r.country) : "") + "</span><span>Total " + fmt(total) + "</span></div>" +
        "<h1>" + verdict(res.diff) + "</h1>" +
        '<div class="nums">' +
          '<div style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">Your guess</span>' + flap(res.guess) + "</div>" +
          '<div style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">It was</span>' + flap(r.year, "actual") + "</div>" +
          '<div class="points" style="margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;gap:8px"><span class="eyebrow">Points</span><b>' + fmt(res.score) + '</b><span style="font-size:14px;color:var(--muted)">of 5,000' + (res.inside ? " · went inside, max 70%" : " · street only") + "</span></div>" +
        "</div>" +
        '<div><div class="timeline" aria-hidden="true"><div class="track"></div><div class="gap" style="left:' + pos(lo) + ";width:calc(" + pos(hi) + " - " + pos(lo) + ')"></div>' +
          '<span class="pin" style="left:' + pos(r.year) + ';background:var(--cyan)"></span><span class="pin" style="left:' + pos(res.guess) + ';background:var(--amber)"></span></div>' + ticks() + "</div>" +
        ((r.giveaways || []).length ? '<div style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">The giveaways</span><div class="pills">' +
          res.found.map((g) => '<span class="pill">' + esc(g) + "</span>").join("") +
          missed.map((g) => '<span class="pill missed">Missed: ' + esc(g) + "</span>").join("") + "</div></div>" : "") +
        '<div class="actions"><button class="btn btn-primary" id="next">' + (last ? "See final score" : "Next jump") + "</button></div>" +
      "</div>" +
      '<aside class="result-side"><span class="eyebrow">Then</span><img src="' + esc(firstImg) + '" alt="' + esc(r.place) + ", " + r.year + '">' +
        (r.now && r.now.img ? '<span class="eyebrow" style="margin-top:8px">Now</span><img src="' + esc(r.now.img) + '" alt="' + esc(r.place) + ' today">' : "") +
        '<div class="credit"><span class="eyebrow">Photo credits</span>' +
          ((r.credits && r.credits.length)
            ? "<ul style=\"margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px\">" + r.credits.map((c) => "<li>" + (c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.author || "Unknown") + "</a>" : esc(c.author || "Unknown")) + " · " + esc(c.license || "") + "</li>").join("") + "</ul>"
            : "<p style=\"margin:8px 0 0\">" + esc(r.credit || "") + (r.license ? " · " + esc(r.license) : "") + (r.sourceUrl ? ' · <a href="' + esc(r.sourceUrl) + '" target="_blank" rel="noopener">Source</a>' : "") + "</p>") +
          (r.now && r.now.credit ? "<p style=\"margin:8px 0 0\">Today: " + esc(r.now.credit) + "</p>" : "") + "</div>" +
      "</aside></section>";
    document.getElementById("next").addEventListener("click", () => {
      if (last) renderSummary(); else { game.index += 1; startRound(); }
    });
    document.getElementById("next").focus();
  }

  function renderSummary() {
    const total = game.results.reduce((a, b) => a + b.score, 0);
    const max = game.results.length * 5000;
    const label = { daily: "Daily Jump", free: "Free Play", expert: "Expert" }[game.mode];
    const date = todayKey();
    if (game.mode === "daily") store.set("daily", { date: date, total: total });
    const best = store.get("best", []);
    best.push({ mode: label, date: date, total: total });
    best.sort((a, b) => b.total - a.total);
    store.set("best", best.slice(0, 10));
    const shareText = "When Am I? " + label + " " + date + " — " + fmt(total) + " / " + fmt(max) + "\n" +
      game.results.map((x, i) => "R" + (i + 1) + ": " + (x.diff === 0 ? "exact" : x.diff + "y off")).join(" · ") + "\n" + location.href.split("#")[0];
    app.innerHTML =
      '<section class="result"><div class="result-main">' +
        '<span class="eyebrow mono">' + esc(label) + " · " + date + "</span>" +
        "<h1>You scored <em>" + fmt(total) + "</em> of " + fmt(max) + ".</h1>" +
        '<div class="summary-list">' + game.results.map((x, i) =>
          '<div class="summary-row"><span class="mono" style="color:var(--amber)">' + (i + 1) + "</span><span>" + esc(x.place) + '</span><span class="mono">' + x.guess + '</span><span class="mono" style="color:var(--cyan)">' + x.year + '</span><span class="mono" style="text-align:right">' + fmt(x.score) + "</span></div>").join("") + "</div>" +
        '<div class="actions"><button class="btn btn-primary" id="share">Share result</button><button class="btn btn-ghost" id="home">Back to title</button></div>' +
        '<p id="shared" role="status" style="margin:0;color:var(--muted)"></p>' +
      "</div></section>";
    document.getElementById("home").addEventListener("click", renderTitle);
    document.getElementById("share").addEventListener("click", async () => {
      const out = document.getElementById("shared");
      try {
        if (navigator.share) await navigator.share({ text: shareText });
        else { await navigator.clipboard.writeText(shareText); out.textContent = "Copied to clipboard."; }
      } catch (e) { out.textContent = shareText; }
    });
  }

  // ---------- boot ----------
  function validRound(r) {
    return r && r.id && r.place && Number.isInteger(r.year) && Array.isArray(r.nodes) && r.nodes.length > 0 &&
      r.nodes.every((n) => n.id && n.img && typeof n.x === "number" && typeof n.y === "number");
  }

  if (CFG.env !== "prod") {
    const b = document.getElementById("env-banner");
    b.hidden = false; b.textContent = CFG.env.toUpperCase() + " · TEST BUILD";
  }

  const loadRounds = (url) => fetch(url, { cache: "no-cache" })
    .then((res) => { if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); })
    .then((data) => (data.rounds || []).filter(validRound));

  loadRounds(CFG.roundsUrl)
    .catch(() => [])
    .then((rounds) => (rounds.length || CFG.env === "prod" || !CFG.demoRoundsUrl) ? rounds : loadRounds(CFG.demoRoundsUrl))
    .then((rounds) => {
      ROUNDS = rounds;
      if (!ROUNDS.length) throw new Error("no rounds yet");
      renderTitle();
    })
    .catch((e) => {
      app.innerHTML = '<section style="padding:64px 24px;max-width:640px;margin:0 auto"><h1 style="font-size:56px;margin:0 0 16px">When Am I?</h1><p style="font-size:19px;line-height:1.6;color:var(--soft)">The time machine is being serviced. Please come back soon.</p><p style="color:var(--muted);font-size:14px">(' + esc(e.message) + ")</p></section>";
    });
})();
