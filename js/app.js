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
    list.forEach((r) => { const d = r.kind === "pano" ? r.year : Math.floor(r.year / 10) * 10; (byDecade[d] = byDecade[d] || []).push(r); });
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
  function scoreFor(diff, wentInside, pano) {
    if (pano) return Math.round(5000 * Math.pow(Math.max(0, 1 - diff / 7), 1.5));
    let s;
    if (diff <= 2) s = 5000 - 250 * diff;
    else if (diff >= 25) s = 0;
    else s = 4500 * Math.pow(1 - (diff - 2) / 23, 1.3);
    return Math.round(s * (wentInside ? CFG.insideMaxRatio : 1));
  }
  function verdict(diff) {
    if (diff === 0) return t("v0");
    if (diff <= 3) return t("v3", diff);
    if (diff <= 10) return t("v10", diff);
    if (diff <= 25) return t("v25", diff);
    return t("vLost", diff);
  }

  // ---------- language ----------
  // The title "When Am I?" stays in English; everything you operate follows the chosen language.
  let LANG = store.get("lang", (navigator.language || "").toLowerCase().indexOf("ja") === 0 ? "ja" : "en");
  const TXT = {
    en: {
      tagline: "A time-travel guessing game", wake: "You wake up. You know where. But not when.",
      lead: "Look down on a Japanese town from an old aerial photo and work out when it was taken. Open hints if you need them — each one costs points.",
      archive: (n) => "Aerial photos: GSI Japan · street imagery: Mapillary · old photos: open archives",
      chooseMode: "Choose a mode", daily: "Daily Jump", free: "Free Play", expert: "Expert: Recent Streets", expertShort: "Expert",
      dailySub: (n) => n + " streets, same for everyone, once a day", playedToday: (p) => "Played today: " + p + " pts. Back tomorrow.",
      freeSub: (n) => n + " random streets, walk around in 360°",
      old: "Old Photos", oldShort: "Old Photos", oldSub: (n) => n + " archive photos from 1900 onward", soon: "Coming soon", expertSub: "2013 onward. Spot the tiny changes in signs and cars",
      bestRuns: "Your best runs", noRuns: "No runs yet. Take your first jump.",
      landing: (pl) => "Landing in " + pl + "…", fromSky: (pl) => "Seen from the sky: " + pl,
      altInside: (l) => "Inside: " + (l || "a building"), altStreet: (pl) => "Street view in " + pl,
      zoom: "Zoom", zoomIn: "Zoom in", zoomOut: "Zoom out", zoomReset: "Reset zoom",
      backStreet: "Back to the street", insideMax: (p) => "Inside · max " + p + "% points",
      youAreIn: "You are in", noIdea: "When? No idea.",
      walkLeft: "Walk left", round: "Round", time: "Time", score: "Score",
      depth: "How deep you are", sky: "From the sky", done: "done", street: "On the street", inside: "Inside", max: "max",
      depthNote: (m) => "Go deeper for more clues — but fewer points. Roam up to " + m + " m from where you landed.",
      stepInside: "Step inside", turnL: "Turn left", turnR: "Turn right", looking: (i, n) => "Looking around · " + i + " / " + n,
      walk: "Walk", walkM: (m) => "Walk " + m + " metres", turnToLook: "Turn around to look", nowhere: "Nowhere else to walk here",
      lookCloser: "Look closer", slide: "Slide to pick a year", lock: "Lock it in",
      notebook: "Clue notebook", tapSpots: "Tap the glowing spots to inspect objects in the photo.",
      noClues: "No marked clues in this room. Look closely at the furniture, the fittings and anything with writing on it.",
      notFound: "Not found yet", lookRoom: "Look around the room.", creditsLater: "Photo credits are shown after you answer.",
      v0: "Spot on — <em>exactly right.</em>", v3: (d) => "So close — <em>" + d + " year" + (d > 1 ? "s" : "") + " off.</em>",
      v10: (d) => "Not bad — <em>" + d + " years off.</em>", v25: (d) => "Wrong decade — <em>" + d + " years off.</em>",
      vLost: (d) => "Lost in time — <em>" + d + " years off.</em>",
      total: "Total", yourGuess: "Your guess", itWas: "It was", points: "Points",
      of5000: (inside, pano) => "of 5,000" + (pano ? "" : inside ? " · went inside, max 70%" : " · street only"),
      giveaways: "The giveaways", finalScore: "See final score", nextJump: "Next jump", then: "Then", now: "Now",
      today: (pl) => pl + " today", credits: "Photo credits", unknown: "Unknown", source: "Source",
      scored: (a, b) => "You scored <em>" + a + "</em> of " + b + ".", share: "Share result", home: "Back to title",
      copied: "Copied to clipboard.", exact: "exact", off: (d) => d + "y off",
      servicing: "The time machine is being serviced. Please come back soon.", langBtn: "日本語",
      dragHint: "Drag to look around · scroll or pinch to zoom",
      aerial: "Japan from Above", aerialSub: (n) => n + " aerial photos · pick the period · up to 5 hints",
      street: "Street View (World)", streetSub: (n) => n + " streets abroad, walk around in 360°",
      hZoomOut: "Zoom out", hToday: "Compare with today", hName: "Name the spot", hOther: "Another period", hNarrow: "Narrow it down",
      maxNow: "Max points", pickEra: "Pick a period", lockEra: "Lock in this period", splitLabel: "Slide to compare",
      thisPhoto: "This photo", slideEra: "Slide to pick a period", lockShort: "Lock in", gsiCredit: "Aerial photos: GSI Japan (地理院タイル)",
      a0: () => "Spot on — <em>right period.</em>", a1: () => "So close — <em>one period off.</em>", a2: () => "Not bad — <em>two periods off.</em>", aLost: () => "Lost in time — <em>way off.</em>",
      hintsUsed: (n) => n ? "of 5,000 · " + n + " hint" + (n > 1 ? "s" : "") + " used" : "of 5,000 · no hints", openGsi: "Open on the GSI map",
      eraOff: (d) => d + " period" + (d > 1 ? "s" : "") + " off",
      panoHint: "Drag to look around · tap the arrows on the road to walk",
      tooFar: "That's as far as you can roam from where you landed.", noWalk: "You've used up your walk for this round.",
      panoLoading: "Loading the street…", panoFail: "This street could not be loaded. Lock in a guess to move on.",
      mlyCredit: "Street imagery © Mapillary contributors, CC BY-SA", openMly: "Open this spot on Mapillary"
    },
    ja: {
      tagline: "タイムスリップ年代当てゲーム", wake: "目が覚めた。場所はわかる。でも、いつなのかがわからない。",
      lead: "昔の航空写真で日本の街を上から見て、いつの時代かを当てよう。ヒントを開くほど点は下がる。",
      archive: (n) => "航空写真：国土地理院 · ストリートビュー：Mapillary · 昔の写真：オープンな写真アーカイブ",
      chooseMode: "モードを選ぶ", daily: "今日のジャンプ", free: "フリープレイ", expert: "上級：最近の街角", expertShort: "上級",
      dailySub: (n) => "全員共通の " + n + " か所・1日1回", playedToday: (p) => "今日のスコア：" + p + " 点。また明日。",
      freeSub: (n) => "ランダムな " + n + " か所を360°で歩く",
      old: "昔の写真", oldShort: "昔の写真", oldSub: (n) => "1900年以降のアーカイブ写真で " + n + " 問", soon: "準備中", expertSub: "2013年以降。看板や車の小さな違いを見抜け",
      bestRuns: "自己ベスト", noRuns: "まだ記録はありません。最初のジャンプへ。",
      landing: (pl) => pl + " に着地中…", fromSky: (pl) => "上空から見た " + pl,
      altInside: (l) => "建物の中：" + (l || "建物"), altStreet: (pl) => pl + " の街並み",
      zoom: "ズーム", zoomIn: "拡大", zoomOut: "縮小", zoomReset: "ズームを戻す",
      backStreet: "通りに戻る", insideMax: (p) => "建物の中 · 最大 " + p + "% の得点",
      youAreIn: "現在地", noIdea: "いつ？ さっぱり。",
      walkLeft: "歩ける残り", round: "ラウンド", time: "残り時間", score: "スコア",
      depth: "どこまで入り込んだか", sky: "上空", done: "済", street: "通り", inside: "建物の中", max: "最大",
      depthNote: (m) => "奥に入るほど手がかりは増えるけど、得点は下がる。着地点から " + m + "m まで歩ける。",
      stepInside: "中に入る", turnL: "左を向く", turnR: "右を向く", looking: (i, n) => "見回し中 · " + i + " / " + n,
      walk: "歩く", walkM: (m) => m + "m 歩く", turnToLook: "左右を向いて見回そう", nowhere: "ここから先には歩けない",
      lookCloser: "よく見る", slide: "スライドで年を選ぶ", lock: "この年で決定",
      notebook: "手がかりメモ", tapSpots: "光っている所をタップして、写真の中の物を調べよう。",
      noClues: "この部屋には印の付いた手がかりはありません。家具や設備、文字が書かれた物をよく見よう。",
      notFound: "まだ見つけていない", lookRoom: "部屋を見回してみよう。", creditsLater: "写真の出典は回答のあとに表示されます。",
      v0: "ドンピシャ — <em>大正解！</em>", v3: (d) => "おしい — <em>" + d + " 年のズレ。</em>",
      v10: (d) => "なかなか — <em>" + d + " 年のズレ。</em>", v25: (d) => "年代ちがい — <em>" + d + " 年のズレ。</em>",
      vLost: (d) => "時の迷子 — <em>" + d + " 年のズレ。</em>",
      total: "合計", yourGuess: "あなたの答え", itWas: "正解", points: "得点",
      of5000: (inside, pano) => "5,000点中" + (pano ? "" : inside ? " · 建物に入ったので最大70%" : " · 通りだけで回答"),
      giveaways: "決め手になった手がかり", finalScore: "最終スコアを見る", nextJump: "次のジャンプへ", then: "当時", now: "現在",
      today: (pl) => "現在の " + pl, credits: "写真の出典", unknown: "不明", source: "出典",
      scored: (a, b) => b + " 点中 <em>" + a + "</em> 点！", share: "結果をシェア", home: "タイトルに戻る",
      copied: "クリップボードにコピーしました。", exact: "ピッタリ", off: (d) => d + "年ズレ",
      servicing: "タイムマシンは整備中です。少し時間をおいてまた来てください。", langBtn: "English",
      dragHint: "ドラッグで見回す · ホイールやピンチで拡大",
      aerial: "空から見る日本", aerialSub: (n) => "航空写真で " + n + " 問 · 時代を選ぶ · ヒントは5つまで",
      street: "ストリートビュー（海外）", streetSub: (n) => "海外の街 " + n + " か所を360°で歩く",
      hZoomOut: "引いて見る", hToday: "今と比べる", hName: "地点名", hOther: "別の時代", hNarrow: "選択肢をしぼる",
      maxNow: "最大得点", pickEra: "時代を選ぶ", lockEra: "この時代で決定", splitLabel: "スライドで今と比べる",
      thisPhoto: "この写真", slideEra: "スライドで時代を選ぶ", lockShort: "決定", gsiCredit: "出典：国土地理院（地理院タイル）",
      a0: () => "ドンピシャ — <em>大正解！</em>", a1: () => "おしい — <em>1つ隣の時代。</em>", a2: () => "なかなか — <em>2つズレ。</em>", aLost: () => "時の迷子 — <em>大ハズレ。</em>",
      hintsUsed: (n) => n ? "5,000点中 · ヒント " + n + " 個使用" : "5,000点中 · ヒントなし", openGsi: "地理院地図で開く",
      eraOff: (d) => d + "時代ズレ",
      panoHint: "ドラッグで見回す · 道路の矢印をタップして歩く",
      tooFar: "着地点からはこれ以上離れられません。", noWalk: "このラウンドで歩ける距離を使い切りました。",
      panoLoading: "街を読み込み中…", panoFail: "この通りを読み込めませんでした。年を決めて次へ進んでください。",
      mlyCredit: "街の画像 © Mapillary contributors, CC BY-SA", openMly: "この地点をMapillaryで開く"
    }
  };
  const PLACE_JA = { "Amsterdam": "アムステルダム", "Auckland": "オークランド", "Berlin": "ベルリン", "Buenos Aires": "ブエノスアイレス", "Copenhagen": "コペンハーゲン", "Dresden": "ドレスデン", "Dublin": "ダブリン", "Edinburgh": "エディンバラ", "Helsinki": "ヘルシンキ", "London": "ロンドン", "Melbourne": "メルボルン", "Montevideo": "モンテビデオ", "New York": "ニューヨーク", "Oslo": "オスロ", "Paris": "パリ", "Rotterdam": "ロッテルダム", "San Francisco": "サンフランシスコ", "Seoul": "ソウル", "Sydney": "シドニー", "Taipei": "台北", "The Hague": "ハーグ", "Tokyo": "東京", "Osaka": "大阪", "Kagoshima": "鹿児島", "Nagoya": "名古屋", "Sapporo": "札幌", "Fukuoka": "福岡", "Yokohama": "横浜", "Kyoto": "京都", "Sendai": "仙台", "Saitama": "さいたま", "Chiba": "千葉", "Kawasaki": "川崎", "Sagamihara": "相模原", "Niigata": "新潟", "Shizuoka": "静岡", "Hamamatsu": "浜松", "Sakai": "堺", "Kobe": "神戸", "Okayama": "岡山", "Hiroshima": "広島", "Kitakyushu": "北九州", "Kumamoto": "熊本", "Nara": "奈良", "Himeji": "姫路", "Takamatsu": "高松", "Maebashi": "前橋", "Mito": "水戸", "Tsukuba": "つくば", "Narita": "成田", "Gifu": "岐阜", "Toyota": "豊田", "Tsu": "津", "Wakayama": "和歌山", "Saga": "佐賀", "Otsu": "大津", "Zurich": "チューリッヒ", "Stockholm": "ストックホルム", "Warsaw": "ワルシャワ" };
  const COUNTRY_JA = { "Netherlands": "オランダ", "New Zealand": "ニュージーランド", "Germany": "ドイツ", "Argentina": "アルゼンチン", "Denmark": "デンマーク", "Ireland": "アイルランド", "United Kingdom": "イギリス", "Finland": "フィンランド", "Australia": "オーストラリア", "Uruguay": "ウルグアイ", "United States": "アメリカ", "Norway": "ノルウェー", "France": "フランス", "South Korea": "韓国", "Taiwan": "台湾", "Japan": "日本", "Switzerland": "スイス", "Sweden": "スウェーデン", "Poland": "ポーランド" };
  function t(key) {
    const v = (TXT[LANG] && TXT[LANG][key] !== undefined) ? TXT[LANG][key] : TXT.en[key];
    return typeof v === "function" ? v.apply(null, Array.prototype.slice.call(arguments, 1)) : v;
  }
  const placeName = (pl) => LANG === "ja" ? (PLACE_JA[pl] || pl) : pl;
  const countryName = (c) => LANG === "ja" ? (COUNTRY_JA[c] || c) : c;
  const where = (r) => LANG === "ja"
    ? placeName(r.place) + (r.country ? "（" + countryName(r.country) + "）" : "")
    : r.place + (r.country ? ", " + r.country : "");
  function setLang(l) { LANG = l; store.set("lang", l); document.documentElement.lang = l; }
  document.documentElement.lang = LANG;

  const icon = {
    pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6EC5D6" stroke-width="2" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    door: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16"/><path d="M2 21h20"/><circle cx="15" cy="13" r="1"/></svg>',
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    arrow: (deg) => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true" style="transform:rotate(' + deg + 'deg)"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    clock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F2A93B" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
  };
  const flap = (year, cls) => '<div class="flap ' + (cls || "") + '" aria-label="' + year + '">' + String(year).split("").map((d) => "<span>" + d + "</span>").join("") + "</div>";
  const yearRange = (r) => (r && r.kind === "pano") ? [CFG.panoMinYear, CFG.maxYear] : [CFG.minYear, CFG.maxYear];
  const ticks = (r) => '<div class="ticks" aria-hidden="true">' + ((r && r.kind === "pano") ? [2010, 2014, 2018, 2022, 2026] : [1900, 1920, 1940, 1960, 1980, 2000, 2020]).map((t) => "<span>" + t + "</span>").join("") + "</div>";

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
    const oldCount = ROUNDS.filter((r) => r.kind !== "pano").length;
    const best = store.get("best", []);
    app.innerHTML =
      '<section class="title"><button class="lang-btn" id="lang">' + t("langBtn") + "</button>" +
        '<div class="title-left">' +
          '<div class="eyebrow mono" style="display:flex;gap:12px;align-items:center;letter-spacing:.2em">' + icon.clock + "" + " " + t("tagline") + "</div>" +
          '<div style="display:flex;flex-direction:column;gap:20px">' +
            '<p style="margin:0;font-size:20px;color:var(--muted)">' + t("wake") + '</p>' +
            "<h1>When<br>Am I?</h1>" +
            '<p class="lead">' + t("lead") + '</p>' +
          "</div>" +
          '<p style="margin:0;font-size:14px;color:var(--muted)">' + t("archive", ROUNDS.length) + "</p>" +
        "</div>" +
        '<div class="title-right">' +
          '<h2 class="eyebrow" style="margin:0 0 8px"' + ">" + t("chooseMode") + "<" + '/h2>' +
          '<button class="mode primary" data-mode="daily"' + (playedToday ? " disabled" : "") + '><div>' + "<strong>" + t("daily") + "</strong>" + '<span>' +
            (playedToday ? t("playedToday", fmt(daily.total)) : t("dailySub", CFG.roundsPerGame)) +
          '</span></div>' + icon.arrow(90) + "</button>" +
          '<button class="mode" data-mode="aerial"' + (AERIAL ? "" : " disabled") + '><div><strong>' + t("aerial") + "</strong><span>" + t("aerialSub", CFG.roundsPerGame) + "</span></div></button>" +
          '<button class="mode" data-mode="street"' + (ROUNDS.some((r) => r.kind === "pano") ? "" : " disabled") + '><div><strong>' + t("street") + "</strong><span>" + t("streetSub", CFG.roundsPerGame) + "</span></div></button>" +
          '<button class="mode" data-mode="old"' + (oldCount < 1 ? " disabled" : "") + '><div>' + "<strong>" + t("old") + "</strong>" + '<span>' +
            (oldCount < 1 ? t("soon") : t("oldSub", CFG.roundsPerGame)) + "</span></div></button>" +
          '<div class="board"><div class="board-row" style="font-size:14px;color:var(--muted)">' + "<span>" + t("bestRuns") + "</span>" + '</div>' +
            (best.length ? best.slice(0, 3).map((b, i) => '<div class="board-row"><span><span class="mono" style="color:var(--amber);margin-right:12px">0' + (i + 1) + "</span>" + esc(b.modeKey ? t(b.modeKey) : b.mode) + " · " + esc(b.date) + '</span><span class="mono">' + fmt(b.total) + "</span></div>").join("")
              : '<div style="color:var(--muted);font-size:15px">' + t("noRuns") + '</div>') +
          "</div>" +
        "</div>" +
      "</section>";
    app.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => startGame(b.dataset.mode)));
    document.getElementById("lang").addEventListener("click", () => { setLang(LANG === "ja" ? "en" : "ja"); renderTitle(); });
  }

  // ---------- game flow ----------
  function startGame(mode) {
    let pool = ROUNDS;
    let rand = Math.random;
    if (mode === "daily") rand = seededRandom("daily:" + todayKey());
    if ((mode === "daily" || mode === "aerial") && AERIAL) {
      game = { mode: mode, rounds: makeAerialRounds(CFG.roundsPerGame, rand), index: 0, results: [] };
      startRound();
      return;
    }
    const panos = ROUNDS.filter((r) => r.kind === "pano");
    if (mode === "old") pool = ROUNDS.filter((r) => r.kind !== "pano");
    else if (panos.length >= CFG.roundsPerGame) pool = panos;
    const n = Math.min(CFG.roundsPerGame, pool.length);
    game = { mode: mode, rounds: pickSpread(pool, n, rand), index: 0, results: [] };
    startRound();
  }

  function startRound() {
    const r = game.rounds[game.index];
    if (r.kind === "aerial") {
      round = { data: r, aerial: true, hints: 0, choice: null, compare: "today", split: 50, z: 16, timeLeft: CFG.roundSeconds, locked: false };
      beginPlay();
      return;
    }
    const byId = {}; (r.nodes || []).forEach((nd) => { byId[nd.id] = nd; });
    round = {
      data: r, byId: byId, at: r.start || r.nodes[0].id, start: r.start || r.nodes[0].id, pano: r.kind === "pano", viewer: null, last: null,
      walked: 0, inside: null, wentInside: false, found: {}, guess: Math.min(yearRange(r)[1], new Date().getFullYear()),
      timeLeft: CFG.roundSeconds, locked: false, toast: "", zoom: { z: 0, x: 0, y: 0 }, turn: ""
    };
    if (r.sky && r.sky.img && !reduceMotion()) {
      app.innerHTML = '<div class="sky"><img src="' + esc(r.sky.img) + '" alt="' + esc(t("fromSky", placeName(r.place))) + '"><p>' + esc(t("landing", placeName(r.place))) + "</p></div>";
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

  // Photos taken within SAME_SPOT metres of each other count as one spot:
  // switching between them is turning around (free), not walking.
  const SAME_SPOT = 15;
  function viewsHere() {
    const here = round.byId[round.at];
    return round.data.nodes.filter((nd) => dist(here, nd) < SAME_SPOT);
  }
  function neighbours() {
    const here = round.byId[round.at];
    const start = round.byId[round.start];
    const left = CFG.walkBudgetMeters - round.walked;
    const spots = [];
    round.data.nodes
      .map((nd) => ({ nd: nd, d: dist(here, nd), ang: Math.atan2(nd.x - here.x, nd.y - here.y) * 180 / Math.PI }))
      .filter((o) => o.d >= SAME_SPOT && o.d <= 150)
      .sort((a, b) => a.d - b.d)
      .forEach((o) => { if (!spots.some((p) => dist(p.nd, o.nd) < SAME_SPOT)) spots.push(o); });
    return spots.slice(0, 4).map((o) => Object.assign(o, { ok: o.d <= left && dist(start, o.nd) <= CFG.roamRadiusMeters }));
  }
  function setView(nodeId, dir) {
    round.at = nodeId; round.turn = dir || ""; round.zoom = { z: 0, x: 0, y: 0 }; renderPlay();
  }
  function turn(step) {
    const v = viewsHere();
    if (v.length < 2) return;
    const i = v.findIndex((nd) => nd.id === round.at);
    setView(v[(i + step + v.length) % v.length].id, step > 0 ? "right" : "left");
  }

  function renderPlay() {
    if (round.aerial) return renderAerial();
    if (round.pano) return renderPano();
    const r = round.data;
    const totalSoFar = game.results.reduce((a, b) => a + b.score, 0);
    const left = Math.max(0, CFG.walkBudgetMeters - round.walked);
    const pct = Math.round(left / CFG.walkBudgetMeters * 100);
    const interior = round.inside ? r.interiors.find((i) => i.id === round.inside) : null;
    const here = round.byId[round.at];
    const img = interior ? interior.img : here.img;
    const alt = interior ? t("altInside", interior.label) : t("altStreet", placeName(r.place));

    let stage =
      '<div class="photo-frame"><img class="photo' + (round.turn ? " turn-" + round.turn : "") + '" src="' + esc(img) + '" alt="' + esc(alt) + '" draggable="false"></div>' +
      '<div class="zoompad" role="group" ' + 'aria-label="' + t("zoom") + '"' + '>' +
        '<button class="zoom-btn" data-zoom="1.5" ' + 'aria-label="' + t("zoomIn") + '"' + '>+</button>' +
        '<button class="zoom-btn" data-zoom="0.6667" ' + 'aria-label="' + t("zoomOut") + '"' + '>−</button>' +
        '<button class="zoom-btn" data-zoom="0" ' + 'aria-label="' + t("zoomReset") + '"' + '' + (round.zoom.z > 1 ? "" : " hidden") + '>1×</button>' +
      "</div>" +
      '<div class="hud">' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
          (interior
            ? '<button class="chip" id="leave" style="cursor:pointer">' + icon.back + "" + " " + t("backStreet") + "</button>" +
              '<span class="chip" style="border-color:var(--cyan);color:var(--cyan);font-weight:700">' + t("insideMax", Math.round(CFG.insideMaxRatio * 100)) + "</span>"
            : '<span class="chip">' + icon.pin + " " + t("youAreIn") + " <b>" + esc(where(r)) + "</b></span>" +
              '<span class="chip when" style="color:var(--soft)">' + t("noIdea") + '</span>') +
        "</div>" +
        '<div class="stats">' +
          '<span class="stat walk">' + '<span class="eyebrow">' + t("walkLeft") + "</span>" + '<b>' + left + ' m</b><span class="bar"><i style="width:' + pct + '%"></i></span></span>' +
          '<span class="stat">' + '<span class="eyebrow">' + t("round") + "</span>" + '<b>' + (game.index + 1) + " / " + game.rounds.length + "</b></span>" +
          '<span class="stat">' + '<span class="eyebrow">' + t("time") + "</span>" + '<b id="time">' + mmss(round.timeLeft) + "</b></span>" +
          '<span class="stat">' + '<span class="eyebrow">' + t("score") + "</span>" + '<b>' + fmt(totalSoFar) + "</b></span>" +
        "</div>" +
      "</div>";

    if (!interior) {
      stage +=
        '<div class="depth">' + '<span class="eyebrow">' + t("depth") + "</span>" + '' +
          '<div class="row done">' + "<span>" + t("sky") + "</span>" + '' + '<span class="mono">' + t("done") + "</span>" + '</div>' +
          '<div class="row on">' + "<span>" + t("street") + "</span>" + '<span class="mono">' + (round.wentInside ? Math.round(CFG.insideMaxRatio * 100) : 100) + "%</span></div>" +
          '<div class="row">' + "<span>" + t("inside") + '</span><span class="mono">' + t("max") + " " + '' + Math.round(CFG.insideMaxRatio * 100) + "%</span></div>" +
          "<small>" + t("depthNote", CFG.roamRadiusMeters) + "</small>" +
        "</div>";
      (r.doors || []).filter((d) => d.node === round.at).forEach((d) => {
        stage += '<button class="enter" data-door="' + esc(d.interior) + '" style="left:' + clamp(d.x, 10, 90) + "%;top:" + clamp(d.y, 20, 70) + '%">' + icon.door + " " + esc(d.label || t("stepInside")) + "</button>";
      });
      stage += '<span class="chip draghint">' + t("dragHint") + "</span>";
      const views = viewsHere();
      if (views.length > 1) {
        const vi = views.findIndex((nd) => nd.id === round.at) + 1;
        stage += '<button class="turn-btn left" data-turn="-1" ' + 'aria-label="' + t("turnL") + '"' + '>' + icon.arrow(-90) + "</button>" +
          '<button class="turn-btn right" data-turn="1" ' + 'aria-label="' + t("turnR") + '"' + '>' + icon.arrow(90) + "</button>" +
          '<span class="chip lookchip">' + t("looking", vi, views.length) + "</span>";
      }
      const nb = neighbours();
      stage += '<div class="walkpad" role="group" ' + 'aria-label="' + t("walk") + '">' + '' + (nb.length ? nb.map((o, i) =>
        '<button class="round-btn" data-go="' + i + '"' + (o.ok ? "" : " disabled") + ' aria-label="' + t("walkM", Math.round(o.d)) + '">' + icon.arrow(o.ang) + "<span>" + Math.round(o.d) + "m</span></button>").join("")
        : '<span class="chip" style="color:var(--muted)">' + (views.length > 1 ? t("turnToLook") : t("nowhere")) + "</span>") + "</div>";
      round._nb = nb;
    } else {
      (interior.clues || []).forEach((c, i) => {
        const on = !!round.found[interior.id + ":" + i];
        stage += '<button class="spot' + (on ? " found" : "") + '" data-clue="' + i + '" style="left:' + clamp(c.x, 5, 95) + "%;top:" + clamp(c.y, 15, 75) + '%" ' + 'aria-label="' + t("lookCloser") + '"' + '>' + (on ? "✓" : "+") + "</button>";
      });
    }
    if (round.toast) stage += '<div class="toast" role="status">' + esc(round.toast) + "</div>";

    stage +=
      '<div class="answer">' + flap(round.guess) +
        '<div class="slider"><label for="year">' + t("slide") + '</label>' +
          '<input id="year" type="range" min="' + yearRange(r)[0] + '" max="' + yearRange(r)[1] + '" step="1" value="' + round.guess + '">' + ticks(r) + "</div>" +
        '<button class="btn btn-primary" ' + 'id="lock">' + t("lock") + "<" + '/button>' +
      "</div>";

    let html = '<section class="play"><div class="stage">' + stage + "</div>";
    if (interior) {
      const clues = interior.clues || [];
      const count = clues.filter((c, i) => round.found[interior.id + ":" + i]).length;
      html += '<aside class="notebook"><div style="display:flex;justify-content:space-between;align-items:baseline">' + "<h2>" + t("notebook") + "</h2>" + '' + (clues.length ? '<span class="mono" style="color:var(--muted)">' + count + " / " + clues.length + "</span>" : "") + "</div>" +
        '<p style="margin:0;font-size:15px;line-height:1.5;color:var(--muted)">' + (clues.length ? t("tapSpots") : t("noClues")) + "</p>" +
        clues.map((c, i) => round.found[interior.id + ":" + i]
          ? '<div class="clue"><b>' + esc(c.title) + "</b><span>" + esc(c.note) + "</span></div>"
          : '<div class="clue missing">' + "<b>" + t("notFound") + "</b><span>" + t("lookRoom") + "</span>" + '</div>').join("") +
        '<div class="credit">' + t("creditsLater") + '</div></aside>';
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
      round.walked += Math.round(o.d); setView(o.nd.id, "walk");
    }));
    app.querySelectorAll("[data-turn]").forEach((b) => b.addEventListener("click", () => turn(Number(b.dataset.turn))));
    setupZoom();
    app.querySelectorAll("[data-door]").forEach((b) => b.addEventListener("click", () => {
      round.inside = b.dataset.door; round.wentInside = true; round.zoom = { z: 0, x: 0, y: 0 }; round.turn = "walk"; renderPlay();
    }));
    const leave = document.getElementById("leave");
    if (leave) leave.addEventListener("click", () => { round.inside = null; setView(round.at, "walk"); });
    app.querySelectorAll("[data-clue]").forEach((b) => b.addEventListener("click", () => {
      round.found[round.inside + ":" + b.dataset.clue] = true; renderPlay();
    }));
  }

  // Zoom: buttons, mouse wheel, pinch, double-tap; drag to look around while zoomed.
  const hiRes = (u) => u.replace("width=1600", "width=3200");
  function setupZoom() {
    const frame = app.querySelector(".photo-frame");
    const img = frame && frame.querySelector("img");
    if (!img) return;
    const Z = round.zoom;
    const reset = app.querySelector('[data-zoom="0"]');
    // The photo is laid out "contain"; z is a scale on top of that. "fill" is the z that covers the screen.
    function shown() {
      const fw = frame.clientWidth, fh = frame.clientHeight;
      const iw = img.naturalWidth || fw, ih = img.naturalHeight || fh;
      const k = Math.min(fw / iw, fh / ih);
      return { fw: fw, fh: fh, dw: iw * k, dh: ih * k, fill: Math.max(fw / (iw * k), fh / (ih * k)) };
    }
    function apply(anim) {
      const m = shown();
      if (!Z.z) Z.z = m.fill;
      Z.z = Math.min(6, Math.max(1, Z.z));
      if (Z.z === 1) { Z.x = 0; Z.y = 0; }
      const mx = Math.max(0, (m.dw * Z.z - m.fw) / 2), my = Math.max(0, (m.dh * Z.z - m.fh) / 2);
      Z.x = Math.min(mx, Math.max(-mx, Z.x)); Z.y = Math.min(my, Math.max(-my, Z.y));
      img.style.transition = anim ? "transform .2s ease" : "none";
      img.style.transform = "translate(" + Z.x + "px," + Z.y + "px) scale(" + Z.z + ")";
      frame.classList.toggle("zoomed", Z.z > 1);
      if (reset) reset.hidden = Math.abs(Z.z - m.fill) < 0.01;
      if (Z.z > m.fill * 1.4 && img.src.indexOf("width=1600") > -1) {
        const big = new Image(); big.onload = () => { img.src = big.src; }; big.src = hiRes(img.src);
      }
    }
    function zoomAt(factor, cx, cy) {
      const r = frame.getBoundingClientRect();
      const ox = cx === undefined ? 0 : cx - r.left - r.width / 2;
      const oy = cy === undefined ? 0 : cy - r.top - r.height / 2;
      const old = Z.z; Z.z = factor === 0 ? shown().fill : Math.min(6, Math.max(1, Z.z * factor));
      const k = Z.z / old;
      Z.x = ox - (ox - Z.x) * k; Z.y = oy - (oy - Z.y) * k;
    }
    if (img.complete && img.naturalWidth) apply(false); else { img.style.opacity = "0"; img.addEventListener("load", () => { img.style.opacity = ""; apply(false); }, { once: true }); }
    app.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => { zoomAt(Number(b.dataset.zoom)); apply(true); }));
    frame.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); apply(false); }, { passive: false });
    frame.addEventListener("dblclick", (e) => { zoomAt(Z.z > shown().fill * 1.2 ? 0 : 2, e.clientX, e.clientY); apply(true); });
    const pts = new Map(); let last = null, pinch = null, tapAt = 0, moved = false;
    frame.addEventListener("pointerdown", (e) => {
      frame.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: Z.z }; }
      last = { x: e.clientX, y: e.clientY };
    });
    frame.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const target = pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d;
        zoomAt(target / Z.z, (a.x + b.x) / 2, (a.y + b.y) / 2); apply(false); moved = true;
      } else if (pts.size === 1 && last) {
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        Z.x += dx; Z.y += dy; apply(false);
        last = { x: e.clientX, y: e.clientY };
      }
    });
    const end = (e) => {
      const start = last;
      pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
      if (e.pointerType === "touch" && !moved && pts.size === 0) {
        const now = Date.now();
        if (now - tapAt < 300) { zoomAt(Z.z > shown().fill * 1.2 ? 0 : 2, e.clientX, e.clientY); apply(true); tapAt = 0; } else tapAt = now;
      }
      // A quick swipe at normal zoom turns around.

      if (pts.size === 0) swipe = null;
      void start;
    };
    let swipe = null;
    frame.addEventListener("pointerdown", (e) => { if (pts.size === 1) swipe = { x: e.clientX, y: e.clientY }; });
    frame.addEventListener("pointerup", end);
    frame.addEventListener("pointercancel", (e) => { pts.delete(e.pointerId); pinch = null; swipe = null; });
  }

  // Keyboard: ← → turn around, + − zoom, 0 resets.
  document.addEventListener("keydown", (e) => {
    if (!round || round.locked || !app.querySelector(".photo-frame")) return;
    if (e.target && e.target.id === "year") return;
    if (e.key === "ArrowLeft" && !round.inside) turn(-1);
    else if (e.key === "ArrowRight" && !round.inside) turn(1);
    else if (e.key === "+" || e.key === "=") app.querySelector('[data-zoom="1.5"]').click();
    else if (e.key === "-") app.querySelector('[data-zoom="0.6667"]').click();
    else if (e.key === "0") { const b = app.querySelector('[data-zoom="0"]'); if (b) b.click(); }
  });

  // ---------- 360° street rounds (Mapillary) ----------
  let mlyLoading = null;
  function loadMapillary() {
    if (window.mapillary) return Promise.resolve();
    if (mlyLoading) return mlyLoading;
    mlyLoading = new Promise((ok, fail) => {
      const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "vendor/mapillary-js/mapillary.css"; document.head.appendChild(css);
      const js = document.createElement("script"); js.src = "vendor/mapillary-js/mapillary.js"; js.onload = ok; js.onerror = () => { mlyLoading = null; fail(new Error("viewer")); };
      document.head.appendChild(js);
    });
    return mlyLoading;
  }
  const metres = (a, b) => {
    const R = 6371000, toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  function panoStats() {
    const left = Math.max(0, CFG.walkBudgetMeters - Math.round(round.walked));
    const b = document.getElementById("walkleft"); if (b) b.textContent = left + " m";
    const bar = document.getElementById("walkbar"); if (bar) bar.style.width = Math.round(left / CFG.walkBudgetMeters * 100) + "%";
  }
  function panoToast(msg) {
    const el = document.getElementById("panotoast"); if (!el) return;
    el.textContent = msg; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function renderPano() {
    const r = round.data;
    const totalSoFar = game.results.reduce((a, b) => a + b.score, 0);
    app.innerHTML = '<section class="play pano"><div class="stage">' +
      '<div id="mly" class="mly" aria-label="' + esc(t("altStreet", placeName(r.place))) + '"><p class="mly-wait">' + t("panoLoading") + "</p></div>" +
      '<div class="hud">' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap"><span class="chip">' + icon.pin + " " + t("youAreIn") + " <b>" + esc(where(r)) + "</b></span>" +
          '<span class="chip when" style="color:var(--soft)">' + t("noIdea") + "</span></div>" +
        '<div class="stats">' +
          '<span class="stat walk"><span class="eyebrow">' + t("walkLeft") + '</span><b id="walkleft">' + CFG.walkBudgetMeters + ' m</b><span class="bar"><i id="walkbar" style="width:100%"></i></span></span>' +
          '<span class="stat"><span class="eyebrow">' + t("round") + "</span><b>" + (game.index + 1) + " / " + game.rounds.length + "</b></span>" +
          '<span class="stat"><span class="eyebrow">' + t("time") + '</span><b id="time">' + mmss(round.timeLeft) + "</b></span>" +
          '<span class="stat"><span class="eyebrow">' + t("score") + "</span><b>" + fmt(totalSoFar) + "</b></span>" +
        "</div>" +
      "</div>" +
      '<span class="chip draghint">' + t("panoHint") + "</span>" +
      '<div class="toast" id="panotoast" role="status" hidden></div>' +
      '<a class="mly-credit" href="https://www.mapillary.com" target="_blank" rel="noopener">' + t("mlyCredit") + "</a>" +
      '<div class="answer">' + flap(round.guess) +
        '<div class="slider"><label for="year">' + t("slide") + "</label>" +
          '<input id="year" type="range" min="' + yearRange(r)[0] + '" max="' + yearRange(r)[1] + '" step="1" value="' + round.guess + '">' + ticks(r) + "</div>" +
        '<button class="btn btn-primary" id="lock">' + t("lock") + "</button>" +
      "</div></div></section>";
    const slider = document.getElementById("year");
    slider.addEventListener("input", () => {
      round.guess = Number(slider.value);
      app.querySelector(".answer .flap").outerHTML = flap(round.guess);
    });
    document.getElementById("lock").addEventListener("click", lockIn);
    const thisRound = round;
    loadMapillary().then(() => {
      if (round !== thisRound || round.locked) return;
      const M = window.mapillary;
      const viewer = new M.Viewer({
        accessToken: CFG.mapillaryToken, container: "mly", imageId: String(r.start),
        component: { cover: false, attribution: false, bearing: false, sequence: false, spatial: false, tag: false, popup: false, marker: false, slider: false, zoom: true, direction: true, keyboard: true, cache: true, image: true, pointer: true }
      });
      round.viewer = viewer;
      window.addEventListener("resize", () => { if (round && round.viewer === viewer) viewer.resize(); });
      setTimeout(() => { try { viewer.resize(); } catch (e) { /* removed */ } }, 300);
      // Only images from the answer year are reachable, so nobody can walk into another year.
      viewer.setFilter(["all", [">=", "capturedAt", Date.UTC(r.year, 0, 1)], ["<", "capturedAt", Date.UTC(r.year + 1, 0, 1)]]);
      const origin = { lat: r.lat, lon: r.lon };
      viewer.on("image", (ev) => {
        if (round !== thisRound) return;
        const w = document.querySelector(".mly-wait"); if (w) w.remove();
        const img = ev.image, here = { lat: img.lngLat.lat, lon: img.lngLat.lng };
        if (!round.last) { round.last = { id: img.id, ll: here }; return; }
        if (img.id === round.last.id) return;
        const step = metres(round.last.ll, here);
        if (metres(origin, here) > CFG.roamRadiusMeters) { panoToast(t("tooFar")); viewer.moveTo(round.last.id).catch(() => {}); return; }
        if (round.walked + step > CFG.walkBudgetMeters) { panoToast(t("noWalk")); viewer.moveTo(round.last.id).catch(() => {}); return; }
        round.walked += step; round.last = { id: img.id, ll: here }; panoStats();
      });
      setTimeout(() => { if (round === thisRound && !round.last) { const w = document.querySelector(".mly-wait"); if (w) w.textContent = t("panoFail"); } }, 15000);
    }).catch(() => { const w = document.querySelector(".mly-wait"); if (w) w.textContent = t("panoFail"); });
  }

  function lockIn() {
    if (round && round.aerial) return lockInAerial();
    if (!round || round.locked) return;
    round.locked = true; stopTimer();
    if (round.viewer) { try { round.viewer.remove(); } catch (e) { /* already gone */ } round.viewer = null; }
    const r = round.data;
    const diff = Math.abs(round.guess - r.year);
    const score = scoreFor(diff, round.wentInside, r.kind === "pano");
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
    const yr = yearRange(r);
    const span = yr[1] - yr[0];
    const pos = (y) => ((Math.min(yr[1], Math.max(yr[0], y)) - yr[0]) / span * 100).toFixed(2) + "%";
    const lo = Math.min(res.guess, r.year), hi = Math.max(res.guess, r.year);
    const missed = (r.giveaways || []).filter((g) => res.found.indexOf(g) === -1);
    const last = game.index >= game.rounds.length - 1;
    const firstImg = r.nodes && r.nodes.length ? r.nodes[0].img : "";
    app.innerHTML =
      '<section class="result"><div class="result-main">' +
        '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap" class="eyebrow mono"><span>' + t("round") + " " + (game.index + 1) + " / " + game.rounds.length + " · " + esc(where(r)) + "</span><span>" + t("total") + " " + fmt(total) + "</span></div>" +
        "<h1>" + verdict(res.diff) + "</h1>" +
        '<div class="nums">' +
          '<div style="display:flex;flex-direction:column;gap:10px">' + '<span class="eyebrow">' + t("yourGuess") + "</span>" + '' + flap(res.guess) + "</div>" +
          '<div style="display:flex;flex-direction:column;gap:10px">' + '<span class="eyebrow">' + t("itWas") + "</span>" + '' + flap(r.year, "actual") + "</div>" +
          '<div class="points" style="margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;gap:8px">' + '<span class="eyebrow">' + t("points") + "</span>" + '<b>' + fmt(res.score) + '</b><span style="font-size:14px;color:var(--muted)">' + t("of5000", res.inside, r.kind === "pano") + "</span></div>" +
        "</div>" +
        '<div><div class="timeline" aria-hidden="true"><div class="track"></div><div class="gap" style="left:' + pos(lo) + ";width:calc(" + pos(hi) + " - " + pos(lo) + ')"></div>' +
          '<span class="pin" style="left:' + pos(r.year) + ';background:var(--cyan)"></span><span class="pin" style="left:' + pos(res.guess) + ';background:var(--amber)"></span></div>' + ticks(r) + "</div>" +
        ((r.giveaways || []).length ? '<div style="display:flex;flex-direction:column;gap:10px">' + '<span class="eyebrow">' + t("giveaways") + "</span>" + '<div class="pills">' +
          res.found.map((g) => '<span class="pill">' + esc(g) + "</span>").join("") +
          missed.map((g) => '<span class="pill missed">Missed: ' + esc(g) + "</span>").join("") + "</div></div>" : "") +
        '<div class="actions"><button class="btn btn-primary" id="next">' + (last ? t("finalScore") : t("nextJump")) + "</button></div>" +
      "</div>" +
      '<aside class="result-side">' + '<span class="eyebrow">' + t("then") + "</span>" + '<img id="thenimg" src="' + esc(firstImg) + '" alt="' + esc(r.place) + ", " + r.year + '">' +
        (r.kind === "pano" ? '<a class="btn btn-ghost" style="font-size:16px" href="https://www.mapillary.com/app/?pKey=' + encodeURIComponent(r.start) + '" target="_blank" rel="noopener">' + t("openMly") + "</a>" : "") +
        (r.now && r.now.img ? '' + '<span class="eyebrow" style="margin-top:8px">' + t("now") + "</span>" + '<img src="' + esc(r.now.img) + '" alt="' + esc(t("today", placeName(r.place))) + '">' : "") +
        '<div class="credit">' + '<span class="eyebrow">' + t("credits") + "</span>" + '' +
          ((r.credits && r.credits.length)
            ? "<ul style=\"margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px\">" + r.credits.map((c) => "<li>" + (c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.author || t("unknown")) + "</a>" : esc(c.author || t("unknown"))) + " · " + esc(c.license || "") + "</li>").join("") + "</ul>"
            : "<p style=\"margin:8px 0 0\">" + esc(r.credit || "") + (r.license ? " · " + esc(r.license) : "") + (r.sourceUrl ? ' · <a href="' + esc(r.sourceUrl) + '" target="_blank" ' + 'rel="noopener">' + t("source") + "</a>" + '' : "") + "</p>") +
          (r.now && r.now.credit ? "<p style=\"margin:8px 0 0\">Today: " + esc(r.now.credit) + "</p>" : "") + "</div>" +
      "</aside></section>";
    if (r.kind === "pano") {
      fetch("https://graph.mapillary.com/" + encodeURIComponent(r.start) + "?fields=thumb_1024_url&access_token=" + encodeURIComponent(CFG.mapillaryToken))
        .then((x) => x.json()).then((j) => { const im = document.getElementById("thenimg"); if (im && j.thumb_1024_url) im.src = j.thumb_1024_url; }).catch(() => {});
    }
    document.getElementById("next").addEventListener("click", () => {
      if (last) renderSummary(); else { game.index += 1; startRound(); }
    });
    document.getElementById("next").focus();
  }

  function renderSummary() {
    const total = game.results.reduce((a, b) => a + b.score, 0);
    const max = game.results.length * 5000;
    const modeKey = { daily: "daily", free: "free", aerial: "aerial", street: "street", old: "oldShort", expert: "expertShort" }[game.mode];
    const label = t(modeKey);
    const date = todayKey();
    if (game.mode === "daily") store.set("daily", { date: date, total: total });
    const best = store.get("best", []);
    best.push({ mode: TXT.en[modeKey], modeKey: modeKey, date: date, total: total });
    best.sort((a, b) => b.total - a.total);
    store.set("best", best.slice(0, 10));
    const shareText = "When Am I? " + label + " " + date + " — " + fmt(total) + " / " + fmt(max) + "\n" +
      game.results.map((x, i) => "R" + (i + 1) + ": " + (x.diff === 0 ? t("exact") : x.aerial ? t("eraOff", x.diff) : t("off", x.diff))).join(" · ") + "\n" + location.href.split("#")[0];
    app.innerHTML =
      '<section class="result"><div class="result-main">' +
        '<span class="eyebrow mono">' + esc(label) + " · " + date + "</span>" +
        "<h1>" + t("scored", fmt(total), fmt(max)) + "</h1>" +
        '<div class="summary-list">' + game.results.map((x, i) =>
          '<div class="summary-row"><span class="mono" style="color:var(--amber)">' + (i + 1) + "</span><span>" + esc(x.aerial ? x.place : placeName(x.place)) + '</span><span class="mono">' + x.guess + '</span><span class="mono" style="color:var(--cyan)">' + x.year + '</span><span class="mono" style="text-align:right">' + fmt(x.score) + "</span></div>").join("") + "</div>" +
        '<div class="actions"><button class="btn btn-primary" ' + 'id="share">' + t("share") + "<" + '/button><button class="btn btn-ghost" ' + 'id="home">' + t("home") + "<" + '/button></div>' +
        '<p id="shared" role="status" style="margin:0;color:var(--muted)"></p>' +
      "</div></section>";
    document.getElementById("home").addEventListener("click", renderTitle);
    document.getElementById("share").addEventListener("click", async () => {
      const out = document.getElementById("shared");
      try {
        if (navigator.share) await navigator.share({ text: shareText });
        else { await navigator.clipboard.writeText(shareText); out.textContent = t("copied"); }
      } catch (e) { out.textContent = shareText; }
    });
  }

  // ---------- Japan aerial photo rounds (GSI tiles) ----------
  // A round = one spot + one photo period. The player sees the old photo from above and picks the period.
  // Up to 5 hints can be opened; each one lowers the most the round can score.
  let AERIAL = null;
  const HINT_MAX = [5000, 4000, 3000, 2200, 1500];
  const GSI = "https://cyberjapandata.gsi.go.jp/xyz/";
  const eraIndex = (id) => AERIAL.eras.findIndex((e) => e.id === id);
  const eraLabel = (id) => { const e = AERIAL.eras[eraIndex(id)]; return e ? (LANG === "ja" ? e.ja : e.en) : id; };
  const spotName = (s) => LANG === "ja" ? s.ja : s.en;

  function makeAerialRounds(n, rand) {
    const used = {};
    const out = [];
    const eras = AERIAL.eras.map((e) => e.id);
    for (let i = 0; i < n * 20 && out.length < n; i++) {
      const era = eras[Math.floor(rand() * eras.length)];
      // keep "today" rare: it is the easiest answer
      if (era === "seamlessphoto" && rand() < 0.6) continue;
      const spots = AERIAL.spots.filter((s) => s.eras.indexOf(era) > -1 && !used[s.id]);
      if (!spots.length) continue;
      const s = spots[Math.floor(rand() * spots.length)];
      used[s.id] = true;
      out.push({ kind: "aerial", id: s.id + ":" + era, spot: s, era: era, place: s.city });
    }
    return out;
  }

  // A tiny slippy-map: draws GSI tiles for one or two layers, drag to pan, fixed zoom steps.
  function TileStage(el, lat, lon) {
    const st = { z: 16, ox: 0, oy: 0, layers: [], split: 50 };
    const PAD = 700;
    function world(z) {
      const s = 256 * Math.pow(2, z);
      return { x: (lon + 180) / 360 * s, y: (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * s };
    }
    function draw() {
      const w = el.clientWidth, h = el.clientHeight, c = world(st.z);
      const left = c.x - w / 2 - PAD, top = c.y - h / 2 - PAD, right = c.x + w / 2 + PAD, bottom = c.y + h / 2 + PAD;
      const x0 = Math.floor(left / 256), x1 = Math.floor(right / 256), y0 = Math.floor(top / 256), y1 = Math.floor(bottom / 256);
      let html = "";
      st.layers.forEach((L, li) => {
        const e = AERIAL.eras[eraIndex(L.id)];
        const z = Math.min(st.z, e.maxZoom);
        const scale = Math.pow(2, st.z - z);
        let tiles = "";
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
          const tx = Math.floor(x / scale), ty = Math.floor(y / scale);
          // when the layer stops at a lower zoom, show its tile stretched (one tile covers scale×scale)
          if (scale > 1 && (x % scale !== 0 || y % scale !== 0)) continue;
          const px = x * 256 - (c.x - w / 2), py = y * 256 - (c.y - h / 2);
          tiles += '<img alt="" draggable="false" src="' + GSI + e.id + "/" + z + "/" + tx + "/" + ty + "." + e.ext + '" style="left:' + px + "px;top:" + py + "px;width:" + (256 * scale) + "px;height:" + (256 * scale) + 'px">';
        }
        const clip = li === 1 ? ' style="clip-path:inset(0 0 0 ' + st.split + '%)"' : "";
        html += '<div class="aer-layer"' + clip + '><div class="aer-move">' + tiles + "</div></div>";
      });
      el.querySelector(".aer-layers").innerHTML = html;
      move();
    }
    function clampPan() { st.ox = Math.max(-PAD, Math.min(PAD, st.ox)); st.oy = Math.max(-PAD, Math.min(PAD, st.oy)); }
    function move() {
      clampPan();
      el.querySelectorAll(".aer-move").forEach((m) => { m.style.transform = "translate(" + st.ox + "px," + st.oy + "px)"; });
    }
    let last = null; const pts = new Map(); let pinch = null;
    el.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button,input,a")) return;
      el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = { x: e.clientX, y: e.clientY };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    el.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d / pinch > 1.6) { api.zoomBy(1); pinch = d; } else if (d / pinch < 0.62) { api.zoomBy(-1); pinch = d; }
        return;
      }
      if (!last) return;
      st.ox += e.clientX - last.x; st.oy += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; move();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) last = null; };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", (e) => { e.preventDefault(); api.zoomBy(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    const api = {
      minZ: 16, maxZ: 17,
      set(layers, z) { st.layers = layers; if (z) st.z = z; draw(); },
      zoomBy(d) { const nz = Math.max(api.minZ, Math.min(api.maxZ, st.z + d)); if (nz === st.z) return; const k = Math.pow(2, nz - st.z); st.ox *= k; st.oy *= k; st.z = nz; draw(); if (api.onZoom) api.onZoom(st.z); },
      setSplit(p) { st.split = p; const l = el.querySelectorAll(".aer-layer")[1]; if (l) l.style.clipPath = "inset(0 0 0 " + p + "%)"; },
      get z() { return st.z; },
      redraw: draw
    };
    window.addEventListener("resize", () => { if (document.body.contains(el)) draw(); });
    return api;
  }

  function neighbourEra(r) {
    const i = eraIndex(r.era);
    const options = r.spot.eras.filter((id) => id !== r.era && id !== "seamlessphoto")
      .sort((a, b) => Math.abs(eraIndex(a) - i) - Math.abs(eraIndex(b) - i));
    // not the closest one (that would nearly give it away): the second closest, else the closest
    return options[1] || options[0] || null;
  }

  function renderAerial() {
    const r = round.data;
    const totalSoFar = game.results.reduce((a, b) => a + b.score, 0);
    const h = round.hints;
    const nb = neighbourEra(r);
    const hintDefs = [
      { k: "hZoomOut", on: h >= 1 },
      { k: "hToday", on: h >= 2 },
      { k: "hName", on: h >= 3 },
      { k: "hOther", on: h >= 4, dis: !nb },
      { k: "hNarrow", on: h >= 5 }
    ];
    const ai = eraIndex(r.era);
    const lo = h >= 5 ? Math.max(0, ai - 2) : 0, hi = h >= 5 ? Math.min(AERIAL.eras.length - 1, ai + 2) : AERIAL.eras.length - 1;
    if (round.choice && (eraIndex(round.choice) < lo || eraIndex(round.choice) > hi)) round.choice = null;
    const cityLine = h >= 3 ? esc(placeName(r.spot.city)) + " · " + esc(spotName(r.spot)) : esc(placeName(r.spot.city)) + (LANG === "ja" ? " のどこか" : ", somewhere");
    app.innerHTML = '<section class="play aerial"><div class="stage">' +
      '<div class="aer" id="aer"><div class="aer-layers"></div>' +
        (h >= 2 ? '<div class="aer-split"><input id="split" type="range" min="0" max="100" value="' + round.split + '" aria-label="' + esc(t("splitLabel")) + '"></div>' +
          '<span class="chip aer-tag left">' + esc(t("thisPhoto")) + '</span><span class="chip aer-tag right">' + esc(round.compare === "today" ? eraLabel("seamlessphoto") : eraLabel(round.compare)) + "</span>" : "") +
      "</div>" +
      '<div class="hud">' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap"><span class="chip">' + icon.pin + " " + t("youAreIn") + " <b>" + cityLine + "</b></span></div>" +
        '<div class="stats">' +
          '<span class="stat"><span class="eyebrow">' + t("maxNow") + "</span><b>" + fmt(HINT_MAX[Math.min(h, 4)]) + "</b></span>" +
          '<span class="stat"><span class="eyebrow">' + t("round") + "</span><b>" + (game.index + 1) + " / " + game.rounds.length + "</b></span>" +
          '<span class="stat"><span class="eyebrow">' + t("time") + '</span><b id="time">' + mmss(round.timeLeft) + "</b></span>" +
          '<span class="stat"><span class="eyebrow">' + t("score") + "</span><b>" + fmt(totalSoFar) + "</b></span>" +
        "</div>" +
      "</div>" +
      '<div class="zoompad"><button class="zoom-btn" id="zin" aria-label="' + t("zoomIn") + '">+</button><button class="zoom-btn" id="zout" aria-label="' + t("zoomOut") + '">−</button></div>' +
      '<a class="gsi-credit" href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">' + t("gsiCredit") + "</a>" +
      '<div class="answer aer-answer">' +
        '<div class="hints">' + hintDefs.map((d, i) =>
          '<button class="hint' + (d.on ? " on" : "") + '" data-hint="' + (i + 1) + '"' + (d.on || d.dis || i !== h ? " disabled" : "") + ">" +
            '<span class="mono">' + (i + 1) + "</span>" + esc(t(d.k)) + "</button>").join("") + "</div>" +
        '<div class="era-row"><b class="era-label" id="eralabel">' + esc(round.choice ? eraLabel(round.choice) : t("slideEra")) + "</b>" +
          '<button class="btn btn-primary" id="lock"' + (round.choice ? "" : " disabled") + ">" + t("lockShort") + "</button></div>" +
        '<div class="era-slider"><input id="erarange" type="range" min="' + lo + '" max="' + hi + '" step="1" value="' + (round.choice ? eraIndex(round.choice) : Math.round((lo + hi) / 2)) + '" aria-label="' + esc(t("pickEra")) + '">' +
          '<div class="ticks era-ticks" aria-hidden="true">' + AERIAL.eras.map((e, i) => "<span" + (i < lo || i > hi ? ' class="off"' : "") + ">" + esc(e.short) + "</span>").join("") + "</div></div>" +
      "</div>" +
      (h >= 5 ? "" : "") +
      "</div></section>";

    const el = document.getElementById("aer");
    const stage = TileStage(el, r.spot.lat, r.spot.lon);
    round.stage = stage;
    stage.minZ = h >= 1 ? 13 : 16; stage.maxZ = 17;
    const layers = [{ id: r.era }];
    if (h >= 2) layers.push({ id: round.compare === "today" ? "seamlessphoto" : round.compare });
    stage.set(layers, Math.max(stage.minZ, Math.min(stage.maxZ, round.z || 16)));
    stage.onZoom = (z) => { round.z = z; };
    if (h >= 2) {
      stage.setSplit(round.split);
      document.getElementById("split").addEventListener("input", (e) => { round.split = Number(e.target.value); stage.setSplit(round.split); });
    }
    document.getElementById("zin").addEventListener("click", () => stage.zoomBy(1));
    document.getElementById("zout").addEventListener("click", () => stage.zoomBy(-1));
    app.querySelectorAll("[data-hint]").forEach((b) => b.addEventListener("click", () => {
      const n = Number(b.dataset.hint);
      if (n !== round.hints + 1) return;
      round.hints = n;
      if (n === 1) round.z = 14;
      if (n === 2) { round.compare = "today"; round.split = 50; }
      if (n === 4 && nb) round.compare = nb;
      renderAerial();
    }));
    const er = document.getElementById("erarange");
    const pick = () => {
      round.choice = AERIAL.eras[Number(er.value)].id;
      document.getElementById("eralabel").textContent = eraLabel(round.choice);
      document.getElementById("lock").disabled = false;
    };
    er.addEventListener("input", pick); er.addEventListener("change", pick); er.addEventListener("click", pick);
    document.getElementById("lock").addEventListener("click", lockInAerial);
  }

  function aerialScore(d, hints) {
    const base = [1, 0.5, 0.2][d] || 0;
    return Math.round(HINT_MAX[Math.min(hints, 4)] * base);
  }

  function lockInAerial() {
    if (!round || round.locked) return;
    const r = round.data;
    round.locked = true; stopTimer();
    const d = round.choice ? Math.abs(eraIndex(round.choice) - eraIndex(r.era)) : 99;
    const score = round.choice ? aerialScore(d, round.hints) : 0;
    game.results.push({ place: spotName(r.spot), year: eraLabel(r.era), guess: round.choice ? eraLabel(round.choice) : "—", diff: d, eraDiff: d, score: score, hints: round.hints, aerial: true });
    renderAerialResult();
  }

  function renderAerialResult() {
    const r = round.data;
    const res = game.results[game.results.length - 1];
    const total = game.results.reduce((a, b) => a + b.score, 0);
    const last = game.index >= game.rounds.length - 1;
    const verdictKey = res.eraDiff === 0 ? "a0" : res.eraDiff === 1 ? "a1" : res.eraDiff === 2 ? "a2" : "aLost";
    app.innerHTML =
      '<section class="result"><div class="result-main">' +
        '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap" class="eyebrow mono"><span>' + t("round") + " " + (game.index + 1) + " / " + game.rounds.length + " · " + esc(placeName(r.spot.city)) + " · " + esc(spotName(r.spot)) + "</span><span>" + t("total") + " " + fmt(total) + "</span></div>" +
        "<h1>" + t(verdictKey, res.eraDiff) + "</h1>" +
        '<div class="nums">' +
          '<div style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">' + t("yourGuess") + '</span><b class="era-big">' + esc(res.guess) + "</b></div>" +
          '<div style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">' + t("itWas") + '</span><b class="era-big actual">' + esc(res.year) + "</b></div>" +
          '<div class="points" style="margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;gap:8px"><span class="eyebrow">' + t("points") + "</span><b>" + fmt(res.score) + '</b><span style="font-size:14px;color:var(--muted)">' + t("hintsUsed", res.hints) + "</span></div>" +
        "</div>" +
        '<div class="era-line">' + AERIAL.eras.map((e) =>
          '<span class="' + (e.id === r.era ? "is-answer" : "") + (round.choice === e.id ? " is-guess" : "") + (r.spot.eras.indexOf(e.id) < 0 ? " none" : "") + '">' + esc(LANG === "ja" ? e.ja : e.en) + "</span>").join("") + "</div>" +
        '<div class="actions"><button class="btn btn-primary" id="next">' + (last ? t("finalScore") : t("nextJump")) + "</button>" +
          '<a class="btn btn-ghost" style="font-size:16px" href="https://maps.gsi.go.jp/#16/' + r.spot.lat + "/" + r.spot.lon + '/" target="_blank" rel="noopener">' + t("openGsi") + "</a></div>" +
      "</div>" +
      '<aside class="result-side"><span class="eyebrow">' + esc(eraLabel(r.era)) + '</span><div class="aer aer-mini" id="then"><div class="aer-layers"></div></div>' +
        '<span class="eyebrow" style="margin-top:8px">' + esc(eraLabel("seamlessphoto")) + '</span><div class="aer aer-mini" id="now"><div class="aer-layers"></div></div>' +
        '<div class="credit"><span class="eyebrow">' + t("credits") + '</span><p style="margin:8px 0 0"><a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">' + t("gsiCredit") + "</a></p></div>" +
      "</aside></section>";
    const a = TileStage(document.getElementById("then"), r.spot.lat, r.spot.lon); a.set([{ id: r.era }], 16);
    const b = TileStage(document.getElementById("now"), r.spot.lat, r.spot.lon); b.set([{ id: "seamlessphoto" }], 16);
    document.getElementById("next").addEventListener("click", () => { if (last) renderSummary(); else { game.index += 1; startRound(); } });
    document.getElementById("next").focus();
  }

  // ---------- boot ----------
  function validRound(r) {
    if (r && r.kind === "pano") return !!(r.id && r.place && Number.isInteger(r.year) && r.start && typeof r.lat === "number" && typeof r.lon === "number" && CFG.mapillaryToken);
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

  const loadAerial = fetch(CFG.aerialUrl || "data/aerial.json", { cache: "no-cache" }).then((x) => x.ok ? x.json() : null).catch(() => null)
    .then((a) => { if (a && a.eras && a.spots && a.spots.length) AERIAL = a; });
  loadAerial.then(() => loadRounds(CFG.roundsUrl))
    .catch(() => [])
    .then((rounds) => (rounds.length || CFG.env === "prod" || !CFG.demoRoundsUrl) ? rounds : loadRounds(CFG.demoRoundsUrl))
    .then((rounds) => {
      ROUNDS = rounds;
      if (!ROUNDS.length && !AERIAL) throw new Error("no rounds yet");
      renderTitle();
    })
    .catch((e) => {
      app.innerHTML = '<section style="padding:64px 24px;max-width:640px;margin:0 auto"><h1 style="font-size:56px;margin:0 0 16px">When Am I?</h1><p style="font-size:19px;line-height:1.6;color:var(--soft)">' + t("servicing") + '</p><p style="color:var(--muted);font-size:14px">(' + esc(e.message) + ")</p></section>";
    });
})();
