(function () {
  "use strict";
  var D = window.DECK;
  var app = document.getElementById("app");

  /* ---------- storage (every access guarded) ---------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var progress = store.get("ss.progress", {});
  var theme = store.get("ss.theme", "slate");
  var pronoun = store.get("ss.pronoun", "I");
  var SPEEDS = [{ r: 0.6, label: "Slow", x: "0.6\u00d7" }, { r: 0.8, label: "Medium", x: "0.8\u00d7" }, { r: 1, label: "Normal", x: "1\u00d7" }];
  var rate = +store.get("ss.rate", 1) || 1;
  var level = +store.get("ss.level", 1) || 1;
  var qState = {};
  var THEMES = [
    { id: "slate", name: "Slate and Mint", color: "#55697a", meta: "#55697a" },
    { id: "sage", name: "Sage and Cream", color: "#5d7f62", meta: "#5d7f62" },
    { id: "terracotta", name: "Terracotta and Linen", color: "#b9573b", meta: "#b9573b" }
  ];
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", theme);
    var t = THEMES.filter(function (x) { return x.id === theme; })[0] || THEMES[0];
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t.meta);
  }

  /* ---------- deck ---------- */
  var byId = {};
  D.patterns.forEach(function (p) { byId[p.id] = p; });
  var cats = D.categories.map(function (c) {
    var cards = [];
    c.pattern_ids.forEach(function (id) { cards.push({ id: id, kind: "pattern", p: byId[id] }); });
    c.fixed_indexes.forEach(function (i) { cards.push({ id: "f" + ("00" + i).slice(-3), kind: "fixed", f: D.fixed[i] }); });
    return { name: c.name, level: c.level, cards: cards };
  });
  var PKEYS = D.pronouns.map(function (p) { return p.key; });

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function up(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function effKey(card) {
    var p = card.p;
    if (p.forms[pronoun]) return pronoun;
    if (p.forms["default"]) return "default";
    for (var i = 0; i < PKEYS.length; i++) if (p.forms[PKEYS[i]]) return PKEYS[i];
    return "default";
  }
  function qIndex(card) { var q = card.p.slots.q; return qState[card.id] != null ? qState[card.id] : q.default; }
  function textFor(card) {
    if (card.kind === "fixed") return { en: card.f.english, de: card.f.german, note: card.f.note || "" };
    var p = card.p, f = p.forms[effKey(card)], en = f.en, de = f.de;
    if (p.slots) { var o = p.slots.q.options[qIndex(card)]; en = en.replace("{q}", o.en); de = de.replace("{q}", o.de); }
    return { en: up(en), de: up(de), note: p.note || "" };
  }
  function status(card) { return progress[card.id] || ""; }
  function setStatus(card, s) { if (progress[card.id] === s) delete progress[card.id]; else progress[card.id] = s; store.set("ss.progress", progress); }
  function known(c) { return c.cards.filter(function (x) { return status(x) === "known"; }).length; }

  /* ---------- views ---------- */
  function go(h) { location.hash = h; }

  /* ---------- search ---------- */
  var searchIndex = null, fromSearch = null;
  function norm(s) { return String(s).toLowerCase().replace(/\u00df/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function norm2(s) { return String(s).toLowerCase(); }
  function rowLabel(card) {
    var t = textFor(card);
    return card.kind === "pattern" && card.p.label ? card.p.label : t.en;
  }
  function buildIndex() {
    searchIndex = [];
    cats.forEach(function (c, ci) {
      c.cards.forEach(function (card, n) {
        var parts = [];
        if (card.kind === "fixed") parts.push(card.f.english, card.f.german, card.f.note || "");
        else {
          Object.keys(card.p.forms).forEach(function (k) { parts.push(card.p.forms[k].en, card.p.forms[k].de); });
          parts.push(card.p.note || "", card.p.verb || "");
        }
        var raw = parts.join(" ").replace(/\{q\}/g, " ");
        searchIndex.push({ ci: ci, n: n, card: card, hay: norm(raw) + " " + norm2(raw), cat: c.name, lv: c.level });
      });
    });
  }
  function runSearch(q) {
    if (!searchIndex) buildIndex();
    var words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var out = [];
    searchIndex.forEach(function (e, idx) {
      var score = 0;
      for (var i = 0; i < words.length; i++) {
        var p = e.hay.indexOf(words[i]);
        if (p < 0) return;
        if (p === 0 || e.hay.charAt(p - 1) === " ") score += 2;
      }
      out.push({ e: e, score: score, idx: idx });
    });
    out.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
    return out.map(function (x) { return x.e; });
  }
  function drawResults(q) {
    var box = document.getElementById("results"), catsBox = document.getElementById("catsbox");
    if (!q.trim()) { box.innerHTML = ""; catsBox.hidden = false; return; }
    catsBox.hidden = true;
    var res = runSearch(q), shown = res.slice(0, 60);
    if (!res.length) { box.innerHTML = '<p class="small">No matches. Try a shorter word, or the English or Spanish spelling.</p>'; return; }
    var html = '<p class="small">' + res.length + (res.length === 1 ? " match" : " matches") + (res.length > 60 ? " (showing the first 60)" : "") + '</p><ul class="list">';
    shown.forEach(function (e) {
      var t = textFor(e.card);
      html += '<li><button class="item" data-ci="' + e.ci + '" data-n="' + e.n + '"><span class="dot ' + status(e.card) + '"></span>' +
        '<span class="txt">' + esc(rowLabel(e.card)) + '<br><span class="small">' + esc(t.de) + '</span></span><span class="tag">L' + e.lv + ' \u00b7 ' + esc(e.cat) + '</span></button></li>';
    });
    box.innerHTML = html + "</ul>";
    box.querySelectorAll(".item").forEach(function (b) { b.onclick = function () { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); fromSearch = { q: q, y: window.scrollY }; go("#/c/" + b.dataset.ci + "/" + b.dataset.n); }; });
  }

  function viewHome() {
    var total = 0, got = 0;
    cats.forEach(function (c) { if (c.level === level) { total += c.cards.length; got += known(c); } });
    var lv = D.levels[level - 1];
    var html = '<h1>Spanish Steps</h1><p class="sub">The most common Spanish words and phrases, one level at a time.</p>' +
      '<div class="levels" role="group" aria-label="Level">';
    D.levels.forEach(function (l) {
      html += '<button class="lvl" data-lv="' + l.id + '" aria-pressed="' + (l.id === level) + '"><small>Level ' + l.id + '</small>' + esc(l.name) + '</button>';
    });
    html += '</div><p class="lvblurb">' + esc(lv.blurb) + '</p>' +
      '<div class="overall"><div class="bar"><i style="width:' + (total ? got / total * 100 : 0) + '%"></i></div>' +
      '<div class="small">' + got + ' of ' + total + ' ' + esc(lv.name) + ' cards marked Got it</div></div>' +
      '<input id="q" class="search" type="search" placeholder="Search all levels" style="display:block;width:100%;box-sizing:border-box;font-size:16px;-webkit-appearance:none;appearance:none" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search"><div id="results"></div>' +
      '<div id="catsbox"><h2>' + esc(lv.name) + '</h2><ul class="cats" style="margin-top:12px">';
    cats.forEach(function (c, i) {
      if (c.level !== level) return;
      var k = known(c);
      html += '<li><button class="cat" data-cat="' + i + '"><span class="name">' + esc(c.name) + (c.cards.length && k === c.cards.length ? ' <span class="done-star" title="All cards marked Got it">\u2605</span>' : '') + '</span>' +
        '<span class="meta">' + c.cards.length + ' cards \u00b7 ' + k + ' got it</span>' +
        '<span class="bar"><i style="width:' + (c.cards.length ? k / c.cards.length * 100 : 0) + '%"></i></span></button></li>';
    });
    html += '</ul><button class="cat" id="sounds" style="margin-top:12px;width:100%"><span class="name">Spanish sounds</span><span class="meta">How j, ll, \u00f1, rr, v and other letters sound</span></button></div><div class="themes"><div class="small">Color scheme</div><div class="row">';
    THEMES.forEach(function (t) {
      html += '<button class="swatch" data-theme="' + t.id + '" aria-pressed="' + (t.id === theme) + '"><i style="background:' + t.color + '"></i>' + t.name + '</button>';
    });
    html += '</div><button class="linkbtn" id="reset">Reset my progress</button></div>';
    app.innerHTML = html;
    app.querySelectorAll(".lvl").forEach(function (b) { b.onclick = function () { level = +b.dataset.lv; store.set("ss.level", level); fromSearch = null; viewHome(); window.scrollTo(0, 0); }; });
    app.querySelectorAll(".cat[data-cat]").forEach(function (b) { b.onclick = function () { go("#/c/" + b.dataset.cat); }; });
    document.getElementById("sounds").onclick = function () { go("#/sounds"); };
    document.getElementById("q").addEventListener("input", function (e) { drawResults(e.target.value); });
    if (fromSearch) {
      var fs = fromSearch; fromSearch = null;
      document.getElementById("q").value = fs.q; drawResults(fs.q);
      window.scrollTo(0, fs.y);
    }
    app.querySelectorAll(".swatch").forEach(function (b) {
      b.onclick = function () { theme = b.dataset.theme; store.set("ss.theme", theme); applyTheme(); viewHome(); };
    });
    document.getElementById("reset").onclick = function () {
      if (window.confirm("Clear all Got it / Still learning marks?")) { progress = {}; store.set("ss.progress", progress); viewHome(); }
    };
  }

  var SOUNDS = [
    ["a, e, i, o, u", "casa, mesa, si, solo, uno", "Five short, clean vowels, always the same: ah, eh, ee, oh, oo. Never the English \u201cuh\u201d or glides like \u201cow\u201d in \u201cno\u201d."],
    ["h", "hola, hacer", "Always silent."],
    ["j, and g before e or i", "jugo, gente, ginebra", "Like a rough English H, from the back of the mouth. Shown as h."],
    ["g before a, o, u", "gato, gusto", "A hard G, as in \u201cgo\u201d. Between vowels it is very soft."],
    ["gu before e or i", "guerra, guitarra", "The u is silent: a hard G, as in \u201cgo\u201d."],
    ["ll and y", "llamo, yo, calle", "Like the English \u201cy\u201d in \u201cyes\u201d (some countries say \u201cj\u201d or \u201csh\u201d). Shown as y."],
    ["\u00f1", "ma\u00f1ana, ni\u00f1o", "Like \u201cny\u201d in \u201ccanyon\u201d. Shown as ny."],
    ["r", "pero, hablar", "A quick tap of the tongue, like the middle of \u201cbutter\u201d said fast."],
    ["rr, and r at the start of a word", "perro, rojo", "A rolled R. Shown as rr."],
    ["v and b", "vino, bien", "The same sound, a soft B. Both are shown as b."],
    ["d between vowels", "nada, todo", "A soft \u201cth\u201d as in \u201cthis\u201d. Shown as th."],
    ["z, and c before e or i", "zapato, cena", "Like English S in Latin America (in Spain it is a \u201cth\u201d). Shown as s."],
    ["c before a, o, u, and qu", "casa, queso", "A hard K, as in \u201ccat\u201d. The u in qu is silent."],
    ["ch", "mucho, noche", "As in English \u201cchair\u201d."],
    ["Stress", "habla, hablar, tel\u00e9fono", "A word ending in a vowel, n or s is stressed on the next-to-last syllable. Any other word is stressed on the last. An accent mark (\u00e1, \u00e9...) overrides the rule. The stressed syllable is in capitals."]
  ];
  function viewSounds() {
    var html = '<div class="topbar"><button class="back" id="home">\u2190 Categories</button></div><h2>Spanish sounds</h2>' +
      '<p class="small">Tap the speaker on any card to hear it. These are the sounds that trip up English speakers most.</p><ul class="list sounds">';
    SOUNDS.forEach(function (s) {
      html += '<li class="item sound"><span class="txt"><b>' + esc(s[0]) + '</b> <span class="small">' + esc(s[1]) + '</span><br>' + esc(s[2]) + '</span></li>';
    });
    app.innerHTML = html + "</ul>";
    document.getElementById("home").onclick = function () { go("#/"); };
    window.scrollTo(0, 0);
  }

  function viewCat(ci) {
    fromSearch = null;
    var c = cats[ci];
    if (level !== c.level) { level = c.level; store.set("ss.level", level); }
    var html = '<div class="topbar"><button class="back" id="home">← Categories</button><span class="count">' + known(c) + ' / ' + c.cards.length + ' got it</span></div>' +
      '<h2>' + esc(c.name) + '</h2><ul class="list">';
    c.cards.forEach(function (card, i) {
      var t = textFor(card);
      var tag = card.kind === "pattern" ? (card.p.slots ? "pronoun + number" : (effKey(card) === "default" ? "number" : "pronoun")) : "";
      html += '<li><button class="item" data-i="' + i + '"><span class="dot ' + status(card) + '" title="' + (status(card) || "new") + '"></span>' +
        '<span class="txt">' + esc(card.kind === "pattern" && card.p.label ? card.p.label : t.en) + '</span>' + (tag ? '<span class="tag">' + tag + '</span>' : "") + '</button></li>';
    });
    html += "</ul>";
    app.innerHTML = html;
    document.getElementById("home").onclick = function () { go("#/"); };
    app.querySelectorAll(".item").forEach(function (b) { b.onclick = function () { go("#/c/" + ci + "/" + b.dataset.i); }; });
    window.scrollTo(0, 0);
  }

  // Spanish nouns are colored by the article in front of them: el, un = masculine; la, una = feminine.
  var GLABEL = { m: "masculine", f: "feminine" };
  var DETG = { el: "m", un: "m", los: "m", unos: "m", este: "m", ese: "m", estos: "m", esos: "m", la: "f", una: "f", las: "f", unas: "f", esta: "f", esa: "f", estas: "f", esas: "f" };
  var DETP = { los: 1, unos: 1, las: 1, unas: 1, estos: 1, esos: 1, estas: 1, esas: 1 };
  var NOTNOUN = {}; "es est\u00e1 son y e o de del que no se me te lo a en con por para poco poquito dos tres ambos ya m\u00e1s muy es".split(" ").forEach(function (w) { NOTNOUN[w] = 1; });
  var FEM_EL = { agua: 1, aguas: 1, \u00e1guila: 1, alma: 1, arma: 1, hacha: 1, \u00e1rea: 1, aula: 1, hambre: 1, ala: 1 };
  function colorize(text) {
    var re = /([A-Za-z\u00c1\u00c9\u00cd\u00d3\u00da\u00dc\u00d1\u00e1\u00e9\u00ed\u00f3\u00fa\u00fc\u00f1]+)|([^A-Za-z\u00c1\u00c9\u00cd\u00d3\u00da\u00dc\u00d1\u00e1\u00e9\u00ed\u00f3\u00fa\u00fc\u00f1]+)/g;
    var parts = [], m;
    while ((m = re.exec(text))) parts.push({ w: m[1] || null, s: m[2] || m[1] });
    var chips = [], i;
    for (i = 0; i < parts.length - 2; i++) {
      var w = parts[i].w, lw = w && w.toLowerCase();
      if (!w || !Object.prototype.hasOwnProperty.call(DETG, lw)) continue;
      if (parts[i + 1].s !== " " || !parts[i + 2].w) continue;
      var nw = parts[i + 2].w.toLowerCase();
      if (NOTNOUN[nw] || DETG[nw]) continue;
      var g = DETG[lw];
      if (FEM_EL[nw] && (lw === "el" || lw === "un")) g = "f";
      chips.push({ a: i, b: i + 2, g: g, pl: !!DETP[lw] });
      i += 2;
    }
    if (!chips.length) return null;
    var out = "", p = 0;
    chips.forEach(function (c) {
      for (; p < c.a; p++) out += esc(parts[p].s);
      var txt = ""; for (var k = c.a; k <= c.b; k++) txt += parts[k].s;
      out += '<span class="art art-' + c.g + '" title="' + GLABEL[c.g] + (c.pl ? " plural" : "") + '">' + esc(txt) + "</span>";
      p = c.b + 1;
    });
    for (; p < parts.length; p++) out += esc(parts[p].s);
    var single = chips.length === 1 && chips[0].a === 0 && parts.slice(chips[0].b + 1).every(function (x) { return !x.w; });
    return { html: out, single: single, g: chips[0].g, pl: chips[0].pl };
  }
  function showGerman(t) {
    var el = document.getElementById("de"), r = colorize(t.de);
    if (!r) { el.textContent = t.de; return; }
    el.innerHTML = r.html + (r.single
      ? '<span class="gword">' + GLABEL[r.g] + (r.pl ? " plural" : "") + '</span>'
      : '<span class="gleg"><span class="art art-m">el</span><span class="art art-f">la</span> noun colors</span>');
  }

  function celebrate(name, allName, done) {
    var all = !!allName;
    var colors = ["#f5b301", "#e8695f", "#19c3b1", "#8e5ad7", "#ffd23f", "#4caf6a"], stars = "";
    for (var i = 0; i < (all ? 90 : 28); i++) {
      stars += '<i class="star" style="--x:' + Math.round(Math.random() * 100) + '%;--s:' + (16 + Math.round(Math.random() * 26)) + 'px;--d:' + (2.6 + Math.random() * 2.2).toFixed(2) + 's;--l:' + (Math.random() * 1.2).toFixed(2) + 's;--c:' + colors[i % colors.length] + '">\u2605</i>';
    }
    if (all) {
      for (var j = 0; j < 80; j++) {
        stars += '<i class="conf" style="--x:' + Math.round(Math.random() * 100) + '%;--d:' + (3 + Math.random() * 3).toFixed(2) + 's;--l:' + (Math.random() * 2.5).toFixed(2) + 's;--c:' + colors[j % colors.length] + ';--w:' + (6 + Math.round(Math.random() * 8)) + 'px"></i>';
      }
    }
    var el = document.createElement("div");
    el.className = "party" + (all ? " finale" : ""); el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Category complete");
    el.innerHTML = stars + '<div class="panel"><div class="bigstar">\u2605</div><h2>' + (all ? "Level complete!" : "All done!") + '</h2>' +
      '<p>' + (all ? "Every card in the " + esc(allName) + " level is marked Got it. Congratulations!" : "You got every card in \u201c" + esc(name) + "\u201d.") + '</p><button class="btn" id="partyok">Continue</button></div>';
    document.body.appendChild(el);
    var closed = false;
    function close() { if (closed) return; closed = true; el.remove(); done(); }
    el.querySelector("#partyok").onclick = close;
    el.onclick = function (e) { if (e.target === el) close(); };
    setTimeout(close, all ? 25000 : 9000);
    el.querySelector("#partyok").focus();
  }

  function viewCard(ci, n) {
    var c = cats[ci], card = c.cards[n];
    if (!card) return viewCat(ci);
    var hasPron = card.kind === "pattern" && Object.keys(card.p.forms).some(function (k) { return k !== "default"; });
    var hasQ = card.kind === "pattern" && card.p.slots;
    var canSpeak = true;

    var html = '<div class="topbar"><button class="back" id="back">← ' + (fromSearch ? "Search results" : esc(c.name)) + '</button><span class="count">' + (n + 1) + ' / ' + c.cards.length + '</span></div>' +
      '<button class="card" id="card" aria-label="Flip card"><div class="face face-front"><span class="lang">English</span><div class="big" id="en"></div><div class="hint">Tap to see the Spanish</div></div>' +
      '<div class="face face-back"><span class="lang">Espa\u00f1ol</span><div class="big" id="de"></div><div class="sayit" id="sayit" hidden></div><div class="note" id="note" hidden></div></div></button>' +
      '<div class="pickers">';
    if (hasPron) {
      html += '<div><h3>Who</h3><div class="chips" id="pron">';
      D.pronouns.forEach(function (p) {
        html += '<button class="chip" data-k="' + p.key + '">' + esc(p.label.replace(/ \(.*\)/, "")) + '<small>' + esc(p.german) + '</small></button>';
      });
      html += "</div></div>";
    }
    if (hasQ) {
      html += '<div><h3>How many</h3><div class="chips" id="qty">';
      card.p.slots.q.options.forEach(function (o, i) { html += '<button class="chip" data-i="' + i + '">' + (i + 1) + "</button>"; });
      html += "</div></div>";
    }
    html += "</div>";
    if (canSpeak) html += '<div class="nav"><button class="btn say" id="say">▶ Hear it in Spanish</button></div><div class="chips speed" id="speed" role="group" aria-label="Playback speed"></div><div class="small" id="sayStatus" role="status"></div>';
    html += '<div class="actions"><button class="btn learn" id="learn">Still learning</button><button class="btn know" id="know">Got it</button></div>' +
      '<div class="nav"><button class="btn" id="prev">← Previous</button><button class="btn" id="next">Next →</button></div>';
    app.innerHTML = html;
    window.scrollTo(0, 0);

    var cardEl = document.getElementById("card");
    function update() {
      var t = textFor(card);
      document.getElementById("en").textContent = t.en;
      showGerman(t);
      var pr = window.PRON && window.PRON[t.de], sEl = document.getElementById("sayit");
      if (pr) {
        var h = ["CAPITAL letters = the stressed syllable."];
        if (/rr/i.test(pr)) h.push("rr = a rolled R, like a quick purr.");
        if (/(^|[- ])h(ah|eh|ee|oh|oo)/i.test(pr)) h.push("h = a rough English H (the Spanish j, or g before e or i).");
        if (/ny/i.test(pr)) h.push("ny = like the \u201cny\u201d in \u201ccanyon\u201d.");
        if (/th/i.test(pr)) h.push("th = a soft \u201cth\u201d as in \u201cthis\u201d (the Spanish d between vowels).");
        if (/(^|[^a-z])b(ah|eh|ee|oh|oo)/i.test(pr)) h.push("b = Spanish v and b sound the same, a soft b.");
        sEl.innerHTML = '<span class="lang">Say it like</span><div class="phon">' + esc(pr) + '</div><div class="hints">' + h.map(esc).join("<br>") + "</div>";
        sEl.hidden = false;
      } else { sEl.hidden = true; }
      var noteEl = document.getElementById("note");
      noteEl.textContent = t.note; noteEl.hidden = !t.note;
      if (hasPron) {
        var ek = effKey(card);
        document.querySelectorAll("#pron .chip").forEach(function (b) {
          b.disabled = !card.p.forms[b.dataset.k];
          b.setAttribute("aria-pressed", String(b.dataset.k === ek));
        });
      }
      if (hasQ) {
        var qi = qIndex(card);
        document.querySelectorAll("#qty .chip").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.dataset.i === qi)); });
      }
      document.getElementById("learn").setAttribute("aria-pressed", String(status(card) === "learning"));
      document.getElementById("know").setAttribute("aria-pressed", String(status(card) === "known"));
    }
    update();

    cardEl.onclick = function () { cardEl.classList.toggle("flipped"); };
    if (hasPron) document.querySelectorAll("#pron .chip").forEach(function (b) {
      b.onclick = function () { pronoun = b.dataset.k; store.set("ss.pronoun", pronoun); update(); };
    });
    if (hasQ) document.querySelectorAll("#qty .chip").forEach(function (b) {
      b.onclick = function () { qState[card.id] = +b.dataset.i; update(); };
    });
    function advance() { if (n + 1 < c.cards.length) go("#/c/" + ci + "/" + (n + 1)); else go("#/c/" + ci); }
    function mark(s) {
      setStatus(card, s); update();
      if (s === "known" && status(card) === "known" && known(c) === c.cards.length) {
        var lvAll = cats.filter(function (x) { return x.level === c.level; }).every(function (x) { return known(x) === x.cards.length; });
        setTimeout(function () { celebrate(c.name, lvAll ? D.levels[c.level - 1].name : null, function () { go("#/c/" + ci); }); }, 250);
      }
    }
    document.getElementById("learn").onclick = function () { mark("learning"); };
    document.getElementById("know").onclick = function () { mark("known"); };
    document.getElementById("back").onclick = function () { go(fromSearch ? "#/" : "#/c/" + ci); };
    document.getElementById("prev").onclick = function () { if (n > 0) go("#/c/" + ci + "/" + (n - 1)); else go("#/c/" + ci); };
    document.getElementById("next").onclick = advance;
    if (canSpeak) {
      document.getElementById("say").onclick = function () { speak(textFor(card).de); };
      var spEl = document.getElementById("speed");
      var drawSpeed = function () {
        spEl.innerHTML = SPEEDS.map(function (s) { return '<button class="chip" data-r="' + s.r + '" aria-pressed="' + (s.r === rate) + '">' + s.label + "<small>" + s.x + "</small></button>"; }).join("");
        spEl.querySelectorAll(".chip").forEach(function (b) {
          b.onclick = function () { rate = +b.dataset.r; store.set("ss.rate", rate); if (rate < 1) loadSlow(); drawSpeed(); speak(textFor(card).de); };
        });
      };
      drawSpeed();
    }
  }

  /* ---------- speech: uses the device's own voices, so it also works offline ---------- */
  var SILENT = "data:audio/wav;base64,UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";
  var keepAlive = null, utterRef = null;
  /* iPhone: the silent switch mutes speech unless the page holds a "playback" audio session.
     A looping silent <audio> element (started inside the tap) and audioSession.type do that. */
  function openPlaybackSession() {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
    try {
      if (!keepAlive) { keepAlive = new Audio(SILENT); keepAlive.loop = true; keepAlive.setAttribute("playsinline", ""); }
      var pr = keepAlive.play(); if (pr && pr.catch) pr.catch(function () {});
    } catch (e) {}
  }
  function closePlaybackSession() { try { if (keepAlive) keepAlive.pause(); } catch (e) {} }
  function spanishVoice() {
    var vs = []; try { vs = window.speechSynthesis.getVoices() || []; } catch (e) {}
    var pref = [/^es[-_](MX|419|US)/i, /^es[-_]/i, /^es/i];
    for (var p = 0; p < pref.length; p++) for (var i = 0; i < vs.length; i++) if (pref[p].test(vs[i].lang)) return vs[i];
    return null;
  }
  function sayStatus(msg) { var el = document.getElementById("sayStatus"); if (el) el.textContent = msg; }
  /* Recorded Spanish clips: one audio.bin holds them all. Each tap cuts out its clip and plays it through an
     <audio> element, which iPhones allow even with the silent switch on. */
  var clipUrl = null, playerEl = null, packBuf = null, packLoading = null, slowBuf = null, slowLoading = null;
  /* One shared, page-level <audio> element, and a "playback" audio session, so iPhones use the loudspeaker
     (not the earpiece) and ignore the silent switch. */
  function setPlaybackSession() { try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {} }
  function getPlayer() {
    if (!playerEl) {
      playerEl = document.createElement("audio");
      playerEl.setAttribute("playsinline", ""); playerEl.setAttribute("webkit-playsinline", "");
      playerEl.preload = "auto"; playerEl.style.display = "none";
      document.body.appendChild(playerEl);
    }
    return playerEl;
  }
  function loadPack() {
    if (packLoading) return packLoading;
    packLoading = fetch("audio.bin").then(function (r) { if (!r.ok) throw new Error("audio"); return r.arrayBuffer(); })
      .then(function (buf) { packBuf = buf; return buf; })
      .catch(function () { packLoading = null; return null; });
    return packLoading;
  }
  /* Slow and Medium use separately recorded slower clips (clearer than stretching the normal recording). */
  function loadSlow() {
    if (slowLoading) return slowLoading;
    slowLoading = fetch("audio_slow.bin").then(function (r) { if (!r.ok) throw new Error("audio"); return r.arrayBuffer(); })
      .then(function (buf) { slowBuf = buf; return buf; })
      .catch(function () { slowLoading = null; return null; });
    return slowLoading;
  }
  function speak(text) {
    var wantSlow = rate < 1 && window.SLOW_MAP && window.SLOW_MAP[text];
    if (wantSlow && !slowBuf) loadSlow(); /* until it arrives, the normal clip is slowed down instead */
    var useSlow = wantSlow && !!slowBuf;
    var entry = useSlow ? window.SLOW_MAP[text] : (window.AUDIO_MAP && window.AUDIO_MAP[text]);
    var buf = useSlow ? slowBuf : packBuf;
    var play = useSlow ? (rate < 0.7 ? 0.8 : 1) : rate;
    if (!entry) return speakWithVoice(text);
    if (!buf) {
      sayStatus("Loading the audio\u2026 tap again in a moment.");
      loadPack().then(function (b) { if (b) sayStatus("Audio is ready. Tap the button again."); else speakWithVoice(text); });
      return;
    }
    try {
      setPlaybackSession();
      try { if (window.speechSynthesis && window.speechSynthesis.speaking) window.speechSynthesis.cancel(); } catch (e) {}
      var el = getPlayer();
      try { el.pause(); } catch (e) {}
      if (clipUrl) { try { URL.revokeObjectURL(clipUrl); } catch (e) {} }
      clipUrl = URL.createObjectURL(new Blob([buf.slice(entry[0], entry[0] + entry[1])], { type: "audio/mpeg" }));
      el.onplaying = function () { sayStatus("Playing\u2026"); };
      el.onended = function () { sayStatus(""); };
      el.onerror = function () { speakWithVoice(text); };
      el.defaultPlaybackRate = play; el.playbackRate = play;
      try { el.preservesPitch = true; el.webkitPreservesPitch = true; } catch (e) {}
      el.onloadedmetadata = function () { el.playbackRate = play; };
      el.src = clipUrl;
      var pr = el.play();
      if (pr && pr.catch) pr.catch(function () { speakWithVoice(text); });
    } catch (e) { speakWithVoice(text); }
  }
  function speakWithVoice(text) {
    var syn = window.speechSynthesis;
    if (!syn) { sayStatus("Audio is not available in this browser."); return; }
    try {
      openPlaybackSession();
      var v = spanishVoice(), u = new SpeechSynthesisUtterance(text);
      u.lang = "es-MX"; u.rate = 0.9 * rate; u.volume = 1;
      if (v) u.voice = v;
      u.onstart = function () { sayStatus("Playing\u2026"); };
      u.onend = function () { sayStatus(""); closePlaybackSession(); };
      u.onerror = function (ev) { sayStatus("Could not play the audio (" + (ev && ev.error ? ev.error : "error") + ")."); closePlaybackSession(); };
      utterRef = u; /* keep a reference so the browser does not discard it mid-speech */
      var go = function () { try { syn.resume(); } catch (e) {} syn.speak(u); };
      if (syn.speaking || syn.pending) { syn.cancel(); setTimeout(go, 80); } else { go(); }
      var hasVoices = (syn.getVoices() || []).length > 0;
      if (hasVoices && !v) sayStatus("No Spanish voice is installed on this device, so it may sound off. Add one in the device's language and speech settings.");
    } catch (e) { sayStatus("Speech is not available in this browser."); closePlaybackSession(); }
  }
  if ("speechSynthesis" in window) { try { window.speechSynthesis.getVoices(); window.speechSynthesis.onvoiceschanged = function () { window.speechSynthesis.getVoices(); }; } catch (e) {} }

  function route() {
    var h = location.hash.replace(/^#\/?/, "").split("/");
    if (h[0] === "sounds") return viewSounds();
    if (h[0] === "c" && cats[+h[1]]) {
      if (h[2] !== undefined) return viewCard(+h[1], +h[2]);
      return viewCat(+h[1]);
    }
    var keepY = fromSearch ? fromSearch.y : 0;
    viewHome(); window.scrollTo(0, keepY);
  }
  document.addEventListener("keydown", function (e) {
    var card = document.getElementById("card");
    if (!card || e.target.closest("button, a, input")) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); card.click(); }
    if (e.key === "ArrowRight") document.getElementById("next").click();
    if (e.key === "ArrowLeft") document.getElementById("prev").click();
  });
  window.addEventListener("hashchange", route);
  applyTheme();
  route();
  setPlaybackSession();
  window.addEventListener("load", function () { loadPack().then(function () { if (rate < 1) loadSlow(); }); });

  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
