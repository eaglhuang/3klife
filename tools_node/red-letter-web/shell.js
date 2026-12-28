/* 紅顏書信試玩網頁殼：只做呈現與「情況設定」。規則與拼信全在 window.RedLetterCore（由 core 打包而來）。 */
(function () {
  'use strict';

  var D = window.RED_LETTER_DATA;
  var CORE = window.RedLetterCore;
  var LOGIC = CORE.logic;
  var COMP = CORE.composer;
  var LAYOUT = D.layout;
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
  var SLOT_NAME = {
    body: '正文', open: '開頭', status: '近況', memory: '提往事',
    reply: '回應上封', question: '提問', close: '結尾'
  };
  var HINT = {
    'hint.wait-busy': '她近來忙，等她有空再寫。',
    'hint.meet-first': '交情還淺，先多見幾面再寄信。',
    'hint.gap-gift': '才剛送過禮，過幾天再寄。'
  };
  var EMO_RE = /\{(smile|wink|sweat|think|sparkle|tea)\}/g;

  var BASE_SETTING = { seq: 1, season: 'spring', friendship: 50, trust: 40, mood: 'normal', events: [], playerAge: null, personAge: null };

  function freshState() {
    var settings = {}, boxes = {}, gain = {};
    PERSONS.forEach(function (p) {
      settings[p.id] = JSON.parse(JSON.stringify(BASE_SETTING));
      boxes[p.id] = { letters: [], recent: [], count: 0 };
      gain[p.id] = 0;
    });
    return {
      ui: { person: PERSONS[0].id, openSeq: null },
      settings: settings,
      boxes: boxes,
      gain: gain,
      seasonIndex: 0,
      seed: 20261228,
      counter: 0,
      thread: [],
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
      return { seq: l.seq, choice: l.choice === undefined ? undefined : l.choice };
    });
  }

  function composeNext(pid, seq, seed) {
    var box = S.boxes[pid];
    var rng = COMP.makeRedLetterRng(seed);
    return COMP.composeRedLetter({
      content: { sample: D.sample, segments: D.segments },
      situation: situationFor(pid, seq),
      history: historyOf(pid),
      recent: box.recent.slice(),
      rng: rng
    });
  }

  function arriveLetter(pid, seq) {
    var res = composeNext(pid, seq, nextSeed());
    var box = S.boxes[pid];
    box.letters.push({ seq: seq, result: res, choice: undefined, reactShown: false, opened: false, seed: S.counter });
    box.recent.push(res.segIds);
    if (box.recent.length > 4) box.recent.shift();
    box.count = Math.max(box.count, seq);
    S.stats.letters += 1;
    S.settings[pid].seq = seq + 1;
    return res;
  }

  function nextSeqOf(pid) {
    return S.boxes[pid].count + 1;
  }

  // ───── 動作 ─────

  function actionArrive() {
    var pid = S.ui.person;
    var seq = Math.max(1, S.settings[pid].seq || nextSeqOf(pid));
    if (S.boxes[pid].letters.some(function (l) { return l.seq === seq; })) seq = nextSeqOf(pid);
    arriveLetter(pid, seq);
    S.ui.openSeq = seq;
    S.preview = null;
    render();
  }

  function actionOpen(pid, seq) {
    S.ui.person = pid;
    S.ui.openSeq = seq;
    S.boxes[pid].letters.forEach(function (l) { if (l.seq === seq) l.opened = true; });
    S.preview = null;
    render();
  }

  function actionAnswer(pid, seq, idx) {
    var l = find(pid, seq);
    if (!l || l.choice !== undefined) return;
    l.choice = idx;
    S.thread.push({ kind: 'mine', pid: pid, seq: seq, text: l.result.choices[idx].choiceZh });
    render();
  }

  function find(pid, seq) {
    var arr = S.boxes[pid].letters;
    for (var i = 0; i < arr.length; i++) if (arr[i].seq === seq) return arr[i];
    return null;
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
        var react = l.result.choices[l.choice].reactZh;
        S.thread.push({ kind: 'react', pid: pid, seq: l.seq, text: react });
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
          S.thread.push({ kind: 'note', text: p.name + ' 回信了（' + decision.replyDays + ' 天後寄到；交情 +' + g.applied + '）' });
          arriveLetter(pid, nextSeqOf(pid));
        } else {
          S.stats.silent += 1;
          S.thread.push({ kind: 'note', text: p.name + ' 這季沒回信。' + HINT[decision.hint] });
        }
      });
    });
    S.preview = null;
    render();
  }

  function actionPreview() {
    var pid = S.ui.person;
    var l = S.ui.openSeq !== null ? find(pid, S.ui.openSeq) : null;
    var seq = l ? l.seq : nextSeqOf(pid);
    var res = composeNext(pid, seq, nextSeed());
    S.preview = { pid: pid, seq: seq, result: res };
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
      el.appendChild(typeof c === 'string' ? emoText(c) : c);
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

  function emoNode(name) {
    var span = document.createElement('span');
    span.className = 'emo';
    span.setAttribute('aria-label', name);
    span.innerHTML = '<svg viewBox="0 0 18 18" width="var(--emo-px)" height="var(--emo-px)" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round">' + EMO_SVG[name] + '</svg>';
    return span;
  }

  function emoText(text) {
    var frag = document.createDocumentFragment();
    var last = 0, m;
    EMO_RE.lastIndex = 0;
    while ((m = EMO_RE.exec(text)) !== null) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      frag.appendChild(emoNode(m[1]));
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  function paragraphs(text, cls) {
    return text.split('\n').filter(function (t) { return t.length; }).map(function (t) {
      return h('p', { cls: cls || 'para' }, [t]);
    });
  }

  function settingsPanel() {
    var pid = S.ui.person;
    var st = S.settings[pid];
    var openDetails = S.ui.settingsOpen !== false;
    var personSel = h('select', {
      on: { change: function (e) { S.ui.person = e.target.value; S.ui.openSeq = null; S.preview = null; render(); } }
    }, PERSONS.map(function (p) { return h('option', { value: p.id, selected: p.id === pid }, [p.name]); }));

    function num(label, key, min, max, extra) {
      return h('label', { cls: 'field' }, [label, h('input', Object.assign({
        type: 'number', min: min, max: max, value: st[key] === null ? '' : st[key],
        on: { change: function (e) {
          var v = e.target.value === '' ? null : Number(e.target.value);
          st[key] = v;
          render();
        } }
      }, extra || {}))]);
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

    return h('details', { cls: 'panel', open: openDetails, on: { toggle: function (e) { S.ui.settingsOpen = e.target.open; } } }, [
      h('summary', null, ['情況設定']),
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

  function letterCard(pid, l) {
    var res = l.result;
    var sender = personOf(pid).name;
    var head = h('div', { cls: 'letter-head' }, [sender + '　第 ' + l.seq + ' 封' + (res.mode === 'main' ? '（主線）' : '')]);
    // 依人物套用乙梅枝信箋與信尾貼圖（layout.letterArt；本輪只黃月英）
    var art = LAYOUT.letterArt;
    var artOn = !!(art && art.people[pid]);
    var paperOn = false; // 乙信箋 border-image 尚未跑通，暫關（只開貼圖）
    var stk = artOn ? window.RedLetterStickers.stickerForLetter({
      letterArt: art, personId: pid, seq: l.seq, text: res.text,
      personAge: S.settings[pid].personAge, canRomance: LOGIC.canRomance
    }) : null;
    var paper = h('div', { cls: 'paper her' + (paperOn ? ' art-b' : '') }, [head].concat(paragraphs(res.text)));
    if (stk) paper.appendChild(h('div', { cls: 'stk' }, [h('img', { src: 'assets/' + encodeURIComponent(stk.file), alt: stk.key, title: stk.key })]));
    var kids = [paper];

    if (l.choice === undefined) {
      kids.push(h('div', { cls: 'choices' }, res.choices.map(function (c, idx) {
        return h('button', { cls: 'btn choice', on: { click: function () { actionAnswer(pid, l.seq, idx); } } }, [c.choiceZh]);
      })));
    } else {
      kids.push(h('div', { cls: 'paper mine' }, [h('div', { cls: 'letter-head' }, ['你的回法']), res.choices[l.choice].choiceZh]));
    }

    var why = h('details', { cls: 'why' }, [h('summary', null, ['看這封怎麼拼的']),
      h('ol', null, res.lines.map(function (ln) {
        return h('li', null, [
          h('b', null, [SLOT_NAME[ln.slot] || ln.slot]), '　' + ln.segId + '　',
          h('span', { cls: 'muted' }, [ln.reason])
        ]);
      })),
      h('p', { cls: 'hint' }, [
        '信任 ' + res.trust + '；往事 ' + (res.usedEvents.length ? res.usedEvents.join('、') : '無') +
        '；放寬不重複 ' + res.recentRelaxed + '、語氣放寬 ' + res.toneFallback
      ])
    ]);
    kids.push(why);
    return h('section', { cls: 'letter', id: 'l-' + pid + '-' + l.seq }, kids);
  }

  function envelopeRow() {
    var pid = S.ui.person;
    var box = S.boxes[pid];
    if (box.letters.length === 0) return h('p', { cls: 'hint' }, ['還沒有來信。按下方「來一封信」開始。']);
    return h('div', { cls: 'mailbox' }, box.letters.map(function (l) {
      var cls = 'envelope' + (l.opened ? ' opened' : ' folded') + (l.choice !== undefined ? ' answered' : '');
      return h('button', { cls: cls, on: { click: function () { actionOpen(pid, l.seq); document.getElementById('l-' + pid + '-' + l.seq).scrollIntoView({ block: 'start' }); } } }, [
        '第 ' + l.seq + ' 封', h('span', { cls: 'tag' }, [l.choice !== undefined ? '已回' : (l.opened ? '已讀' : '未拆')])
      ]);
    }));
  }

  function threadView() {
    var pid = S.ui.person;
    var box = S.boxes[pid];
    var items = [];
    box.letters.forEach(function (l) {
      items.push(letterCard(pid, l));
      var kin = S.thread.filter(function (t) { return t.pid === pid && t.seq === l.seq && (t.kind === 'mine' || t.kind === 'react'); });
      kin.forEach(function (t) {
        items.push(h('div', { cls: t.kind === 'mine' ? 'bubble mine' : 'bubble her' }, [t.kind === 'mine' ? '你回：' : '她的反應：', t.text]));
      });
    });
    S.thread.filter(function (t) { return t.kind === 'note'; }).forEach(function (t) {
      items.push(h('p', { cls: 'note' }, [t.text]));
    });
    return items;
  }

  function previewView() {
    if (!S.preview || S.preview.pid !== S.ui.person) return null;
    var res = S.preview.result;
    return h('section', { cls: 'preview' }, [
      h('div', { cls: 'letter-head' }, ['比較稿（不寄出、不影響信箱）：第 ' + S.preview.seq + ' 封']),
      h('div', { cls: 'paper her' }, paragraphs(res.text)),
      h('details', { cls: 'why' }, [h('summary', null, ['比較稿怎麼拼的']),
        h('ol', null, res.lines.map(function (ln) { return h('li', null, [SLOT_NAME[ln.slot] || ln.slot, '　', h('span', { cls: 'muted' }, [ln.reason])]); }))])
    ]);
  }

  function render() {
    var pid = S.ui.person;
    var passLabel = '過一季（' + SEASONS[S.seasonIndex].label + '→' + SEASONS[(S.seasonIndex + 1) % 4].label + '）';
    var canPass = S.boxes[pid].letters.some(function (l) { return l.choice !== undefined && !l.reactShown; })
      || PERSONS.some(function (p) { return S.boxes[p.id].letters.some(function (l) { return l.choice !== undefined && !l.reactShown; }); });
    var root = h('div', { cls: 'wrap' }, [
      h('header', { cls: 'top' }, [h('h1', null, ['紅顏書信（試玩）']), h('span', { cls: 'muted' }, [SEASONS[S.seasonIndex].label + '季'])]),
      settingsPanel(),
      h('div', { cls: 'tabs' }, PERSONS.map(function (p) {
        return h('button', { cls: 'tab' + (p.id === pid ? ' on' : ''), on: { click: function () { S.ui.person = p.id; S.ui.openSeq = null; S.preview = null; render(); } } }, [p.name]);
      })),
      envelopeRow(),
      h('div', { cls: 'row' }, [
        h('button', { cls: 'btn', on: { click: actionArrive } }, ['來一封信']),
        h('button', { cls: 'btn ghost', on: { click: actionPreview } }, ['同樣情況再拼一封']),
        h('button', { cls: 'btn', disabled: !canPass, on: { click: actionPassSeason } }, [passLabel])
      ]),
      previewView(),
      h('div', { cls: 'thread' }, threadView()),
      h('footer', { cls: 'foot muted' }, ['離線試玩；內容為草稿，待 PM 審。'])
    ]);
    app.innerHTML = '';
    app.appendChild(root);
  }

  render();
})();
