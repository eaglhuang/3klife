(function () {
  'use strict';

  var MAP_W = 1200, MAP_H = 449;           // 街景座標（預設與 data/shops.json 一致；版面檔會覆寫）

  var $ = function (id) { return document.getElementById(id); };
  var vp = $('vp'), stage = $('stage'), artEl = $('art'), shopsEl = $('shops'), charsEl = $('chars'), labelsEl = $('labels'), rosterEl = $('roster');
  var state = { period: 'day', zoom: 1, ox: 0, oy: 0, cw: 0, ch: 0, drag: null, moved: false };
  var shops = [], chars = [], walkPoints = [];
  var walkGraph = null;                    // 版面模式：行走點之間的可視連線（最短路用）
  var glideT = null;

  // 預設版面 A（12/05 裁決）；?layout=b 切 B 版比較；?layout=none 切回舊 shops.json 版面
  var layoutParam = (new URLSearchParams(location.search).get('layout') || '').replace(/[^a-z0-9_-]/gi, '');
  var layoutId = layoutParam === 'none' ? '' : (layoutParam || 'a');

  // ---------- 資料載入 ----------
  Promise.all([
    fetch('data/shops.json').then(function (r) { return r.json(); }),
    fetch('data/characters.json').then(function (r) { return r.json(); }),
    fetch('data/shop-games.json').then(function (r) { return r.json(); }),
    layoutId ? fetch('data/layout-' + layoutId + '.json').then(function (r) { return r.json(); }) : null
  ]).then(function (res) {
    var lay = res[3];
    if (lay) {
      // 版面檔給位置（box、art）、地圖大小、底圖與行走點；店名與台詞仍取自 shops.json
      MAP_W = lay.mapSize[0]; MAP_H = lay.mapSize[1];
      var byId = {};
      lay.shops.forEach(function (x) { byId[x.id] = x; });
      shops = res[0].shops.filter(function (s) { return byId[s.id]; }).map(function (s) {
        return Object.assign({}, s, { box: byId[s.id].box, art: byId[s.id].art, lbl: byId[s.id].lbl });
      });
      walkPoints = lay.walkPoints;
      setGround(lay.ground);
    } else {
      shops = res[0].shops.filter(function (s) { return s.box; });
      walkPoints = res[0].walkPoints;
    }
    if (lay) walkGraph = buildWalkGraph(walkPoints, shops);
    LifeGames.setup(res[2], $('wallet'));
    buildShops();
    buildChars(res[1].characters);
    buildRoster();
    setPeriod(state.period);
    bindUi();
    layout(true);
    tick();
    var deep = new URLSearchParams(location.search).get('shop');   // 直接開某間店（?shop=smithy）
    if (deep && findShop(deep)) openShop(findShop(deep));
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

      // 建築貼圖：版面檔用 art.cx（中心 x）、art.base（底緣 y）、art.w/h；舊 shops.json 用 scale／dy
      var roofY = b[1] + 3;
      if (s.art && s.art.cx !== undefined) {
        var a = s.art, aw = a.w, ah = a.h, img2 = document.createElement('img');
        img2.className = 'bld';
        img2.alt = '';
        img2.src = a.asset;
        img2.style.left = ((a.cx - aw / 2) / MAP_W * 100) + '%';
        img2.style.top = ((a.base - ah) / MAP_H * 100) + '%';
        img2.style.width = (aw / MAP_W * 100) + '%';
        artEl.appendChild(img2);
        roofY = a.base - ah + 2;
      } else if (s.art) {
        var w = (b[2] - b[0]) * s.art.scale, img = document.createElement('img');
        img.className = 'bld';
        img.alt = '';
        img.src = s.art.asset;
        img.style.left = (((b[0] + b[2]) / 2 - w / 2) / MAP_W * 100) + '%';
        img.style.top = ((b[3] + s.art.dy - w) / MAP_H * 100) + '%';
        img.style.width = (w / MAP_W * 100) + '%';
        artEl.appendChild(img);
      }

      // 店名牌放在獨立層，蓋在角色之上
      var lbl = document.createElement('span');
      lbl.className = 'slbl' + (s.skill ? ' has-skill' : '');
      lbl.textContent = s.name;
      // 店名牌可點：武將站在門口擋住店面時，仍可由店名牌進店
      lbl.addEventListener('click', function () {
        if (state.moved) return;
        openShop(s);
      });
      // 店名牌錨點：版面檔 lbl（check-layout.js --fix-labels 算出，互不重疊）；否則貼屋頂
      var lp = s.lbl || [(b[0] + b[2]) / 2, roofY];
      lbl.style.left = (lp[0] / MAP_W * 100) + '%';
      lbl.style.top = (lp[1] / MAP_H * 100) + '%';
      labelsEl.appendChild(lbl);

      s._door = [(b[0] + b[2]) / 2, b[3] + 12];   // 店前石板路
    });
  }

  // 台詞缺項時退回午時（夕時段目前沒有專用台詞）
  function lineFor(c, period) {
    return c.lines[period] || c.lines.day || c.lines.morning || '';
  }

  // 同一店的武將錯開站位，避免三人疊成一顆頭（地圖單位，每人相距 28）
  // 間距 100 地圖單位（812x375 下約 68px，頭像 52px，留縫）；奇數位再下移 14，錯開成斜排
  // 整組站位若超出地圖，整組向地圖內側平移（保持間距），不單獨夾在邊界
  function slotOffset(ch) {
    var same = chars.filter(function (o) { return o.data.home === ch.data.home; });
    var k = same.indexOf(ch), n = same.length;
    var door = findShop(ch.data.home);
    var cx = door ? door._door[0] : MAP_W / 2;
    var half = (n - 1) / 2 * 100 + 40;                       // 頭像半寬留 40
    var center = Math.min(MAP_W - half, Math.max(half, cx));
    return { x: center - cx + (k - (n - 1) / 2) * 100, y: (k % 2) * 14 };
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
        say(ch, lineFor(c, state.period));
      });
      charsEl.appendChild(el);
      var start = home._door || [600, 240];
      var pace = c.pace || { speed: 20, pause: 0.4 };
      var ch = { data: c, el: el, tok: tok, talk: talk, x: start[0], y: start[1], path: [], target: null, wait: 1 + i * 0.7, speed: pace.speed, pause: pace.pause, hold: 0, flip: false, moving: undefined, talkT: null };
      return ch;
    });
    chars.forEach(function (ch) { ch.target = findShop(ch.data.home); ch.slot = slotOffset(ch); });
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
    var sl = shop.id === ch.data.home && ch.slot ? ch.slot : { x: 0, y: 0 };   // 回自家店門口時站自己的位子
    var door = [shop._door[0] + sl.x, shop._door[1] + sl.y];
    var path = [];
    if (walkGraph) {
      // 版面模式：沿可視連線走最短路，不穿過他店點擊框
      var ia = nearestIdx(ch.x, ch.y), ib = nearestIdx(door[0], door[1]);
      routeIdx(ia, ib).forEach(function (i) { path.push(walkPoints[i]); });
    } else {
      var a = nearestWalk(ch.x, ch.y), b = nearestWalk(door[0], door[1]);
      if (a !== b) path.push(a, b);
      else path.push(a);
    }
    path.push(door);
    ch.path = path.map(function (p) { return { x: p[0], y: p[1] }; });
  }

  // ---------- 版面輔助（只在 ?layout= 模式使用） ----------
  function setGround(src) {
    $('map').src = src;
  }

  // 離 (x,y) 最近、且兩者連線不穿過任何店的行走點（都穿時退回最近點）
  function nearestIdx(x, y) {
    var order = walkPoints.map(function (p, i) { return i; });
    function d2(i) { var p = walkPoints[i]; return (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); }
    order.sort(function (i, j) { return d2(i) - d2(j); });
    for (var k = 0; k < order.length; k++) {
      var p = walkPoints[order[k]];
      if (!segBlocked([x, y], p, 0)) return order[k];
    }
    return order[0];
  }

  // 線段是否穿過任一店點擊框（框內縮 pad，避免擦邊誤判）
  function segBlocked(a, c, pad) {
    var dx = c[0] - a[0], dy = c[1] - a[1], t0 = 0, t1 = 1;
    for (var k = 0; k < shops.length; k++) {
      var b = shops[k].box;
      var x0 = b[0] + pad, y0 = b[1] + pad, x1 = b[2] - pad, y1 = b[3] - pad;
      var P = [-dx, dx, -dy, dy], Q = [a[0] - x0, x1 - a[0], a[1] - y0, y1 - a[1]], hit = true;
      t0 = 0; t1 = 1;
      for (var i = 0; i < 4; i++) {
        if (P[i] === 0) { if (Q[i] < 0) { hit = false; break; } }
        else {
          var r = Q[i] / P[i];
          if (P[i] < 0) { if (r > t1) { hit = false; break; } if (r > t0) t0 = r; }
          else { if (r < t0) { hit = false; break; } if (r < t1) t1 = r; }
        }
      }
      if (hit && t0 <= t1) return true;
    }
    return false;
  }

  function buildWalkGraph(pts, list) {
    var g = pts.map(function () { return []; });
    for (var i = 0; i < pts.length; i++) {
      for (var j = i + 1; j < pts.length; j++) {
        var d = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
        if (d > 320) continue;
        if (segBlocked(pts[i], pts[j], 0)) continue;
        g[i].push({ to: j, d: d }); g[j].push({ to: i, d: d });
      }
    }
    return g;
  }

  // 最短路（點數少，用簡單 Dijkstra）；不通時退回直線
  function routeIdx(a, b) {
    if (a === b) return [a];
    var n = walkGraph.length, dist = [], prev = [], done = [];
    for (var i = 0; i < n; i++) dist.push(Infinity);
    dist[a] = 0;
    for (;;) {
      var u = -1;
      for (i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || u === b) break;
      done[u] = true;
      walkGraph[u].forEach(function (e) {
        var nd = dist[u] + e.d;
        if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; }
      });
    }
    if (dist[b] === Infinity) return [a];
    var out = [b];
    while (out[0] !== a) out.unshift(prev[out[0]]);
    return out;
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
      var sl = ch.slot || { x: 0, y: 0 };
      ch.x = home._door[0] + sl.x; ch.y = home._door[1] + sl.y;
      place(ch);
    });
  }

  // 停下時的小台詞泡泡（掛在角色身上）
  function mumble(ch) {
    ch.talk.textContent = lineFor(ch.data, state.period);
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
    var icon = $('popIcon');
    var body = $('popBody');
    var cfg = LifeGames.config(s.id);
    $('popName').textContent = s.name;
    body.innerHTML = '';
    if (cfg) {
      // 在場武將：Q 版頭像＋一句台詞；女角粉紅框、男角淺藍框
      var host = null;
      chars.forEach(function (ch) { if (ch.data.id === cfg.host) host = ch.data; });
      $('popLine').textContent = host ? host.name + '：' + cfg.hostLine : cfg.hostLine;
      if (host) {
        icon.src = host.head;
        icon.alt = host.name;
        icon.className = host.gender === 'f' ? 'pf' : 'pm';
      } else {
        icon.className = 'hidden';
      }
      LifeGames.open(cfg, body);
    } else {
      $('popLine').textContent = s.line;
      icon.className = 'hidden';
      var p = document.createElement('div');
      p.className = 'hint';
      p.textContent = s.closed || '（這家的小互動還沒做，之後換上）';
      body.appendChild(p);
    }
    $('pop').classList.remove('hidden');
  }

  function openBag() {
    var body = $('popBody');
    $('popName').textContent = '小背包';
    $('popLine').textContent = '';
    var icon = $('popIcon');
    icon.className = 'hidden';
    LifeGames.renderBag(body);
    $('pop').classList.remove('hidden');
  }

  function closePop() {
    LifeGames.stop();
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

  // 角色身高（tok）隨縮放：手機 64、桌面 76、窄橫式 52（原尺寸）
  // 預設為原尺寸的 75%（12/05 裁決）；?headScale=1 切回原尺寸，?headScale=0.5～1.5 可自訂比例
  // ?head=N 指定大頭直徑（像素，30～140），優先於比例
  var params = new URLSearchParams(location.search);
  var HEAD_PARAM = parseInt(params.get('head'), 10);
  var HEAD_SCALE = Math.min(1.5, Math.max(0.5, parseFloat(params.get('headScale')) || 0.75));
  function updateTok() {
    var vw = vp.clientWidth, vh = vp.clientHeight;
    var orig = vw < 600 ? 64 : (vh < 500 ? 52 : 76);
    var base = (HEAD_PARAM >= 30 && HEAD_PARAM <= 140) ? HEAD_PARAM : Math.round(orig * HEAD_SCALE);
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
    $('wallet').addEventListener('click', function () { openBag(); });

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
