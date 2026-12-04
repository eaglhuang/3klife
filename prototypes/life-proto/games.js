(function () {
  'use strict';

  // 店面小玩法：玩法定義在 data/shop-games.json，這裡只負責手感與結算。
  var SAVE_KEY = 'life-proto.save.v1';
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

  var GAMES = { timing: timing, hold: hold, herbs: herbs, sequence: sequence, measure: measure };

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
