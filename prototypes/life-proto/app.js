(function () {
  'use strict';

  var MAP_W = 1200, MAP_H = 449;           // 街景座標（與 data/shops.json 的 mapSize 一致）
  var SMITH = { name: '鍛造鋪', good: [42, 58], ok: [30, 70] };

  var $ = function (id) { return document.getElementById(id); };
  var vp = $('vp'), stage = $('stage'), shopsEl = $('shops'), charsEl = $('chars'), labelsEl = $('labels'), rosterEl = $('roster');
  var state = { period: 'day', zoom: 1, ox: 0, oy: 0, cw: 0, ch: 0, drag: null, moved: false, mini: null };
  var shops = [], chars = [], walkPoints = [];
  var glideT = null;

  // ---------- 資料載入 ----------
  Promise.all([
    fetch('data/shops.json').then(function (r) { return r.json(); }),
    fetch('data/characters.json').then(function (r) { return r.json(); })
  ]).then(function (res) {
    shops = res[0].shops;
    walkPoints = res[0].walkPoints;
    buildShops();
    buildChars(res[1].characters);
    buildRoster();
    setPeriod(state.period);
    bindUi();
    layout(true);
    tick();
  }).catch(function (e) {
    vp.innerHTML = '<p style="padding:16px">資料載入失敗，請用網頁伺服器開啟。</p>';
    console.error(e);
  });

  // ---------- 建立店面 ----------
  function buildShops() {
    shops.forEach(function (s) {
      var b = s.box, btn = document.createElement('button');
      btn.className = 'shop';
      btn.style.left = (b[0] / MAP_W * 100) + '%';
      btn.style.top = (b[1] / MAP_H * 100) + '%';
      btn.style.width = ((b[2] - b[0]) / MAP_W * 100) + '%';
      btn.style.height = ((b[3] - b[1]) / MAP_H * 100) + '%';
      btn.setAttribute('aria-label', s.name);
      btn.addEventListener('click', function () {
        if (state.moved) return;
        openShop(s);
      });
      shopsEl.appendChild(btn);

      // 店名牌放在獨立層，蓋在角色之上
      var lbl = document.createElement('span');
      lbl.className = 'slbl' + (s.skill ? ' has-skill' : '');
      lbl.textContent = s.name;
      lbl.style.left = ((b[0] + b[2]) / 2 / MAP_W * 100) + '%';
      lbl.style.top = ((b[1] + 3) / MAP_H * 100) + '%';   // 店名牌貼屋頂，不壓角色臉
      labelsEl.appendChild(lbl);

      s._door = [(b[0] + b[2]) / 2, b[3] + 12];   // 店前石板路
    });
  }

  // ---------- 建立武將 ----------
  function buildChars(list) {
    chars = list.map(function (c, i) {
      var home = findShop(c.home) || shops[0];
      var el = document.createElement('div');
      el.className = 'char' + (c.gender === 'f' ? ' f' : '');
      var tok = document.createElement('div');
      tok.className = 'tok idle';
      var img = document.createElement('img');
      img.src = c.head;
      img.alt = c.name;
      tok.appendChild(img);
      var nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = c.name;
      var talk = document.createElement('div');
      talk.className = 'say';
      el.appendChild(tok);
      el.appendChild(nm);
      el.appendChild(talk);
      tok.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (state.moved) return;
        say(ch, c.lines[state.period] || '');
      });
      charsEl.appendChild(el);
      var start = home._door || [600, 240];
      var pace = c.pace || { speed: 20, pause: 0.4 };
      var ch = { data: c, el: el, tok: tok, talk: talk, x: start[0], y: start[1], path: [], target: null, wait: 1 + i * 0.7, speed: pace.speed, pause: pace.pause, hold: 0, flip: false, moving: undefined, talkT: null };
      return ch;
    });
    chars.forEach(function (ch) { ch.target = findShop(ch.data.home); });
  }

  // 找人列：點頭像，鏡頭移過去
  function buildRoster() {
    chars.forEach(function (ch) {
      var b = document.createElement('button');
      b.className = 'ro' + (ch.data.gender === 'f' ? ' f' : '');
      b.setAttribute('aria-label', ch.data.name);
      var img = document.createElement('img');
      img.src = ch.data.head;
      img.alt = '';
      var nm = document.createElement('span');
      nm.textContent = ch.data.name;
      b.appendChild(img);
      b.appendChild(nm);
      b.addEventListener('click', function () { focusChar(ch); });
      rosterEl.appendChild(b);
    });
  }

  function focusChar(ch) {
    stage.classList.add('glide');
    centerOn(ch.x, ch.y);
    clearTimeout(glideT);
    glideT = setTimeout(function () { stage.classList.remove('glide'); }, 480);
  }

  function findShop(id) {
    for (var i = 0; i < shops.length; i++) if (shops[i].id === id) return shops[i];
    return null;
  }

  // ---------- 移動 ----------
  function nearestWalk(x, y) {
    var best = walkPoints[0], bd = 1e9;
    walkPoints.forEach(function (p) {
      var d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
      if (d < bd) { bd = d; best = p; }
    });
    return best;
  }

  function planTo(ch, shop) {
    var door = shop._door;
    var a = nearestWalk(ch.x, ch.y), b = nearestWalk(door[0], door[1]);
    var path = [];
    if (a !== b) path.push(a, b);
    else path.push(a);
    path.push(door);
    ch.path = path.map(function (p) { return { x: p[0], y: p[1] }; });
  }

  var lastT = null;
  function tick(now) {
    now = now || performance.now();
    var dt = lastT === null ? 0 : Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    chars.forEach(function (ch) { step(ch, dt); });
    requestAnimationFrame(tick);
  }

  function step(ch, dt) {
    if (ch.hold > 0) {                       // 走到半路停下看看四周
      ch.hold -= dt;
      setMoving(ch, false);
      place(ch);
      return;
    }
    if (ch.wait > 0) {
      ch.wait -= dt;
      setMoving(ch, false);
      if (ch.wait <= 0) pickNext(ch);
      return;
    }
    if (ch.path.length === 0) { setMoving(ch, false); return; }
    var p = ch.path[0];
    var dx = p.x - ch.x, dy = p.y - ch.y, d = Math.sqrt(dx * dx + dy * dy);
    var move = ch.speed * dt;
    if (d <= move) {
      ch.x = p.x; ch.y = p.y;
      ch.path.shift();
      if (ch.path.length === 0) {
        ch.wait = 4 + Math.random() * 5;   // 停在店前一陣子
        if (Math.random() < 0.6) mumble(ch); // 停下時偶爾冒一句
        setMoving(ch, false);
      } else if (Math.random() < ch.pause) {
        ch.hold = 1.2 + Math.random() * 2.2; // 依個性偶爾在半路停下
        setMoving(ch, false);
      }
    } else {
      ch.x += dx / d * move; ch.y += dy / d * move;
      setMoving(ch, true);
      if (Math.abs(dx) > 0.5) {
        var f = dx < 0;
        if (f !== ch.flip) { ch.flip = f; ch.el.classList.toggle('flip', f); }
      }
    }
    place(ch);
  }

  function setMoving(ch, on) {
    if (ch.moving === on) return;
    ch.moving = on;
    ch.tok.className = 'tok ' + (on ? 'walk' : 'idle');
    if (on) ch.tok.style.animationDuration = (0.36 * 24 / ch.speed).toFixed(3) + 's';  // 步伐節奏跟速度走
    else ch.tok.style.animationDuration = '';
  }

  function pickNext(ch) {
    var s;
    if (state.period === 'night') {
      s = findShop(ch.data.home) || shops[0];
    } else {
      s = shops[Math.floor(Math.random() * shops.length)];
    }
    ch.target = s;
    planTo(ch, s);
  }

  function place(ch) {
    ch.el.style.left = (ch.x / MAP_W * 100) + '%';
    ch.el.style.top = (ch.y / MAP_H * 100) + '%';
  }

  // 初次定位：讓每位武將先站在自己的店門口
  function initialPlace() {
    chars.forEach(function (ch) {
      var home = findShop(ch.data.home) || shops[0];
      ch.x = home._door[0]; ch.y = home._door[1];
      place(ch);
    });
  }

  // 停下時的小台詞泡泡（掛在角色身上）
  function mumble(ch) {
    ch.talk.textContent = ch.data.lines[state.period] || '';
    ch.talk.classList.add('on');
    clearTimeout(ch.talkT);
    ch.talkT = setTimeout(function () { ch.talk.classList.remove('on'); }, 2600);
  }

  // ---------- 點人時的台詞（全域泡泡） ----------
  var bubbleTimer = null;
  function say(ch, text) {
    var b = $('bubble');
    b.textContent = ch.data.name + '：' + text;
    b.classList.remove('hidden');
    var r = ch.tok.getBoundingClientRect();
    b.style.left = (r.left + r.width / 2) + 'px';
    b.style.top = (r.top - 8) + 'px';
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { b.classList.add('hidden'); }, 2800);
  }

  // ---------- 店面彈窗 ----------
  function openShop(s) {
    $('popName').textContent = s.name;
    $('popLine').textContent = s.line;
    var icon = $('popIcon');
    var body = $('popBody');
    body.innerHTML = '';
    if (s.skill === 'smithing') {
      icon.src = 'assets/smithing.png';
      icon.classList.remove('hidden');
      renderSmithing(body);
    } else {
      icon.classList.add('hidden');
      var p = document.createElement('div');
      p.className = 'hint';
      p.textContent = '（這家的插圖與小互動還沒做，之後換上）';
      body.appendChild(p);
    }
    $('pop').classList.remove('hidden');
  }

  function renderSmithing(body) {
    var mini = { t: 0, running: false, raf: null, result: '' };
    var gauge = document.createElement('div');
    gauge.className = 'gauge';
    var zOk = document.createElement('div'); zOk.className = 'zone'; zOk.style.left = SMITH.ok[0] + '%'; zOk.style.width = (SMITH.ok[1] - SMITH.ok[0]) + '%';
    var zGood = document.createElement('div'); zGood.className = 'zone good'; zGood.style.left = SMITH.good[0] + '%'; zGood.style.width = (SMITH.good[1] - SMITH.good[0]) + '%';
    var mark = document.createElement('div'); mark.className = 'mark';
    gauge.appendChild(zOk); gauge.appendChild(zGood); gauge.appendChild(mark);
    var btn = document.createElement('button');
    btn.className = 'btn';
    btn.textContent = '敲下去';
    var res = document.createElement('div');
    res.className = 'res';
    res.textContent = '看準紅線附近的時機，按下「敲下去」。';
    var again = document.createElement('button');
    again.className = 'btn';
    again.textContent = '再來一次';
    again.style.display = 'none';
    body.appendChild(gauge); body.appendChild(btn); body.appendChild(res); body.appendChild(again);

    var start = null;
    function loop(ts) {
      if (!mini.running) return;
      if (start === null) start = ts;
      var t = ((ts - start) % 1600) / 1600;           // 1.6 秒來回一趟
      var pos = t < 0.5 ? t * 2 : (1 - t) * 2;
      mini.pos = pos * 100;
      mark.style.left = mini.pos + '%';
      mini.raf = requestAnimationFrame(loop);
    }
    function startRun() {
      mini.running = true; start = null;
      mini.raf = requestAnimationFrame(loop);
      btn.disabled = false;
      again.style.display = 'none';
      res.textContent = '敲！';
    }
    btn.addEventListener('click', function () {
      if (!mini.running) return;
      mini.running = false;
      cancelAnimationFrame(mini.raf);
      var p = mini.pos;
      var out, msg;
      if (p >= SMITH.good[0] && p <= SMITH.good[1]) { out = '上上'; msg = '火候正好，做出一把精鋼刀，掌櫃笑著收下。'; }
      else if (p >= SMITH.ok[0] && p <= SMITH.ok[1]) { out = '中'; msg = '打出一支鐵槍頭，還算堪用。'; }
      else { out = '差'; msg = '敲偏了，只打出幾根鐵釘，下次再來。'; }
      res.textContent = '結果：' + out + '。' + msg;
      btn.disabled = true;
      again.style.display = '';
    });
    again.addEventListener('click', function () {
      res.textContent = '看準紅線附近的時機，按下「敲下去」。';
      startRun();
      mini.running = true;
    });
    mini.running = true;
    mini.raf = requestAnimationFrame(loop);
    state.mini = mini;
    btn.disabled = false;
  }

  function closePop() {
    if (state.mini) { state.mini.running = false; cancelAnimationFrame(state.mini.raf); state.mini = null; }
    $('pop').classList.add('hidden');
  }

  // ---------- 時段與季節 ----------
  function setPeriod(p) {
    state.period = p;
    document.body.classList.remove('t-morning', 't-day', 't-evening', 't-night');
    document.body.classList.add('t-' + p);
    document.querySelectorAll('#segTime button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-p') === p); });
    chars.forEach(function (ch) {
      if (p === 'night') {
        var home = findShop(ch.data.home);
        if (home) { ch.target = home; planTo(ch, home); ch.wait = 0; }
      }
    });
  }

  function setSeason(s) {
    document.body.classList.remove('s-spring', 's-summer', 's-autumn', 's-winter');
    document.body.classList.add('s-' + s);
    document.querySelectorAll('#segSeason button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-s') === s); });
    $('snow').classList.toggle('on', s === 'winter');
  }

  // ---------- 視圖（拖曳、縮放） ----------
  // 開場鏡頭：找出視窗內角色最多的中心點（手機首屏要看得到角色）
  function densestX() {
    var k = state.cw / MAP_W;
    var visW = vp.clientWidth / k;
    var margin = 40;                       // 頭像半寬（地圖單位），確保整顆頭像入框
    var half = Math.min(visW / 2, MAP_W / 2);
    var best = MAP_W / 2, bestN = -1;
    for (var cx = half; cx <= MAP_W - half; cx += 5) {
      var n = 0;
      chars.forEach(function (c) { if (Math.abs(c.x - cx) <= half - margin) n++; });
      if (n > bestN || (n === bestN && Math.abs(cx - MAP_W / 2) < Math.abs(best - MAP_W / 2))) { bestN = n; best = cx; }
    }
    return best;
  }

  // 角色身高（tok）隨縮放：手機 64、桌面 76、窄橫式 52
  function updateTok() {
    var vw = vp.clientWidth, vh = vp.clientHeight;
    var base = vw < 600 ? 64 : (vh < 500 ? 52 : 76);
    document.documentElement.style.setProperty('--tok', Math.round(base * Math.sqrt(state.zoom)) + 'px');
  }

  function layout(keepCenter) {
    var vw = vp.clientWidth, vh = vp.clientHeight;
    var baseW = Math.max(vw, vh * MAP_W / MAP_H);   // 直式手機：地圖高度填滿視窗
    var newW = baseW * state.zoom;
    var newH = newW * MAP_H / MAP_W;
    var cx = null, cy = null;
    if (keepCenter && state.cw) {
      cx = (-state.ox + vw / 2) / state.cw;
      cy = (-state.oy + vh / 2) / state.ch;
    }
    state.cw = newW; state.ch = newH;
    stage.style.width = newW + 'px';
    stage.style.height = newH + 'px';
    if (cx === null) { cx = densestX() / MAP_W; cy = 0.5; }   // 開場：鏡頭放在角色最密集處
    state.ox = -(cx * newW - vw / 2);
    state.oy = -(cy * newH - vh / 2);
    clamp();
    apply();
    updateTok();
  }

  function centerOn(mx, my) {
    var vw = vp.clientWidth, vh = vp.clientHeight;
    state.ox = -(mx * state.cw / MAP_W - vw / 2);
    state.oy = -(my * state.ch / MAP_H - vh / 2);
    clamp();
    apply();
  }

  function clamp() {
    var vw = vp.clientWidth, vh = vp.clientHeight;
    state.ox = Math.min(0, Math.max(vw - state.cw, state.ox));
    state.oy = Math.min(0, Math.max(vh - state.ch, state.oy));
  }

  function apply() {
    stage.style.transform = 'translate(' + state.ox + 'px,' + state.oy + 'px)';
  }

  function setZoom(z) {
    state.zoom = Math.max(1, Math.min(3, z));
    layout(true);
  }

  function bindUi() {
    initialPlace();
    document.querySelectorAll('#segTime button').forEach(function (b) {
      b.addEventListener('click', function () { setPeriod(b.getAttribute('data-p')); });
    });
    document.querySelectorAll('#segSeason button').forEach(function (b) {
      b.addEventListener('click', function () { setSeason(b.getAttribute('data-s')); });
    });
    $('zoomIn').addEventListener('click', function () { setZoom(state.zoom * 1.25); });
    $('zoomOut').addEventListener('click', function () { setZoom(state.zoom / 1.25); });
    $('popClose').addEventListener('click', closePop);
    $('pop').addEventListener('click', function (e) { if (e.target === $('pop')) closePop(); });

    vp.addEventListener('pointerdown', function (e) {
      state.drag = { x: e.clientX, y: e.clientY, ox: state.ox, oy: state.oy };
      state.moved = false;
      vp.classList.add('dragging');
    });
    window.addEventListener('pointermove', function (e) {
      if (!state.drag) return;
      var dx = e.clientX - state.drag.x, dy = e.clientY - state.drag.y;
      if (!state.moved && Math.abs(dx) + Math.abs(dy) > 6) state.moved = true;
      if (state.moved) {
        state.ox = state.drag.ox + dx;
        state.oy = state.drag.oy + dy;
        clamp(); apply();
      }
    });
    window.addEventListener('pointerup', function () {
      state.drag = null;
      vp.classList.remove('dragging');
      setTimeout(function () { state.moved = false; }, 0);
    });
    vp.addEventListener('wheel', function (e) {
      e.preventDefault();
      setZoom(state.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    }, { passive: false });
    window.addEventListener('resize', function () { layout(true); });
  }

  // 啟動時先套用預設季節
  setSeason('summer');
})();
