(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;   // node 測試用
  else root.ShopLogic = api;                                                 // 瀏覽器
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // 店面小玩法的純邏輯（不碰 DOM）：每一種玩法的判定、計分、抽題都在這裡，方便 node 測試。
  // 數值（門檻、速度、價格…）由 shop-games.json 傳入，這裡不寫死。
  // 所有隨機一律用傳入的 rnd()（回傳 [0,1)），測試時可換成固定序列。

  var L = {};

  function shuffled(arr, rnd) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function between(v, r) { return v >= r[0] && v <= r[1]; }
  L.shuffled = shuffled;

  // ---------- 客棧：配房（每回一位客人要一種房況，點中有該特徵的空房） ----------
  // pool: [{ name, tags: [..] }]；抽 rounds 間不重複的房當答案，再補幾間當干擾，湊成 boardSize 間。
  L.innDeal = function (pool, rounds, boardSize, rnd) {
    var order = shuffled(pool, rnd);
    var answers = order.slice(0, rounds);
    var decoys = order.slice(rounds, boardSize);
    var needs = answers.map(function (room) {
      return room.tags[Math.floor(rnd() * room.tags.length)];
    });
    return { board: shuffled(answers.concat(decoys), rnd), answers: answers, needs: needs };
  };
  L.innHas = function (room, need) { return room.tags.indexOf(need) >= 0; };
  // correct：答對的回合數；wrong：點錯的次數
  L.innTier = function (correct, rounds, wrong) {
    if (correct >= rounds && wrong === 0) return 'good';
    if (correct >= rounds - 1) return 'ok';
    return 'bad';
  };

  // ---------- 戲樓：接鑼鼓（節拍到了點一下，依誤差記分） ----------
  // beats、taps 皆為毫秒（從開始算）。每個節拍取最近且未用過的一次敲擊判定。
  L.rhythmScore = function (beats, taps, win) {
    var used = [], perfect = 0, ok = 0, miss = 0;
    beats.forEach(function (b) {
      var best = -1, bestD = Infinity;
      taps.forEach(function (t, i) {
        if (used[i]) return;
        var d = Math.abs(t - b);
        if (d < bestD) { bestD = d; best = i; }
      });
      if (best >= 0 && bestD <= win.ok) {
        used[best] = true;
        if (bestD <= win.perfect) perfect++; else ok++;
      } else {
        miss++;
      }
    });
    var extra = taps.length - (perfect + ok);
    var points = perfect * 2 + ok;
    return { perfect: perfect, ok: ok, miss: miss, extra: extra, points: points, max: beats.length * 2 };
  };
  L.rhythmTier = function (score, thr) {
    var ratio = score.max ? score.points / score.max : 0;
    if (ratio >= thr.good) return 'good';
    if (ratio >= thr.ok) return 'ok';
    return 'bad';
  };

  // ---------- 茶樓：斟茶（每點一下加一段水量，水位落在好區間收壺；溢出即失敗） ----------
  L.pourAdd = function (level, amount) { return Math.round((level + amount) * 10) / 10; };
  L.pourTier = function (level, cfg) {
    if (level > cfg.cap) return 'bad';
    if (between(level, cfg.good)) return 'good';
    if (between(level, cfg.ok)) return 'ok';
    return 'bad';
  };
  L.pourAmount = function (cfg, rnd) { return cfg.amount[0] + rnd() * (cfg.amount[1] - cfg.amount[0]); };

  // ---------- 飾品鋪：串珠（珠子依序經過穿針區，只收指定顏色） ----------
  // 珠子 i 在 t = start[i] 毫秒進入，travel 毫秒內從左走到右（0～1）。
  L.beadPos = function (startMs, nowMs, travelMs) { return (nowMs - startMs) / travelMs; };
  L.beadInZone = function (pos, zone) { return pos >= zone[0] && pos <= zone[1]; };
  // 產生珠串：恰好 targets 顆為目標色，其餘為干擾色；順序隨機
  L.beadPlan = function (colors, target, total, targets, decoyColors, rnd) {
    var list = [];
    for (var i = 0; i < targets; i++) list.push(target);
    for (var k = targets; k < total; k++) list.push(decoyColors[Math.floor(rnd() * decoyColors.length)]);
    return shuffled(list, rnd);
  };
  // caught：正確收到的顆數；misses：收錯色的次數
  L.catchTier = function (caught, targets, misses) {
    if (caught >= targets && misses === 0) return 'good';
    if (caught >= targets - 1 && misses <= 1) return 'ok';
    return 'bad';
  };

  // ---------- 商行：議價（價錢隨時間往下掉，客人心裡有個上限，越接近上限成交越好） ----------
  L.dutchPrice = function (elapsedSec, cfg) {
    return Math.max(cfg.floor, cfg.start - cfg.rate * elapsedSec);
  };
  // 成交價 price，客人上限 budget：價超過上限就不買；成交價佔上限比例高才算好
  L.haggleTier = function (price, budget, cfg) {
    if (price > budget) return 'bad';
    var ratio = price / budget;
    if (ratio >= cfg.good) return 'good';
    if (ratio >= cfg.ok) return 'ok';
    return 'bad';
  };
  L.budgetDraw = function (cfg, rnd) { return cfg.budget[0] + rnd() * (cfg.budget[1] - cfg.budget[0]); };

  // ---------- 錢莊：對帳（幾列帳，其中一列合計錯了，找出來） ----------
  // rows: [{ title, items:[n..], total }]；隨機把一列的合計改成錯的（差 delta）
  L.ledgerDeal = function (count, itemsPer, delta, rnd) {
    var rows = [];
    for (var r = 0; r < count; r++) {
      var items = [], sum = 0;
      for (var k = 0; k < itemsPer; k++) { var n = 5 + Math.floor(rnd() * 46); items.push(n); sum += n; }
      rows.push({ items: items, total: sum });
    }
    var wrongIdx = Math.floor(rnd() * count);
    rows[wrongIdx].total += (rnd() < 0.5 ? -delta : delta);
    return { rows: rows, wrongIdx: wrongIdx };
  };
  L.rowIsWrong = function (row) {
    return row.items.reduce(function (a, b) { return a + b; }, 0) !== row.total;
  };
  // tries：點了幾次（含正確那次）；found：是否找到錯列
  L.ledgerTier = function (found, tries) {
    if (found && tries === 1) return 'good';
    if (found && tries === 2) return 'ok';
    return 'bad';
  };

  // ---------- 雜貨鋪：打包（背籃容量有限，裝值最多的一組） ----------
  L.bestValue = function (items, cap) {
    var dp = [];
    for (var w = 0; w <= cap; w++) dp.push(0);
    items.forEach(function (it) {
      for (var c = cap; c >= it.w; c--) {
        var v = dp[c - it.w] + it.v;
        if (v > dp[c]) dp[c] = v;
      }
    });
    return dp[cap];
  };
  // chosen：已放進籃的 items 索引陣列；回傳總重、總值、是否超重
  L.packSum = function (chosen, items, cap) {
    var w = 0, v = 0;
    chosen.forEach(function (i) { w += items[i].w; v += items[i].v; });
    return { weight: w, value: v, over: w > cap };
  };
  L.packTier = function (value, best, thr) {
    var ratio = best ? value / best : 0;
    if (ratio >= thr.good) return 'good';
    if (ratio >= thr.ok) return 'ok';
    return 'bad';
  };

  // ---------- 醫館：問診（問幾個症狀，從四種病症中判斷） ----------
  // conditions: { 病名: [症狀..] }
  L.hasSymptom = function (conditions, cond, symptom) {
    return (conditions[cond] || []).indexOf(symptom) >= 0;
  };
  L.diagTier = function (correct, asked) {
    if (!correct) return 'bad';
    if (asked <= 2) return 'good';
    if (asked === 3) return 'ok';
    return 'bad';
  };

  // ---------- 胭脂鋪：點妝（記住一點位置，在臉上點回去） ----------
  L.dotTier = function (x, y, target, cfg) {
    var d = Math.sqrt((x - target.x) * (x - target.x) + (y - target.y) * (y - target.y));
    if (d <= cfg.good) return 'good';
    if (d <= cfg.ok) return 'ok';
    return 'bad';
  };
  L.dotDraw = function (cfg, rnd) {
    return { x: cfg.range[0] + rnd() * (cfg.range[1] - cfg.range[0]), y: cfg.range[0] + rnd() * (cfg.range[1] - cfg.range[0]) };
  };

  // ---------- 書坊：排書（兩兩對調，排回卷數順序） ----------
  L.swapped = function (arr, i, j) {
    var a = arr.slice(); var t = a[i]; a[i] = a[j]; a[j] = t; return a;
  };
  L.isSorted = function (arr) {
    for (var i = 1; i < arr.length; i++) if (arr[i] < arr[i - 1]) return false;
    return true;
  };
  L.bookTier = function (sorted, swaps, cfg) {
    if (!sorted) return 'bad';
    if (swaps <= cfg.good) return 'good';
    if (swaps <= cfg.max) return 'ok';
    return 'bad';
  };
  // 隨機排列但保證不是已排好的順序
  L.bookDeal = function (n, rnd) {
    var base = [];
    for (var i = 0; i < n; i++) base.push(i);
    var p;
    do { p = shuffled(base, rnd); } while (L.isSorted(p));
    return p;
  };

  // ---------- 馬市：相馬（只能看部分數值，依完整數值評比） ----------
  // horses: [{ 名, stats: { 腳力, 性情, 膽量 } }]；weights 同名鍵的權重
  L.horseValue = function (horse, weights) {
    return Object.keys(weights).reduce(function (s, k) { return s + (horse.stats[k] || 0) * weights[k]; }, 0);
  };
  // 依完整數值排名，選到第一名 good、第二名 ok、其餘 bad
  L.horseTier = function (chosen, horses, weights) {
    var order = horses.map(function (h, i) { return { i: i, v: L.horseValue(h, weights) }; })
      .sort(function (a, b) { return b.v - a.v; });
    var rank = order.findIndex(function (o) { return o.i === chosen; });
    if (rank === 0) return 'good';
    if (rank === 1) return 'ok';
    return 'bad';
  };

  return L;
});
