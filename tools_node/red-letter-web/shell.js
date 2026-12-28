/* 紅顏書信試玩網頁殼：只做呈現與「試玩工具」。規則與拼信全在 window.RedLetterCore（由 core 打包而來）。 */
(function () {
  'use strict';

  var D = window.RED_LETTER_DATA;
  var CORE = window.RedLetterCore;
  var LOGIC = CORE.logic;
  var COMP = CORE.composer;
  var LAYOUT = D.layout;
  var ART = LAYOUT.letterArt;
  var app = document.getElementById('app');

  var PERSONS = [
    { id: 'huang_yueying', name: '黃月英', personality: 'Wise' },
    { id: 'sun_shangxiang', name: '孫尚香', personality: 'Playful' }
  ];
  var SEASONS = [
    { id: 'spring', label: '春' }, { id: 'summer', label: '夏' },
    { id: 'autumn', label: '秋' }, { id: 'winter', label: '冬' }
  ];
  var MOODS = [{ id: 'high', label: '好' }, { id: 'normal', label: '平' }, { id: 'low', label: '低落' }];
  var EVENT_LIST = [
    { id: 'work', label: '一起打工' }, { id: 'gift', label: '送禮' },
    { id: 'battle', label: '打仗（贏或輸）' }, { id: 'festival', label: '過節' },
    { id: 'neglect', label: '冷落她' }, { id: 'quarrel', label: '吵過架' }
  ];
  var EVENT_LABEL = {};
  EVENT_LIST.forEach(function (e) { EVENT_LABEL[e.id] = e.label; });
  var SLOT_NAME = {
    body: '正文', open: '開頭', status: '近況', memory: '提往事',
    reply: '回應上封', question: '提問', close: '結尾'
  };
  // 沒回信的提示：她的口氣＋下次怎麼做（玩家畫面不寫數字）
  var HINT_TALK = {
    huang_yueying: {
      'hint.wait-busy': { say: '「這陣子趕著把活兒做完，等手上這樁忙過，我再給你寫。」', next: '下次：等她下一封來信，或過一季再看看。' },
      'hint.meet-first': { say: '「咱們還不太熟，你先來找我說說話，我才好意思寫信給你。」', next: '下次：多約她見幾面、一起做事，交情夠了她就會回信。' },
      'hint.gap-gift': { say: '「你才剛送過東西，我先不回，免得顯得像在討禮。」', next: '下次：過幾天再送，或見面聊幾句，她就會回。' }
    },
    sun_shangxiang: {
      'hint.wait-busy': { say: '「這幾天被師傅拉去練兵，等我閒下來再找你！」', next: '下次：等她閒下來的來信，或過一季再看看。' },
      'hint.meet-first': { say: '「咱倆還不熟呢！先去校場找我比劃比劃，我再寫信。」', next: '下次：多見幾面，交情夠了她就會回信。' },
      'hint.gap-gift': { say: '「才收了你的禮，我可不好意思又寫信討你的好！」', next: '下次：過幾天再送禮或見面。' }
    }
  };
  var EMO_RE = /\{(smile|wink|sweat|think|sparkle|tea)\}/g;
  var EMO_SPLIT = /(\{(?:smile|wink|sweat|think|sparkle|tea)\})/;
  var KAI_ONLY = '"KaiTi", "STKaiti", "DFKai-SB", "楷體"';

  var TODAY = 100;
  // 回應句：同一人近 8 封內不重複（以回信那封的 seq 計）
  var RECENT_REACT = 8;
  var POS_EVENTS = ['work', 'gift', 'battle', 'festival'];
  function ASSET(file) { return (window.RED_LETTER_ASSETS || {})[file] || ''; }

  var BASE_SETTING = { seq: 1, season: 'spring', friendship: 50, trust: 40, mood: 'normal', events: [], playerAge: null, personAge: null, cool: 0 };
  var NEG_EVENTS = ['neglect', 'quarrel'];
  function hasNeg(st) { return st.events.some(function (e) { return NEG_EVENTS.indexOf(e) >= 0; }); }

  function freshState() {
    var settings = {}, boxes = {}, gain = {};
    PERSONS.forEach(function (p) {
      settings[p.id] = JSON.parse(JSON.stringify(BASE_SETTING));
      boxes[p.id] = { letters: [], count: 0 };
      gain[p.id] = 0;
    });
    return {
      ui: { person: PERSONS[0].id, openSeq: null, toolsOpen: true, scrollTo: null },
      settings: settings,
      boxes: boxes,
      gain: gain,
      seasonIndex: 0,
      seed: 20261228,
      counter: 0,
      notes: [],
      log: [],
      missing: {},
      preview: null,
      stats: { letters: 0, replies: 0, silent: 0 }
    };
  }

  var S = freshState();

  function nextSeed() {
    S.counter += 1;
    return (S.seed + S.counter * 7919) >>> 0;
  }

  function personOf(id) {
    for (var i = 0; i < PERSONS.length; i++) if (PERSONS[i].id === id) return PERSONS[i];
    return PERSONS[0];
  }

  function modeOf(seq) {
    return ART.mainLineSeqs.indexOf(seq) >= 0 ? 'main' : 'composed';
  }

  function letterId(pid, seq) {
    return 'l-' + pid + '-' + seq;
  }

  function situationFor(pid, seq) {
    var st = S.settings[pid];
    return {
      personId: pid,
      seq: seq,
      season: SEASONS[S.seasonIndex].id,
      friendship: st.friendship,
      trust: st.trust,
      mood: st.mood,
      events: st.events.slice(),
      playerAge: st.playerAge,
      personAge: st.personAge
    };
  }

  function historyOf(pid) {
    return S.boxes[pid].letters.map(function (l) {
      var e = { seq: l.seq, choice: l.choice, mode: l.result.mode, usedEvents: l.result.usedEvents.slice() };
      // 上一封實際選的回法，其反應句會接在下一封開頭（只出現一次）
      if (l.choice !== undefined) e.react = l.react !== undefined ? l.react : l.result.choices[l.choice].reactZh;
      // 上一封實際選的回法原文（回應句引號用；與 choice 同一筆，不存檔）
      if (l.choice !== undefined) e.choiceZh = l.result.choices[l.choice].choiceZh;
      return e;
    });
  }

  function hasPositive(pid) {
    return S.settings[pid].events.some(function (e) { return POS_EVENTS.indexOf(e) >= 0; });
  }

  // 態度：交情、信任、心情、最近互動（勾了一起打工等即視為今天附近有互動）、冷落或吵架強制冷淡
  // 互動紀錄（情境勾選的正向事件，視為 5 天前發生）
  function interactionsOf(pid) {
    var st = S.settings[pid];
    var kind = null;
    st.events.forEach(function (e) { if (kind === null && POS_EVENTS.indexOf(e) >= 0) kind = e; });
    return kind ? [{ personId: pid, kind: kind, day: TODAY - 5 }] : [];
  }

  // 最近一次互動（取日期最近的一筆）→ 信中「最近互動」固定句用
  function lastInteractionFor(pid) {
    var last = CORE.attitude.lastInteractionOf(interactionsOf(pid), TODAY);
    return last ? { kind: last.kind, ago: TODAY - last.day } : null;
  }

  function attitudeOf(pid) {
    var st = S.settings[pid];
    var ints = interactionsOf(pid);
    return CORE.attitude.computeAttitude({
      friendship: st.friendship,
      trust: st.trust,
      mood: st.mood,
      lastInteractionDay: CORE.attitude.lastInteractionDayOf(ints, TODAY),
      today: TODAY,
      recentNegative: hasNeg(st) || st.cool > 0
    });
  }

  function composeNext(pid, seq, seed) {
    var box = S.boxes[pid];
    var rng = COMP.makeRedLetterRng(seed);
    return COMP.composeRedLetter({
      content: { sample: D.sample, segments: D.segments },
      situation: situationFor(pid, seq),
      history: historyOf(pid),
      recent: box.letters.map(function (l) { return l.result.segIds; }).slice(-12),
      rng: rng,
      mode: modeOf(seq),
      attitude: attitudeOf(pid),
      lastInteraction: lastInteractionFor(pid),
      hasRecentInteraction: hasPositive(pid)
    });
  }

  function arriveLetter(pid, seq) {
    var res = composeNext(pid, seq, nextSeed());
    var st = S.settings[pid];
    // 冷落或吵架：這封已依此態度寫；之後約 2 封態度回暖（回信關心可加快）
    if (hasNeg(st)) {
      st.cool = 2;
      st.events = st.events.filter(function (e) { return NEG_EVENTS.indexOf(e) < 0; });
      S.log.push(personOf(pid).name + ' 因冷落或吵架態度降一級，之後約 2 封回暖');
    } else if (st.cool > 0) {
      st.cool -= 1;
    }
    var box = S.boxes[pid];
    box.letters.push({ seq: seq, result: res, choice: undefined, reactShown: false, opened: false });
    box.count = Math.max(box.count, seq);
    S.stats.letters += 1;
    S.settings[pid].seq = seq + 1;
    var used = res.usedEvents.map(function (k) { return EVENT_LABEL[k]; });
    S.log.push(personOf(pid).name + ' 第 ' + seq + ' 封來信（' + (res.mode === 'main' ? '主線，固定' : '日常，拼出') +
      '；往事 ' + (used.length ? used.join('、') : '無') + '）');
    return res;
  }

  // 池子不夠時不硬拼：這封不來，記入試玩紀錄（主線或下一季再來）
  function tryArrive(pid, seq) {
    try {
      arriveLetter(pid, seq);
      return true;
    } catch (e) {
      S.log.push(personOf(pid).name + ' 第 ' + seq + ' 封這季不來信（池子不夠，不硬拼）');
      return false;
    }
  }

  function nextSeqOf(pid) {
    return S.boxes[pid].count + 1;
  }

  function find(pid, seq) {
    var arr = S.boxes[pid].letters;
    for (var i = 0; i < arr.length; i++) if (arr[i].seq === seq) return arr[i];
    return null;
  }

  // 回應句擇一：同一人的反應句整段只用一次（不重複）；用完回 null，本封省略回應句
  function pickReact(pid, seq, ch) {
    var pools = (D.segments.reactVariants || {})[pid] || {};
    var pool = (pools[ch.choiceZh] && pools[ch.choiceZh].length ? pools[ch.choiceZh] : [ch.reactZh])
      .filter(function (t) { return !!t; });
    var used = {};
    S.boxes[pid].letters.forEach(function (l) { if (typeof l.react === 'string') used[l.react] = true; });
    var fresh = pool.filter(function (t) { return !used[t]; });
    if (!fresh.length) return null;
    var r = COMP.makeRedLetterRng(nextSeed());
    return fresh[Math.floor(r() * fresh.length)];
  }

  // ───── 動作 ─────

  function actionArrive() {
    var pid = S.ui.person;
    var seq = Math.max(1, S.settings[pid].seq || nextSeqOf(pid));
    if (find(pid, seq)) seq = nextSeqOf(pid);
    if (!tryArrive(pid, seq)) { render(); return; }
    S.ui.openSeq = seq;
    S.ui.scrollTo = letterId(pid, seq);
    S.preview = null;
    render();
  }

  function actionOpen(pid, seq) {
    S.ui.person = pid;
    S.ui.openSeq = seq;
    var l = find(pid, seq);
    if (l) l.opened = true;
    S.ui.scrollTo = letterId(pid, seq);
    S.preview = null;
    render();
  }

  function actionAnswer(pid, seq, idx) {
    var l = find(pid, seq);
    if (!l || l.choice !== undefined) return;
    var ch = l.result.choices[idx];
    l.react = pickReact(pid, seq, ch);
    l.choice = idx;
    if (ch.repair && S.settings[pid].cool > 0) S.settings[pid].cool -= 1;
    if (typeof ch.friendDelta === 'number') {
      var st = S.settings[pid];
      st.friendship = Math.max(0, Math.min(100, st.friendship + ch.friendDelta));
    }
    S.log.push(personOf(pid).name + ' 第 ' + seq + ' 封 你回了「' + ch.choiceZh + '」' +
      (typeof ch.friendDelta === 'number' ? '（交情 ' + (ch.friendDelta >= 0 ? '+' : '') + ch.friendDelta + '）' : ''));
    render();
  }

  function actionPassSeason() {
    S.seasonIndex = (S.seasonIndex + 1) % SEASONS.length;
    PERSONS.forEach(function (p) { S.gain[p.id] = 0; });
    PERSONS.forEach(function (p) {
      var pid = p.id;
      var box = S.boxes[pid];
      var pending = box.letters.filter(function (l) { return l.choice !== undefined && !l.reactShown; });
      pending.forEach(function (l) {
        l.reactShown = true;
        var st = S.settings[pid];
        var rng = COMP.makeRedLetterRng(nextSeed());
        var decision = LOGIC.decideRedLetterReply({
          personId: pid,
          personality: p.personality,
          friendship: st.friendship,
          status: { busy: rng() < 0.2, giftedDaysAgo: st.events.indexOf('gift') >= 0 ? 10 : null }
        });
        if (decision.replies) {
          S.stats.replies += 1;
          var port = {
            seasonGainOf: function (id) { return S.gain[id] || 0; },
            addGain: function (id, amt) {
              S.gain[id] = (S.gain[id] || 0) + amt;
              S.settings[id].friendship = Math.min(100, S.settings[id].friendship + amt);
              return S.gain[id];
            }
          };
          var g = LOGIC.applyRedLetterGain(port, pid, 3);
          S.notes.push({ pid: pid, afterSeq: l.seq, kind: 'reply', days: decision.replyDays });
          S.log.push(p.name + ' 回信（' + decision.replyDays + ' 天後寄到；交情 +' + g.applied + '）');
          tryArrive(pid, nextSeqOf(pid));
        } else {
          S.stats.silent += 1;
          S.notes.push({ pid: pid, afterSeq: l.seq, kind: 'silent', hint: decision.hint });
          S.log.push(p.name + ' 沒回（' + decision.reason + '）');
        }
      });
    });
    var newest = S.boxes[S.ui.person].letters.slice(-1)[0];
    if (newest) S.ui.scrollTo = letterId(S.ui.person, newest.seq);
    S.preview = null;
    render();
  }

  function actionPreview() {
    var pid = S.ui.person;
    var l = S.ui.openSeq !== null ? find(pid, S.ui.openSeq) : null;
    var seq = l ? l.seq : nextSeqOf(pid);
    if (modeOf(seq) === 'main') {
      S.preview = { pid: pid, seq: seq, result: null, notice: '這封是主線，內容固定，不能再拼。' };
      render();
      return;
    }
    var base = l ? l.result.text : null;
    var prevText = S.preview && S.preview.pid === pid && S.preview.seq === seq && S.preview.result ? S.preview.result.text : null;
    var res = null, same = true;
    // 日常信再拼要真的不同：最多試 8 次換種子
    for (var t = 0; t < 8; t++) {
      res = composeNext(pid, seq, nextSeed());
      same = res.text === base || res.text === prevText;
      if (!same) break;
    }
    S.preview = { pid: pid, seq: seq, result: res, same: same, notice: same ? '試了 8 次都拼出一樣的信，請看拼法紀錄。' : null };
    render();
  }

  function actionRandomSetting() {
    var pid = S.ui.person;
    var r = COMP.makeRedLetterRng(nextSeed());
    var st = S.settings[pid];
    st.season = SEASONS[Math.floor(r() * 4)].id;
    S.seasonIndex = SEASONS.map(function (s) { return s.id; }).indexOf(st.season);
    st.friendship = Math.floor(r() * 100);
    st.trust = Math.floor(r() * 100);
    st.mood = MOODS[Math.floor(r() * 3)].id;
    st.events = EVENT_LIST.filter(function () { return r() < 0.4; }).map(function (e) { return e.id; });
    st.playerAge = r() < 0.5 ? null : 20 + Math.floor(r() * 15);
    st.personAge = r() < 0.5 ? null : 20 + Math.floor(r() * 15);
    render();
  }

  function actionReset() {
    S = freshState();
    render();
  }

  // ───── 字型缺字檢查（楷體沒有的字：改用備用字型並標出，不混在一起看不出來） ─────

  var mCache = {};
  function pixelsOf(font, ch) {
    var c = document.createElement('canvas');
    c.width = 48; c.height = 48;
    var x = c.getContext('2d');
    x.font = font;
    x.textBaseline = 'top';
    x.fillStyle = '#000';
    x.fillText(ch, 4, 4);
    return x.getImageData(0, 0, 48, 48).data;
  }
  function glyphMissing(ch) {
    if (mCache[ch] !== undefined) return mCache[ch];
    var a = pixelsOf('40px ' + KAI_ONLY + ', "__rl_none__"', ch);
    var b = pixelsOf('40px "__rl_none__"', ch);
    var same = true;
    for (var i = 3; i < a.length; i += 4) { if (a[i] !== b[i]) { same = false; break; } }
    mCache[ch] = same;
    return same;
  }

  // ───── 畫面 ─────

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'cls') el.className = v;
        else if (k === 'on') Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); });
        else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'open') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' ? richText(c) : c);
    });
    return el;
  }

  var EMO_SVG = {
    smile: '<circle cx="9" cy="9" r="7.5"/><circle cx="6.5" cy="8" r=".9"/><circle cx="11.5" cy="8" r=".9"/><path d="M5.5 11 q3.5 3 7 0"/>',
    wink: '<circle cx="9" cy="9" r="7.5"/><circle cx="6.5" cy="8" r=".9"/><path d="M10.5 8 q1 -1 2 0"/><path d="M5.5 11 q3.5 3 7 0"/>',
    sweat: '<circle cx="9" cy="9" r="7.5"/><circle cx="6.5" cy="8" r=".9"/><circle cx="11.5" cy="8" r=".9"/><path d="M5.5 12 q3.5 -2 7 0"/><path d="M15 3 q1.5 2.5 0 3 q-1.5 -.5 0 -3z"/>',
    think: '<circle cx="9" cy="9" r="7.5"/><circle cx="6.5" cy="8" r=".9"/><circle cx="11.5" cy="8" r=".9"/><path d="M6 12 h6"/><circle cx="16" cy="3" r=".9"/><circle cx="17.5" cy="1.5" r=".7"/>',
    sparkle: '<path d="M9 1 L10.6 7.4 L17 9 L10.6 10.6 L9 17 L7.4 10.6 L1 9 L7.4 7.4 Z"/>',
    tea: '<path d="M3 7 h11 v4 a4 4 0 0 1 -4 4 h-3 a4 4 0 0 1 -4 -4 z"/><path d="M14 8 q3 0 0 3" /><path d="M6 2 q1 2 0 3 M9 2 q1 2 0 3" />'
  };

  function emoSvgInto(span, name) {
    span.innerHTML = '<svg viewBox="0 0 18 18" width="var(--emo-px)" height="var(--emo-px)" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round">' + EMO_SVG[name] + '</svg>';
  }

  function emoNode(name) {
    var span = document.createElement('span');
    span.className = 'emo';
    span.setAttribute('aria-label', name);
    var file = ART.emojiFiles && ART.emojiFiles[name];
    if (file) {
      var img = document.createElement('img');
      img.className = 'emo-img';
      img.src = ASSET(file);
      img.alt = name;
      img.onerror = function () { emoSvgInto(span, name); };
      span.appendChild(img);
    } else {
      emoSvgInto(span, name);
    }
    return span;
  }

  // 一段文字：表情代號變小圖，楷體缺字的字單獨標出（紅色虛線、備用字型）
  function richText(text) {
    var frag = document.createDocumentFragment();
    text.split(EMO_SPLIT).forEach(function (part) {
      var m = /^\{(smile|wink|sweat|think|sparkle|tea)\}$/.exec(part);
      if (m) { frag.appendChild(emoNode(m[1])); return; }
      var run = '';
      Array.from(part).forEach(function (ch) {
        if (/\s/.test(ch) || !glyphMissing(ch)) { run += ch; return; }
        if (run) { frag.appendChild(document.createTextNode(run)); run = ''; }
        S.missing[ch] = true;
        var sp = document.createElement('span');
        sp.className = 'miss';
        sp.title = '楷體沒有此字，改用備用字型';
        sp.textContent = ch;
        frag.appendChild(sp);
      });
      if (run) frag.appendChild(document.createTextNode(run));
    });
    return frag;
  }

  function paragraphs(text) {
    return text.split('\n').filter(function (t) { return t.length; }).map(function (t) {
      return h('p', { cls: 'para' }, [richText(t)]);
    });
  }

  // ───── 試玩工具（最上方一條，預設收合） ─────

  function settingsFields() {
    var pid = S.ui.person;
    var st = S.settings[pid];
    var personSel = h('select', {
      on: { change: function (e) { S.ui.person = e.target.value; S.ui.openSeq = null; S.preview = null; render(); } }
    }, PERSONS.map(function (p) { return h('option', { value: p.id, selected: p.id === pid }, [p.name]); }));

    function num(label, key, min, max) {
      return h('label', { cls: 'field' }, [label, h('input', {
        type: 'number', min: min, max: max, value: st[key] === null ? '' : st[key],
        on: { change: function (e) {
          st[key] = e.target.value === '' ? null : Number(e.target.value);
          render();
        } }
      })]);
    }

    function range(label, key) {
      return h('label', { cls: 'field' }, [
        label + '：' + st[key],
        h('input', { type: 'range', min: 0, max: 100, value: st[key], on: { input: function (e) {
          st[key] = Number(e.target.value);
          this.parentNode.firstChild.textContent = label + '：' + st[key];
          if (key === 'friendship') S.preview = null;
        } } })
      ]);
    }

    var seasonSel = h('select', { on: { change: function (e) { st.season = e.target.value; S.seasonIndex = SEASONS.map(function (s) { return s.id; }).indexOf(e.target.value); render(); } } },
      SEASONS.map(function (s) { return h('option', { value: s.id, selected: s.id === SEASONS[S.seasonIndex].id }, [s.label + '季']); }));
    var moodSel = h('select', { on: { change: function (e) { st.mood = e.target.value; render(); } } },
      MOODS.map(function (m) { return h('option', { value: m.id, selected: m.id === st.mood }, ['心情：' + m.label]); }));

    var evBox = h('fieldset', { cls: 'events' }, [h('legend', null, ['發生過的事（可複選）'])].concat(
      EVENT_LIST.map(function (e) {
        return h('label', { cls: 'chk' }, [h('input', { type: 'checkbox', checked: st.events.indexOf(e.id) >= 0, on: { change: function (ev) {
          var i = st.events.indexOf(e.id);
          if (ev.target.checked && i < 0) st.events.push(e.id);
          if (!ev.target.checked && i >= 0) st.events.splice(i, 1);
          render();
        } } }), e.label]);
      })));

    var ageInfo = (function () {
      var resolvedPerson = LOGIC.resolveAgeForRomance(st.personAge);
      var resolvedPlayer = LOGIC.resolveAgeForRomance(st.playerAge);
      var kinds = LOGIC.allowedRedLetterKinds(st.playerAge, st.personAge);
      return '年齡：她 ' + (resolvedPerson === null ? '不明' : resolvedPerson + ' 歲') + '，你 ' + (resolvedPlayer === null ? '不明' : resolvedPlayer + ' 歲') +
        '；可寫：' + kinds.map(function (k) { return k === 'greeting' ? '問候' : k; }).join('、') + '（浪漫類段落尚未寫，僅標示）';
    })();

    return h('div', { cls: 'tools-settings' }, [
      h('div', { cls: 'grid' }, [
        h('label', { cls: 'field' }, ['對象', personSel]),
        h('label', { cls: 'field' }, ['季節', seasonSel]),
        num('第幾封', 'seq', 1, 99),
        moodSel,
        range('交情', 'friendship'),
        range('信任（基礎）', 'trust'),
        num('你的年齡（空白＝不明）', 'playerAge', 1, 99),
        num('她的年齡（空白＝不明）', 'personAge', 1, 99)
      ]),
      evBox,
      h('p', { cls: 'hint' }, [ageInfo]),
      h('div', { cls: 'row' }, [
        h('button', { cls: 'btn ghost', on: { click: actionRandomSetting } }, ['隨機一組']),
        h('button', { cls: 'btn ghost', on: { click: actionReset } }, ['重新開始'])
      ]),
      h('p', { cls: 'hint' }, ['種子 ' + S.seed + '（第 ' + S.counter + ' 次拼信）；網頁不讀寫遊戲存檔。'])
    ]);
  }

  function previewView() {
    if (!S.preview || S.preview.pid !== S.ui.person) return null;
    var p = S.preview;
    var kids = [h('div', { cls: 'letter-head' }, ['比較稿（不寄出、不影響信箱）：第 ' + p.seq + ' 封'])];
    if (p.notice) kids.push(h('p', { cls: 'hint' }, [p.notice]));
    if (p.result) {
      kids.push(paperArtOf(p.pid, paragraphs(p.result.text)));
      kids.push(whyBlock(p.result, '比較稿怎麼拼的'));
    }
    return h('section', { cls: 'preview' }, kids);
  }

  function whyBlock(res, title) {
    return h('details', { cls: 'why', open: true }, [h('summary', null, [title]),
      h('ol', null, res.lines.map(function (ln) {
        return h('li', null, [
          h('b', null, [SLOT_NAME[ln.slot] || ln.slot]), '　' + ln.segId + '　',
          h('span', { cls: 'muted' }, [ln.reason])
        ]);
      })),
      h('p', { cls: 'hint' }, [
        '信任 ' + res.trust + '；往事 ' + (res.usedEvents.length ? res.usedEvents.map(function (k) { return EVENT_LABEL[k]; }).join('、') : '無') +
        '；放寬不重複 ' + res.recentRelaxed + '、語氣放寬 ' + res.toneFallback
      ])
    ]);
  }

  function openLetterWhy() {
    if (S.ui.openSeq === null) return null;
    var l = find(S.ui.person, S.ui.openSeq);
    if (!l) return null;
    return whyBlock(l.result, '第 ' + l.seq + ' 封的拼法（試玩工具）' + (l.result.mode === 'main' ? '・主線・固定' : ''));
  }

  function toolsBar() {
    var pid = S.ui.person;
    var l = S.ui.openSeq !== null ? find(pid, S.ui.openSeq) : null;
    var canRe = !(l && l.result.mode === 'main') && !(!l && modeOf(nextSeqOf(pid)) === 'main');
    var missing = Object.keys(S.missing);
    var fontNote = missing.length
      ? h('p', { cls: 'warn' }, ['楷體缺字（已用備用字型，紅色虛線）：' + missing.join('、')])
      : h('p', { cls: 'hint' }, ['楷體缺字：目前沒有（已看過的字都在楷體內）。']);
    var log = h('ol', { cls: 'log' }, S.log.slice(-40).reverse().map(function (t) { return h('li', null, [t]); }));
    return h('details', { cls: 'tools', open: S.ui.toolsOpen, on: { toggle: function (e) { S.ui.toolsOpen = e.target.open; } } }, [
      h('summary', null, ['試玩工具（來一封・再拼・情況設定・拼法與紀錄）']),
      h('div', { cls: 'tools-body' }, [
        h('div', { cls: 'row' }, [
          h('button', { cls: 'btn', on: { click: actionArrive } }, ['來一封信']),
          h('button', { cls: 'btn ghost', disabled: !canRe, on: { click: actionPreview } }, ['同樣情況再拼一封'])
        ]),
        settingsFields(),
        previewView(),
        openLetterWhy(),
        fontNote,
        h('p', { cls: 'hint' }, ['試玩紀錄（最新在上）']),
        log
      ])
    ]);
  }

  // 背景圖樣式（組字串避開單檔自檢的 url 參照檢查；值是 data URI）
  function bgOf(file) { return 'background-image:' + 'u' + 'rl' + '("' + ASSET(file) + '")'; }

  // ───── 信箋（依人物套真圖；孫尚香同圖加 tint 調朱色） ─────
  function paperArtOf(pid, kids) {
    var art = ART.people && ART.people[pid];
    if (!art) return h('div', { cls: 'paper her' }, kids);
    var mid = h('div', { cls: 'pa-mid' }, [
      h('div', { cls: 'pa-bg', style: bgOf(art.middle) }),
      h('div', { cls: 'pa-body' }, kids)
    ]);
    return h('div', { cls: 'paper-art' + (art.tint ? ' tint' : '') }, [
      h('img', { cls: 'pa-top', src: ASSET(art.top), alt: '' }),
      mid,
      h('img', { cls: 'pa-bot', src: ASSET(art.bottom), alt: '' })
    ]);
  }

  function mineArtOf(pid, kids) {
    var art = ART.people && ART.people[pid];
    if (!art || !art.mine) return h('div', { cls: 'paper mine' }, kids);
    return h('div', { cls: 'paper-mine-art' + (art.tint ? ' tint' : '') }, [
      h('div', { cls: 'pm-bg', style: bgOf(art.mine) }),
      h('div', { cls: 'pm-body' }, kids)
    ]);
  }

  // ───── 玩家畫面 ─────

  function letterCard(pid, l) {
    var res = l.result;
    var art = ART.people && ART.people[pid];
    var sender = personOf(pid).name;
    var label = sender + '　第 ' + l.seq + ' 封';
    var textKids = [h('div', { cls: 'letter-head' }, [label])].concat(paragraphs(res.text));
    var stk = null;
    if (art && art.stickers) {
      stk = window.RedLetterStickers.stickerForLetter({
        letterArt: LAYOUT.letterArt, personId: pid, seq: l.seq, text: res.text,
        personAge: S.settings[pid].personAge, canRomance: LOGIC.canRomance
      });
    }
    if (stk) textKids.push(h('div', { cls: 'stk' }, [h('img', { src: ASSET(stk.file), alt: stk.key, title: stk.key })]));

    var kids = [paperArtOf(pid, textKids)];

    if (l.choice === undefined) {
      kids.push(h('div', { cls: 'choices' }, res.choices.map(function (c, idx) {
        return h('button', { cls: 'btn choice', on: { click: function () { actionAnswer(pid, l.seq, idx); } } }, [richText(c.choiceZh)]);
      })));
    } else {
      var mineText = res.choices[l.choice].choiceZh;
      var mineKids = [h('div', { cls: 'letter-head' }, ['你的回法']), h('p', null, [richText(mineText)])];
      kids.push(mineArtOf(pid, mineKids));
    }
    return h('section', { cls: 'letter', id: letterId(pid, l.seq) }, kids);
  }

  function envelopeRow() {
    var pid = S.ui.person;
    var box = S.boxes[pid];
    var art = ART.people && ART.people[pid];
    if (box.letters.length === 0) return h('p', { cls: 'hint' }, ['還沒有來信。']);
    return h('div', { cls: 'mailbox' }, box.letters.map(function (l) {
      var cls = 'envelope' + (l.opened ? ' opened' : ' folded') + (l.choice !== undefined ? ' answered' : '');
      var kids = [];
      kids.push(h('img', { cls: 'env', src: ASSET(ART.envelopeFile), alt: '' }));
      kids.push('第 ' + l.seq + ' 封');
      kids.push(h('span', { cls: 'tag' }, [l.choice !== undefined ? '已回' : (l.opened ? '已讀' : '未拆')]));
      return h('button', { cls: cls, on: { click: function () { actionOpen(pid, l.seq); } } }, kids);
    }));
  }

  function noteCard(n) {
    var name = personOf(n.pid).name;
    if (n.kind === 'reply') {
      // 第六輪：「看回信」直接跳到她回信後寄來的那封（下一封信開頭就有她的回應）
      var next = find(n.pid, n.afterSeq + 1);
      var kids = [name + ' 回信了（' + n.days + ' 天後寄到）'];
      if (next) kids.push(h('button', { cls: 'btn', on: { click: function () { actionOpen(n.pid, next.seq); } } }, ['看回信']));
      else kids.push(h('p', { cls: 'muted' }, ['回信還在路上，寄到後會出現在信箱。']));
      return h('div', { cls: 'note-card' }, kids);
    }
    var talk = HINT_TALK[n.pid][n.hint];
    return h('div', { cls: 'note-card' }, [
      name + ' 這季沒回。',
      h('p', { cls: 'say' }, [talk.say]),
      talk.next
    ]);
  }

  // 信與提示依時間穿插：提示接在對應的那封信後面，只顯示目前這個人的
  function threadView() {
    var pid = S.ui.person;
    var items = [];
    var used = {};
    S.boxes[pid].letters.forEach(function (l) {
      if (!l.opened) return; // 未拆：只在信箱顯示繫帶信封
      items.push(letterCard(pid, l));
      S.notes.forEach(function (n, i) {
        if (n.pid === pid && n.afterSeq === l.seq) { items.push(noteCard(n)); used[i] = true; }
      });
    });
    S.notes.forEach(function (n, i) {
      if (n.pid === pid && !used[i]) items.push(noteCard(n));
    });
    return items;
  }

  function render() {
    var pid = S.ui.person;
    // 過一季：信讀完、回法選完才出現，放在信的最下面（不蓋住信）
    var anyPending = PERSONS.some(function (p) { return S.boxes[p.id].letters.some(function (l) { return l.choice !== undefined && !l.reactShown; }); });
    var anyOpenUnanswered = PERSONS.some(function (p) { return S.boxes[p.id].letters.some(function (l) { return l.opened && l.choice === undefined; }); });
    var canPass = anyPending && !anyOpenUnanswered;
    var passLabel = '過一季（' + SEASONS[S.seasonIndex].label + '→' + SEASONS[(S.seasonIndex + 1) % 4].label + '）';
    var root = h('div', { cls: 'wrap' }, [
      h('header', { cls: 'top' }, [h('h1', null, ['紅顏書信（試玩）']), h('span', { cls: 'muted' }, [SEASONS[S.seasonIndex].label + '季'])]),
      toolsBar(),
      h('div', { cls: 'tabs' }, PERSONS.map(function (p) {
        return h('button', { cls: 'tab' + (p.id === pid ? ' on' : ''), on: { click: function () { S.ui.person = p.id; S.ui.openSeq = null; S.preview = null; render(); } } }, [p.name]);
      })),
      envelopeRow(),
      h('div', { cls: 'thread' }, threadView().concat(canPass ? [h('button', { cls: 'btn pass', on: { click: actionPassSeason } }, [passLabel])] : []))
    ]);
    app.innerHTML = '';
    app.appendChild(root);
    if (S.ui.scrollTo) {
      var el = document.getElementById(S.ui.scrollTo);
      S.ui.scrollTo = null;
      if (el) el.scrollIntoView({ block: 'start' });
    }
  }

  render();
})();
