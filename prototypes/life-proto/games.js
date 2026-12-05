(function () {
  'use strict';

  // 店面小玩法：玩法定義在 data/shop-games.json，這裡只負責手感與結算。
  var SAVE_KEY = 'life-proto.save.v1';
  var SL = window.ShopLogic;   // 判定純邏輯（shop-logic.js，先於本檔載入）
  var DATA = null, save = { silver: 100, bag: {}, prof: {} };
  var walletEl = null, cleanups = [], current = null;

  function $e(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function rand(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = rand(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function inRange(v, r) { return v >= r[0] && v <= r[1]; }
  function inAny(v, spec) {
    if (typeof spec[0] === 'number') return inRange(v, spec);
    return spec.some(function (r) { return inRange(v, r); });
  }

  // ---------- 存檔（只存本機瀏覽器） ----------
  function hasSave() {
    try { return localStorage.getItem(SAVE_KEY) !== null; } catch (e) { return false; }
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (s && typeof s.silver === 'number') save = s;
    } catch (e) { /* 壞檔或無法讀取就用預設 */ }
  }
  // 回傳是否寫入成功；失敗時結算要退回，不能讓畫面顯示已領卻重開不見
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); return true; } catch (e) { return false; }
  }
  function bagCount() {
    return Object.keys(save.bag).reduce(function (n, k) { return n + save.bag[k]; }, 0);
  }
  function refreshWallet() {
    if (walletEl) walletEl.textContent = '銀兩 ' + save.silver + '｜小背包 ' + bagCount() + ' 件';
  }

  // 結算：依結果 tier 給獎勵，回傳說明文字
  function reward(tier) {
    var g = current.cfg.gain[tier];
    var snap = JSON.stringify(save);
    save.silver += g.silver || 0;
    if (g.item) save.bag[g.item] = (save.bag[g.item] || 0) + 1;
    save.prof[current.id] = (save.prof[current.id] || 0) + (g.prof || 0);
    if (!persist()) {
      save = JSON.parse(snap);
      refreshWallet();
      return '存檔失敗，這回的結果沒有留下（瀏覽器可能不允許存檔）。';
    }
    refreshWallet();
    var parts = [];
    if (g.item) parts.push('得「' + g.item + '」放進小背包');
    if (g.silver) parts.push('銀兩 +' + g.silver);
    if (g.prof) parts.push('熟練度 +' + g.prof);
    return g.msg + '（' + parts.join('，') + '）';
  }

  // 計時／清理：店面關閉或重玩時呼叫
  function later(fn, ms) {
    var t = setTimeout(fn, ms);
    cleanups.push(function () { clearTimeout(t); });
    return t;
  }
  function onStop(fn) { cleanups.push(fn); }
  function stop() {
    while (cleanups.length) { try { cleanups.pop()(); } catch (e) { /* 忽略 */ } }
  }

  // 共用框架：提示、遊戲區、結果、再玩一次
  function frame(body, cfg, game) {
    var hint = $e('div', 'hint', cfg.help);
    var box = $e('div', 'gbox');
    var res = $e('div', 'res', '');
    var again = $e('button', 'btn', '再玩一次');
    again.style.display = 'none';
    again.addEventListener('click', function () { stop(); body.innerHTML = ''; game(body, cfg); });
    body.appendChild(hint); body.appendChild(box); body.appendChild(res); body.appendChild(again);
    return {
      box: box,
      res: res,
      finish: function (tier) {
        res.textContent = reward(tier);
        again.style.display = '';
      },
      cancel: function (msg) {     // 中途被打斷（例如觸控取消）：不給獎勵
        res.textContent = msg;
        again.style.display = '';
      }
    };
  }

  // ---------- 玩法：鍛造（計時敲擊） ----------
  function timing(body, cfg) {
    var f = frame(body, cfg, timing);
    var gauge = $e('div', 'gauge');
    var zOk = $e('div', 'zone'); zOk.style.left = cfg.ok[0] + '%'; zOk.style.width = (cfg.ok[1] - cfg.ok[0]) + '%';
    var zGood = $e('div', 'zone good'); zGood.style.left = cfg.good[0] + '%'; zGood.style.width = (cfg.good[1] - cfg.good[0]) + '%';
    var mark = $e('div', 'mark');
    gauge.appendChild(zOk); gauge.appendChild(zGood); gauge.appendChild(mark);
    var btn = $e('button', 'btn', '敲下去');
    f.box.appendChild(gauge); f.box.appendChild(btn);

    var pos = 0, start = null, raf = null, running = true;
    function loop(ts) {
      if (!running) return;
      if (start === null) start = ts;
      var t = ((ts - start) % 1600) / 1600;           // 1.6 秒來回一趟
      pos = (t < 0.5 ? t * 2 : (1 - t) * 2) * 100;
      mark.style.left = pos + '%';
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);
    onStop(function () { running = false; cancelAnimationFrame(raf); });
    btn.addEventListener('click', function () {
      if (!running) return;
      running = false; cancelAnimationFrame(raf); btn.disabled = true;
      var tier = inRange(pos, cfg.good) ? 'good' : (inAny(pos, cfg.ok) ? 'ok' : 'bad');
      f.finish(tier);
    });
  }

  // ---------- 玩法：打酒（按住注入，鬆手定量） ----------
  function hold(body, cfg) {
    var f = frame(body, cfg, hold);
    var gauge = $e('div', 'gauge');
    var fill = $e('div', 'fillbar');
    var zGood = $e('div', 'zone good'); zGood.style.left = cfg.good[0] + '%'; zGood.style.width = (cfg.good[1] - cfg.good[0]) + '%';
    gauge.appendChild(zGood); gauge.appendChild(fill);
    var btn = $e('button', 'btn', '按住打酒');
    btn.style.touchAction = 'none';
    f.box.appendChild(gauge); f.box.appendChild(btn);

    var v = 0, t0 = 0, holding = false, raf = null, done = false;
    function tick(ts) {
      if (!holding) return;
      v = Math.min(110, (ts - t0) / 2400 * 110);   // 約 2.4 秒注滿，超過 100 就溢出
      fill.style.width = Math.min(v, 100) + '%';
      raf = requestAnimationFrame(tick);
    }
    function down(e) {
      if (holding || done) return;
      holding = true; t0 = performance.now();
      if (e && e.pointerId != null && btn.setPointerCapture) btn.setPointerCapture(e.pointerId);
      raf = requestAnimationFrame(tick);
    }
    function up() {
      if (!holding) return;
      holding = false; cancelAnimationFrame(raf); done = true;
      btn.disabled = true;
      var tier = v > 100 ? 'bad' : (inRange(v, cfg.good) ? 'good' : (inAny(v, cfg.ok) ? 'ok' : 'bad'));
      f.finish(tier);
    }
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    // 手指或滑鼠離開按鈕不結算；有 pointer capture 時仍由 pointerup 收尾
    btn.addEventListener('pointercancel', function () {   // 觸控被系統接走：算中斷，不給酒
      if (!holding) return;
      holding = false; cancelAnimationFrame(raf); done = true;
      btn.disabled = true;
      f.cancel('打酒被打斷，這回沒有酒。');
    });
    onStop(function () { holding = false; cancelAnimationFrame(raf); });
  }

  // ---------- 玩法：藥鋪（依藥性標籤點出三味藥） ----------
  function herbs(body, cfg) {
    var f = frame(body, cfg, herbs);
    var pool = shuffle(DATA.herbs.slice()).slice(0, 6);
    var want = shuffle(pool.slice()).slice(0, 3);
    var rx = $e('div', 'rx', '方子：' + shuffle(want.map(function (h) { return h.tag; })).join('、'));
    var grid = $e('div', 'tiles');
    var got = 0, wrong = 0, locked = false;
    shuffle(pool.slice()).forEach(function (h) {
      var b = $e('button', 'tile');
      b.appendChild($e('span', 'tn', h.name));
      b.appendChild($e('span', 'tt', h.tag));
      b.addEventListener('click', function () {
        if (locked || b.disabled) return;
        b.disabled = true;
        if (want.indexOf(h) >= 0) { got++; b.classList.add('ok'); } else { wrong++; b.classList.add('bad'); }
        if (got === 3 || wrong >= 3) {
          locked = true;
          var tier = (got === 3 && wrong === 0) ? 'good' : (got >= 2 ? 'ok' : 'bad');
          f.finish(tier);
        }
      });
      grid.appendChild(b);
    });
    f.box.appendChild(rx); f.box.appendChild(grid);
  }

  // ---------- 玩法：布莊（記顏色順序，照樣子點回去） ----------
  function sequence(body, cfg) {
    var f = frame(body, cfg, sequence);
    var seq = [];
    for (var i = 0; i < cfg.length; i++) seq.push(rand(cfg.colors.length));
    var row = $e('div', 'threads');
    var status = $e('div', 'status', '看絲線亮的順序');
    var btns = cfg.colors.map(function (c, idx) {
      var b = $e('button', 'thread t' + idx, c);
      row.appendChild(b);
      return b;
    });
    f.box.appendChild(row); f.box.appendChild(status);

    var phase = 'show', k = 0;
    function flash(idx, cb) {
      btns[idx].classList.add('lit');
      later(function () { btns[idx].classList.remove('lit'); cb(); }, 480);
    }
    function showStep(n) {
      if (n >= seq.length) {
        later(function () { phase = 'input'; status.textContent = '輪到你了'; }, 400);
        return;
      }
      later(function () { flash(seq[n], function () { showStep(n + 1); }); }, 300);
    }
    btns.forEach(function (b, idx) {
      b.addEventListener('click', function () {
        if (phase !== 'input') return;
        flash(idx, function () {});
        if (idx === seq[k]) {
          k++;
          if (k === seq.length) { phase = 'done'; status.textContent = '全對'; f.finish(k === seq.length ? 'good' : 'bad'); }
        } else {
          phase = 'done';
          status.textContent = '差了一根線';
          var tier = k === seq.length ? 'good' : (k >= seq.length - 1 ? 'ok' : 'bad');
          f.finish(tier);
        }
      });
    });
    onStop(function () { phase = 'done'; });
    showStep(0);
  }

  // ---------- 玩法：木工（記墨線，拖鋸尺對齊後下鋸） ----------
  function measure(body, cfg) {
    var f = frame(body, cfg, measure);
    var target = cfg.range[0] + rand(cfg.range[1] - cfg.range[0] + 1);
    var board = $e('div', 'board');
    var ink = $e('div', 'ink');
    ink.style.left = target + '%';
    board.appendChild(ink);
    var slider = document.createElement('input');
    slider.type = 'range'; slider.min = 0; slider.max = 100; slider.step = 1; slider.value = 0;
    slider.className = 'ruler';
    var btn = $e('button', 'btn', '下鋸');
    f.box.appendChild(board); f.box.appendChild(slider); f.box.appendChild(btn);
    later(function () { ink.classList.add('gone'); }, 1500);
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      btn.disabled = true; slider.disabled = true;
      var d = Math.abs(Number(slider.value) - target);
      f.finish(d <= 3 ? 'good' : (d <= 8 ? 'ok' : 'bad'));
    });
  }

  // 結果旁邊補一行說明（例如揭曉答案），放在框架結果之前
  function reveal(f, text) { f.box.appendChild($e('div', 'hint', text)); }
  function lockAll(list) { list.forEach(function (b) { b.disabled = true; }); }

  // ---------- 玩法：客棧配房（每位客人要一種房況，點一間有該特徵的空房） ----------
  function match(body, cfg) {
    var f = frame(body, cfg, match);
    var deal = SL.innDeal(cfg.rooms, cfg.rounds, cfg.boardSize, Math.random);
    var k = 0, correct = 0, wrong = 0, done = false;
    var need = $e('div', 'rx', '');
    var grid = $e('div', 'tiles');
    var tiles = [];
    function showNeed() {
      need.textContent = '客人要：「' + deal.needs[k] + '」的房（' + (k + 1) + '／' + cfg.rounds + '）';
    }
    function end() { done = true; lockAll(tiles); f.finish(SL.innTier(correct, cfg.rounds, wrong)); }
    deal.board.forEach(function (room) {
      var b = $e('button', 'tile');
      b.appendChild($e('span', 'tn', room.name));
      b.appendChild($e('span', 'tt', room.tags.join('・')));
      b.addEventListener('click', function () {
        if (done || b.disabled) return;
        if (SL.innHas(room, deal.needs[k])) {
          correct++; k++; b.disabled = true; b.classList.add('ok');   // 住進去就不能再給別人
          if (k >= cfg.rounds) return end();
          showNeed();
        } else {
          wrong++; b.classList.add('bad');
          if (wrong >= 3) end();
        }
      });
      tiles.push(b);
      grid.appendChild(b);
    });
    showNeed();
    f.box.appendChild(need); f.box.appendChild(grid);
  }

  // ---------- 玩法：戲樓接鑼鼓（燈亮那一拍按「敲」，依誤差記分） ----------
  function rhythm(body, cfg) {
    var f = frame(body, cfg, rhythm);
    var lamps = $e('div', 'lamps');
    var lampEls = cfg.beats.map(function () { var s = $e('span', 'lamp'); lamps.appendChild(s); return s; });
    var btn = $e('button', 'btn', '敲');
    f.box.appendChild(lamps); f.box.appendChild(btn);
    var taps = [], done = false, t0 = performance.now();
    function finish() {
      if (done) return;
      done = true; btn.disabled = true;
      var score = SL.rhythmScore(cfg.beats, taps, cfg.win);
      reveal(f, '準 ' + score.perfect + '　跟上 ' + score.ok + '　漏 ' + score.miss);
      f.finish(SL.rhythmTier(score, cfg.thr));
    }
    cfg.beats.forEach(function (ms, i) { later(function () { lampEls[i].classList.add('on'); }, ms); });
    later(finish, cfg.beats[cfg.beats.length - 1] + cfg.win.ok + 150);
    btn.addEventListener('click', function () {
      if (done) return;
      taps.push(performance.now() - t0);
      btn.classList.add('press');
      later(function () { btn.classList.remove('press'); }, 90);
    });
  }

  // ---------- 玩法：茶樓斟茶（每點一下加一段水量，水位落進綠區收壺；溢出就失敗） ----------
  function pour(body, cfg) {
    var f = frame(body, cfg, pour);
    var gauge = $e('div', 'gauge');
    var zOk = $e('div', 'zone'); zOk.style.left = cfg.ok[0] + '%'; zOk.style.width = (cfg.ok[1] - cfg.ok[0]) + '%';
    var zGood = $e('div', 'zone good'); zGood.style.left = cfg.good[0] + '%'; zGood.style.width = (cfg.good[1] - cfg.good[0]) + '%';
    var fill = $e('div', 'fillbar');
    gauge.appendChild(fill); gauge.appendChild(zOk); gauge.appendChild(zGood);   // 水在底層，綠區半透明疊在水上，才看得出水位落點
    var lv = $e('div', 'status', '水位 0');
    var pourBtn = $e('button', 'btn', '傾壺');
    var stopBtn = $e('button', 'btn', '收壺');
    var level = 0, done = false;
    function draw() {
      fill.style.width = Math.min(level, 100) + '%';
      fill.classList.toggle('over', level > cfg.cap);   // 已溢出：水條變紅
      lv.textContent = '水位 ' + Math.round(level) + (level > cfg.cap ? '（溢出）' : '');
    }
    function end(tier) { done = true; pourBtn.disabled = true; stopBtn.disabled = true; f.finish(tier); }
    pourBtn.addEventListener('click', function () {
      if (done) return;
      level = SL.pourAdd(level, SL.pourAmount(cfg, Math.random));
      draw();
      if (level > cfg.cap) end('bad');   // 溢出
    });
    stopBtn.addEventListener('click', function () {
      if (done) return;
      end(SL.pourTier(level, cfg));
    });
    f.box.appendChild(gauge); f.box.appendChild(lv); f.box.appendChild(pourBtn); f.box.appendChild(stopBtn);
    draw();
  }

  // ---------- 玩法：飾品鋪串珠（珠子依序流過穿針區，只收指定顏色） ----------
  function catchBeads(body, cfg) {
    var f = frame(body, cfg, catchBeads);
    var track = $e('div', 'track');
    var zone = $e('div', 'zone good');
    zone.style.left = cfg.zone[0] * 100 + '%'; zone.style.width = (cfg.zone[1] - cfg.zone[0]) * 100 + '%';
    track.appendChild(zone);
    var status = $e('div', 'status', '收「' + cfg.target + '」珠，共 ' + cfg.targets + ' 顆');
    var plan = SL.beadPlan(null, cfg.target, cfg.total, cfg.targets, cfg.colors, Math.random);
    var beads = plan.map(function (color, i) {
      var el = $e('span', 'bead', color);
      el.style.background = cfg.palette[color] || '#999';
      track.appendChild(el);
      return { color: color, startMs: i * cfg.interval, el: el, used: false, pos: -1 };
    });
    f.box.appendChild(track); f.box.appendChild(status);
    var caught = 0, misses = 0, done = false, t0 = performance.now(), raf = null;
    var endMs = (cfg.total - 1) * cfg.interval + cfg.travel;
    function place(now) {
      beads.forEach(function (b) {
        var pos = SL.beadPos(b.startMs, now, cfg.travel);
        b.pos = pos;
        b.el.style.left = Math.max(0, Math.min(1, pos)) * 100 + '%';
        b.el.style.opacity = (pos < 0 || pos > 1 || b.used) ? '0' : '1';
      });
    }
    function end() {
      done = true; cancelAnimationFrame(raf);
      f.finish(SL.catchTier(caught, cfg.targets, misses));
    }
    function tick(ts) {
      if (done) return;
      var now = ts - t0;
      place(now);
      if (now >= endMs) return end();
      raf = requestAnimationFrame(tick);
    }
    track.addEventListener('click', function () {
      if (done) return;
      var pick = null, best = Infinity;
      beads.forEach(function (b) {
        if (b.used || !SL.beadInZone(b.pos, cfg.zone)) return;
        var d = Math.abs(b.pos - (cfg.zone[0] + cfg.zone[1]) / 2);
        if (d < best) { best = d; pick = b; }
      });
      if (!pick) return;                  // 沒對到穿針區，不算錯
      pick.used = true;
      if (pick.color === cfg.target) caught++; else misses++;
      pick.el.classList.add(pick.color === cfg.target ? 'ok' : 'bad');
    });
    onStop(function () { done = true; cancelAnimationFrame(raf); });
    raf = requestAnimationFrame(tick);
  }

  // ---------- 玩法：商行議價（價碼往下掉，趁貼著客人上限時成交） ----------
  function haggle(body, cfg) {
    var f = frame(body, cfg, haggle);
    var budget = SL.budgetDraw(cfg, Math.random);
    var price = cfg.start, done = false, raf = null;
    var label = $e('div', 'rx', '');
    var bar = $e('div', 'fillbar');
    var btn = $e('button', 'btn', '成交');
    var gauge = $e('div', 'gauge'); gauge.appendChild(bar);
    f.box.appendChild(label); f.box.appendChild(gauge); f.box.appendChild(btn);
    var t0 = performance.now();
    function show() {
      label.textContent = '現在開價 ' + Math.round(price) + ' 兩';
      bar.style.width = Math.max(0, Math.min(100, price / cfg.start * 100)) + '%';
    }
    function end() {
      if (done) return;
      done = true; cancelAnimationFrame(raf); btn.disabled = true;
      reveal(f, '客人心裡的上限大約是 ' + Math.round(budget) + ' 兩' + (price > budget ? '，開價太高，客人走了。' : '。'));
      f.finish(SL.haggleTier(price, budget, cfg.thr));
    }
    function tick() {
      if (done) return;
      price = SL.dutchPrice((performance.now() - t0) / 1000, cfg);
      show();
      if (price <= cfg.floor) return end();   // 價到底了，照底價成交
      raf = requestAnimationFrame(tick);
    }
    btn.addEventListener('click', end);
    onStop(function () { done = true; cancelAnimationFrame(raf); });
    show();
    raf = requestAnimationFrame(tick);
  }

  // ---------- 玩法：錢莊對帳（幾列帳，有一列合計錯了，點出來；點錯一次還能再點） ----------
  function audit(body, cfg) {
    var f = frame(body, cfg, audit);
    var deal = SL.ledgerDeal(cfg.rows, cfg.items, cfg.delta, Math.random);
    var grid = $e('div', 'tiles');
    var picks = 0, done = false, tiles = [];
    deal.rows.forEach(function (row, i) {
      var b = $e('button', 'tile');
      b.appendChild($e('span', 'tn', '第 ' + (i + 1) + ' 列'));
      b.appendChild($e('span', 'tt', row.items.join(' + ') + ' = ' + row.total));
      b.addEventListener('click', function () {
        if (done || b.disabled) return;
        picks++;
        if (i === deal.wrongIdx) {
          done = true; lockAll(tiles); b.classList.add('ok');
          f.finish(SL.ledgerTier(true, picks));
        } else {
          b.disabled = true; b.classList.add('bad');
          if (picks >= 2) { done = true; lockAll(tiles); f.finish(SL.ledgerTier(false, picks)); }
        }
      });
      tiles.push(b);
      grid.appendChild(b);
    });
    f.box.appendChild(grid);
  }

  // ---------- 玩法：雜貨鋪打包（背籃有重量上限，裝值越接近最多越好） ----------
  function pack(body, cfg) {
    var f = frame(body, cfg, pack);
    var best = SL.bestValue(cfg.items, cfg.cap);
    var chosen = [], done = false;
    var info = $e('div', 'status', '');
    var grid = $e('div', 'tiles');
    var tiles = [];
    function update() {
      var s = SL.packSum(chosen, cfg.items, cfg.cap);
      info.textContent = '籃子 ' + s.weight + ' ／ ' + cfg.cap + '，總值 ' + s.value;
    }
    cfg.items.forEach(function (it, i) {
      var b = $e('button', 'tile');
      b.appendChild($e('span', 'tn', it.name));
      b.appendChild($e('span', 'tt', '重 ' + it.w + '・值 ' + it.v));
      b.addEventListener('click', function () {
        if (done) return;
        var at = chosen.indexOf(i);
        if (at >= 0) {
          chosen.splice(at, 1); b.classList.remove('ok');
        } else {
          var trial = chosen.concat([i]);
          if (SL.packSum(trial, cfg.items, cfg.cap).over) { info.textContent = '籃子放不下了，先拿出一樣。'; return; }
          chosen = trial; b.classList.add('ok');
        }
        update();
      });
      tiles.push(b);
      grid.appendChild(b);
    });
    var doneBtn = $e('button', 'btn', '裝好了');
    doneBtn.addEventListener('click', function () {
      if (done) return;
      done = true; lockAll(tiles); doneBtn.disabled = true;
      var s = SL.packSum(chosen, cfg.items, cfg.cap);
      reveal(f, '這籃最多能裝到值 ' + best + '。');
      f.finish(SL.packTier(s.value, best, cfg.thr));
    });
    update();
    f.box.appendChild(grid); f.box.appendChild(info); f.box.appendChild(doneBtn);
  }

  // ---------- 玩法：醫館問診（最多問幾個症狀，再從四種病症選一個） ----------
  function diagnose(body, cfg) {
    var f = frame(body, cfg, diagnose);
    var names = Object.keys(cfg.conditions);
    var truth = names[Math.floor(Math.random() * names.length)];
    var all = [];
    names.forEach(function (n) { cfg.conditions[n].forEach(function (s) { if (all.indexOf(s) < 0) all.push(s); }); });
    var asked = 0, done = false;
    var log = $e('div', 'status', '');
    var symGrid = $e('div', 'tiles');
    var dxGrid = $e('div', 'tiles');
    var dxTiles = [];
    function refresh() { log.textContent = '還可以問 ' + (cfg.maxAsk - asked) + ' 次'; }
    SL.shuffled(all, Math.random).forEach(function (s) {
      var b = $e('button', 'tile');
      b.appendChild($e('span', 'tn', s));
      b.appendChild($e('span', 'tt', '問'));
      b.addEventListener('click', function () {
        if (done || b.disabled || asked >= cfg.maxAsk) return;
        asked++; b.disabled = true;
        var yes = SL.hasSymptom(cfg.conditions, truth, s);
        b.querySelector('.tt').textContent = yes ? '有' : '沒有';
        b.classList.add(yes ? 'ok' : 'bad');
        refresh();
      });
      symGrid.appendChild(b);
    });
    names.forEach(function (n) {
      var b = $e('button', 'tile');
      b.appendChild($e('span', 'tn', n));
      b.addEventListener('click', function () {
        if (done) return;
        done = true; lockAll(dxTiles);
        reveal(f, '這位病人是「' + truth + '」。');
        f.finish(SL.diagTier(n === truth, asked));
      });
      dxTiles.push(b);
      dxGrid.appendChild(b);
    });
    refresh();
    f.box.appendChild(log); f.box.appendChild(symGrid);
    f.box.appendChild($e('div', 'status', '下診斷：'));
    f.box.appendChild(dxGrid);
  }

  // ---------- 玩法：胭脂鋪點妝（樣妝的一點只亮一下，淡去後在臉上點回去） ----------
  // 臉部線稿（純 SVG，座標 0–100 對應臉框百分比；pointer-events 關閉，點擊仍由臉框接收）
  var FACE_SVG =
    '<svg class="face-art" viewBox="0 0 100 100" aria-hidden="true">' +
    '<path d="M10,54 C8,22 26,8 50,8 C74,8 92,22 90,54 L84,40 C76,26 62,22 50,22 C38,22 24,26 16,40 Z" fill="#2b1d18"/>' +
    '<circle cx="30" cy="57" r="5" fill="#f08a8a" opacity=".35"/>' +
    '<circle cx="70" cy="57" r="5" fill="#f08a8a" opacity=".35"/>' +
    '<path d="M28,37 Q36,31 44,35" fill="none" stroke="#4a2c22" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M56,35 Q64,31 72,37" fill="none" stroke="#4a2c22" stroke-width="2" stroke-linecap="round"/>' +
    '<ellipse cx="36" cy="43" rx="6.5" ry="3.4" fill="#fff8f0" stroke="#4a2c22" stroke-width="1.1"/>' +
    '<ellipse cx="64" cy="43" rx="6.5" ry="3.4" fill="#fff8f0" stroke="#4a2c22" stroke-width="1.1"/>' +
    '<circle cx="36" cy="43" r="2.3" fill="#3a2418"/>' +
    '<circle cx="64" cy="43" r="2.3" fill="#3a2418"/>' +
    '<circle cx="36.8" cy="42.2" r=".7" fill="#fff"/>' +
    '<circle cx="64.8" cy="42.2" r=".7" fill="#fff"/>' +
    '<path d="M50,47 Q47,54 50,56 Q52,57 54,56" fill="none" stroke="#a9735f" stroke-width="1.3" stroke-linecap="round"/>' +
    '<path d="M41,66 Q45,62 50,64 Q55,62 59,66 Q50,68 41,66 Z" fill="#c0475f"/>' +
    '<path d="M41,66 Q50,68 59,66 Q56,73 50,73 Q44,73 41,66 Z" fill="#d25e74"/>' +
    '</svg>';

  function dot(body, cfg) {
    var f = frame(body, cfg, dot);
    var target = SL.dotDraw(cfg, Math.random);
    var face = $e('div', 'face');
    face.insertAdjacentHTML('afterbegin', FACE_SVG);
    var sample = $e('span', 'dot');
    sample.style.left = target.x + '%'; sample.style.top = target.y + '%';
    face.appendChild(sample);
    var ready = false, done = false;
    var status = $e('div', 'status', '記住樣妝上的一點…');
    face.addEventListener('click', function (e) {
      if (done || !ready) return;
      var r = face.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width * 100, y = (e.clientY - r.top) / r.height * 100;
      var mark = $e('span', 'dot mine');
      mark.style.left = x + '%'; mark.style.top = y + '%';
      face.appendChild(mark);
      done = true;
      reveal(f, '樣妝點在 (' + Math.round(target.x) + '%, ' + Math.round(target.y) + '%)。');
      f.finish(SL.dotTier(x, y, target, cfg.thr));
    });
    later(function () {
      sample.classList.add('gone'); ready = true; status.textContent = '淡去了，在臉上點回去';
    }, cfg.showMs);
    f.box.appendChild(face); f.box.appendChild(status);
  }

  // ---------- 玩法：書坊排書（兩兩對調，把卷一到卷四排回順序） ----------
  function reorder(body, cfg) {
    var f = frame(body, cfg, reorder);
    var order = SL.bookDeal(cfg.volumes.length, Math.random);   // order[位置] = 卷的索引
    var sel = -1, swaps = 0, done = false;
    var status = $e('div', 'status', '');
    var shelf = $e('div', 'threads');
    var btns = cfg.volumes.map(function (_, i) {
      var b = $e('button', 'thread t' + i, '');
      b.addEventListener('click', function () {
        if (done) return;
        if (sel < 0) { sel = i; render(); return; }
        if (sel === i) { sel = -1; render(); return; }
        order = SL.swapped(order, sel, i); sel = -1; swaps++;
        render();
        if (SL.isSorted(order)) return finishBook(true);
        if (swaps >= cfg.thr.max) return finishBook(false);
      });
      shelf.appendChild(b);
      return b;
    });
    function render() {
      btns.forEach(function (b, pos) {
        b.textContent = cfg.volumes[order[pos]];
        b.classList.toggle('on', pos === sel);
      });
      status.textContent = '已對調 ' + swaps + ' 次' + (sel >= 0 ? '，再點另一本對調' : '');
    }
    function finishBook(sorted) {
      done = true; btns.forEach(function (b) { b.disabled = true; });
      f.finish(SL.bookTier(sorted, swaps, cfg.thr));
    }
    f.box.appendChild(shelf); f.box.appendChild(status);
    render();
  }

  // ---------- 玩法：馬市相馬（數值先隱藏，最多看兩項，再買一匹） ----------
  function inspect(body, cfg) {
    var f = frame(body, cfg, inspect);
    var horses = cfg.names.map(function (name) {
      var st = {};
      cfg.stats.forEach(function (s) {
        st[s] = cfg.statRange[0] + Math.floor(Math.random() * (cfg.statRange[1] - cfg.statRange[0] + 1));
      });
      return { name: name, stats: st };
    });
    var reveals = 0, done = false;
    var left = $e('div', 'status', '');
    var list = $e('div', 'bag');
    var buyBtns = [], statBtns = [];
    function refresh() {
      left.textContent = '還可以看 ' + (cfg.revealMax - reveals) + ' 項';
      if (reveals >= cfg.revealMax) statBtns.forEach(function (b) { if (!b.classList.contains('ok')) b.disabled = true; });
    }
    horses.forEach(function (h, i) {
      var row = $e('div', 'brow', h.name + '：');
      cfg.stats.forEach(function (s) {
        var b = $e('button', 'tile', s + ' ？');
        b.addEventListener('click', function () {
          if (done || b.disabled || reveals >= cfg.revealMax) return;
          reveals++; b.textContent = s + ' ' + h.stats[s]; b.disabled = true; b.classList.add('ok');
          refresh();
        });
        statBtns.push(b);
        row.appendChild(b);
      });
      var buy = $e('button', 'btn', '買下');
      buy.addEventListener('click', function () {
        if (done) return;
        done = true; buyBtns.forEach(function (x) { x.disabled = true; });
        var best = horses.reduce(function (a, c) { return SL.horseValue(c, cfg.weights) > SL.horseValue(a, cfg.weights) ? c : a; }, horses[0]);
        reveal(f, '整體最好的是「' + best.name + '」。');
        f.finish(SL.horseTier(i, horses, cfg.weights));
      });
      buyBtns.push(buy);
      row.appendChild(buy);
      list.appendChild(row);
    });
    refresh();
    f.box.appendChild(list); f.box.appendChild(left);
  }

  var GAMES = {
    timing: timing, hold: hold, herbs: herbs, sequence: sequence, measure: measure,
    match: match, rhythm: rhythm, pour: pour, catch: catchBeads, haggle: haggle, audit: audit,
    pack: pack, diagnose: diagnose, dot: dot, reorder: reorder, inspect: inspect
  };

  // ---------- 對外介面 ----------
  window.LifeGames = {
    setup: function (data, wallet) {
      DATA = data;
      walletEl = wallet;
      load();
      if (!hasSave()) save.silver = data.start.silver;
      refreshWallet();
    },
    has: function (shopId) { return !!(DATA && DATA.shops[shopId]); },
    config: function (shopId) {
      var c = DATA && DATA.shops[shopId];
      return c ? Object.assign({ id: shopId }, c) : null;
    },
    open: function (cfg, body) {
      stop();
      current = { id: cfg.id, cfg: cfg };
      body.innerHTML = '';
      GAMES[cfg.game](body, cfg);
    },
    stop: stop,
    renderBag: function (body) {
      stop();
      body.innerHTML = '';
      var keys = Object.keys(save.bag);
      var list = $e('div', 'bag');
      if (!keys.length) list.appendChild($e('div', 'hint', '背包還是空的，去店裡玩一玩。'));
      keys.forEach(function (k) { list.appendChild($e('div', 'brow', k + ' × ' + save.bag[k])); });
      body.appendChild(list);
      body.appendChild($e('div', 'hint', '銀兩 ' + save.silver));
      var profs = Object.keys(save.prof);
      profs.forEach(function (id) {
        var c = DATA.shops[id];
        if (c) body.appendChild($e('div', 'brow', c.title + '熟練度 ' + save.prof[id]));
      });
    }
  };
})();
