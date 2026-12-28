// 第二年走查：只按畫面按鈕。
//   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./docs/cloud-drivers/walk-year2-preload.js -r ./tests/register-tsconfig-test-paths.js \
//     --project tsconfig.test.json tests/scene-smoke/walk.ts docs/cloud-drivers/walk-year2.js
// 環境變數：MODE=lobby（預設，第二年春→第三年春四次換季，順便逛大廳）｜academy（第二年春入學，走完學府回合）
//   FLAGS=0 不開任何預設關的開關；TEXT=0 開開關但不注入劇情信文字。
// 替代手法（不是正常玩到的）：第一年只走開場，之後用程式把時鐘撥到第一年冬、把兩關劇情戰記為已通關，
// 再按「推進一季」進第二年春；開關在記憶體裡打開；劇情信文字從 i18n-requests 塞進翻譯快取。不改任何資料檔。
module.exports = async (h) => {
  const root = require('path').resolve(__dirname, '../..');
  const req = (p) => require(root + '/' + p);
  const cc = require('cc');
  const MODE = process.env.MODE || 'lobby';
  const ses = () => h.services().session;
  const i18n = h.services().i18n;

  if (process.env.FLAGS !== '0') {
    for (const f of ['year2-letters', 'academy-affixes', 'academy-aptitude', 'academy-bond-ring-training', 'academy-challenge-affixes',
      'academy-cohort-carryover', 'academy-hidden-events', 'academy-season-challenge-rules', 'academy-secret-grant-events', 'academy-support-bond-chains']) {
      req('assets/resources/data/' + f + '.json').enabled = true;
    }
    const w = req('assets/scripts/ui/core/AcademyPopupWire');
    try { w.ACADEMY_EVENT_POPUP_ENABLED = true; w.ACADEMY_MIDTERM_SCREEN_ENABLED = true; } catch (e) { console.log('FLAG popup set failed ' + e.message); }
    console.log('FLAG popup=' + w.ACADEMY_EVENT_POPUP_ENABLED + ',' + w.ACADEMY_MIDTERM_SCREEN_ENABLED);
  }
  const table = i18n.cache.get(i18n._locale)?.strings;
  console.log('I18N locale=' + i18n._locale + ' keys=' + Object.keys(table || {}).length);
  if (process.env.FLAGS !== '0' && process.env.TEXT !== '0' && table) {
    let n = 0;
    for (const r of req('i18n-requests/PROG-story-lines-1229b.json').requests) if (r.key.startsWith('ui.year2_letter.')) { table[r.key] = r.zhTW; n++; }
    console.log('I18N injected year2_letter=' + n);
  }
  // 缺翻譯紀錄（畫面退回程式內原文，或直接露鍵）
  const missing = new Set();
  for (const fn of ['t', 'tr']) { const old = i18n[fn].bind(i18n); i18n[fn] = (k, ...a) => { if (table && table[k] === undefined && !missing.has(k)) missing.add(k); return old(k, ...a); }; }

  let scene = '';
  for (const k of ['loadScene', 'preloadScene']) { const old = cc.director[k]; cc.director[k] = (n, ...rest) => { if (k === 'loadScene') scene = n; console.log('STEP ' + k + ' ' + n); return old.call(cc.director, n, ...rest); }; }

  // 掃畫面上所有看得到的 Label／RichText
  const texts = () => {
    const out = [];
    const walk = (n) => { if (n.active === false) return; for (const c of n._components.values()) if (typeof c.string === 'string' && c.string.trim()) out.push([c.string.replace(/\s+/g, ' ').trim(), n.name]); for (const c of n.children) walk(c); };
    walk(h.L.node.parent);
    return out;
  };
  const KEY = /(^|[^\w./])([a-z][A-Za-z0-9_]*(\.[A-Za-z0-9_-]+){2,})(?![\w/])|\{\d\}|\{@/;
  const leaks = new Set(), said = new Set();
  let where = '開場';
  const scan = () => {
    const fresh = [];
    for (const [s, node] of texts()) {
      if (KEY.test(s) && !leaks.has(s)) { leaks.add(s); console.log('LEAK [' + where + '] node=' + node + ' :: ' + s.slice(0, 160)); }
      const sig = s.replace(/\d+/g, '#');
      if (!said.has(sig)) { said.add(sig); fresh.push(s.slice(0, 90)); }
    }
    if (fresh.length) console.log('TEXT [' + where + '] pages=' + h.pages().join(',') + ' :: ' + fresh.join(' ｜ ').slice(0, 1200));
  };

  const names = () => h.clickables().map(([n]) => n.name);
  const text = ([n]) => n.name + ' ' + h.labelOf(n);
  const desc = () => h.clickables().map(([n]) => n.name + (h.labelOf(n) ? '「' + h.labelOf(n).slice(0, 8) + '」' : '')).join(' ');
  const tap = async (c) => { await h.tap(c[0], c[1]); await h.sleep(400); scan(); };
  const atLobby = () => names().includes('BtnCatSortie') && !h.pages().length;
  const season = () => ses().gameTime.totalSeasonsElapsed;
  const FORWARD = /BtnCloseOpeningLetter|BtnNextTutorial|知道|領取|收下|繼續|下一|確定|確認|開始|BtnConfirm|Confirm|Continue|Next|Claim|Accept|Done|Skip|略過|RewardScreen|完成|結束回合/i;
  const BACK = /BtnClose|關閉|返回|Close|Back|暫離|取消|稍後|晚點/i;
  const settle = async (until, max) => {
    let last = '', same = 0; const trail = [];
    for (let i = 0; i < max; i++) {
      scan();
      if (until()) return true;
      const list = h.clickables().filter((c) => !/__ui-backdrop|TreasuryStatus|mind.mailbox/.test(c[0].name) && !(MODE === 'lobby' && /Enroll|BtnCatNurture|OpenSortie|crowd-/.test(c[0].name)));
      if (!list.length) { await h.sleep(1500); if (!h.clickables().length) { console.log('STEP blank [' + where + '] pages=' + h.pages().join(',') + ' trail=' + trail.slice(-6).join('>')); return false; } continue; }
      const key = names().join(',') + h.labelOf(list[0][0]); same = key === last ? same + 1 : 0; last = key;
      const fw = list.filter((c) => FORWARD.test(text(c)) && !/Help|Shop|Back/i.test(c[0].name));
      const bk = list.filter((c) => BACK.test(text(c)));
      const pool = fw.length ? [...fw, ...bk] : bk.length ? bk : list;
      if (same > pool.length + list.length) { console.log('STEP stuck [' + where + '] pages=' + h.pages().join(',') + ' trail=' + trail.slice(-6).join('>') + ' :: ' + desc().slice(0, 700)); return false; }
      const c = same < pool.length ? pool[same] : list[(same - pool.length) % list.length];
      trail.push(c[0].name + '「' + h.labelOf(c[0]).slice(0, 8) + '」'); await h.tap(c[0], c[1]); await h.sleep(500);
    }
    console.log('STEP timeout [' + where + '] trail=' + trail.slice(-10).join('>') + ' :: ' + desc().slice(0, 700)); return false;
  };
  const find = (re) => h.clickables().find((x) => re.test(x[0].name));
  const back = async () => { for (let i = 0; i < 6 && (h.pages().length || !names().includes('BtnCatSortie')); i++) { const c = h.clickables().find((x) => /BtnClose|BtnBack|^Back|Close|返回|關閉|知道|稍後|晚點/i.test(text(x))); if (!c) break; await h.tap(c[0], c[1]); await h.sleep(400); } };

  const tour = async () => {
    for (const cat of names().filter((n) => /^BtnCat/.test(n))) {
      await back(); const c = find(new RegExp('^' + cat + '$')); if (!c) continue;
      where = '大廳逛:' + cat; await tap(c);
      const subs = names().filter((n) => /^BtnSub\d|^hub\./.test(n));
      console.log('TOUR ' + cat + ' subs=' + h.clickables().filter(([n]) => subs.includes(n.name)).map(([n]) => n.name + '「' + h.labelOf(n) + '」').join(' '));
      for (const sub of subs) {
        await back(); const a = find(new RegExp('^' + cat + '$')); if (a) { await h.tap(a[0], a[1]); await h.sleep(400); }
        const b = h.clickables().find(([n]) => n.name === sub); if (!b) continue;
        where = '大廳逛:' + cat + '>' + (h.labelOf(b[0]) || sub); const before = scene; await tap(b); await h.sleep(600); scan();
        console.log('TOUR ' + where + ' pages=' + h.pages().join(',') + (scene !== before ? ' loadScene=' + scene : '') + ' clickables=' + names().length);
      }
      await back();
    }
    await back();
  };

  if (!(await settle(atLobby, 40))) return;
  console.log('STEP ok 開場到大廳 rework=' + ses().isReworkSave() + ' time=' + JSON.stringify(ses().gameTime));

  // 替代：撥到第一年冬，劇情戰記為通關
  ses()._clock.restore({ ...ses().gameTime, currentYear: 1, currentSeason: 4, totalSeasonsElapsed: 3 });
  for (const id of ['yellow-turban-outskirts', 'first-year-winter-raid']) ses()._clearedStageIds.push(id);
  const youth = req('assets/resources/data/first-year-flow.json').youthIds;
  console.log('STEP roster youths=' + youth.map((id) => { const g = ses().roster.find((m) => m.id === id); return id + ':' + (g ? g.age : '無'); }).join(' '));

  const advance = async (label) => {
    where = label + ' 回大廳'; if (!(await settle(atLobby, 60))) return false;
    const before = season();
    const c = h.clickables().find((x) => /推進一季/.test(text(x))); if (!c) { console.log('STEP missing 推進一季 :: ' + desc().slice(0, 700)); return false; }
    where = label; await tap(c);
    if (!(await settle(() => season() > before && atLobby(), 150))) { console.log('STEP season-state ' + before + '->' + season() + ' scene=' + scene); return false; }
    console.log('STEP ok ' + label + ' ' + JSON.stringify(ses().gameTime));
    return true;
  };

  if (!(await advance('跨年→第二年春'))) return;
  await h.sleep(2000); scan();
  console.log('STEP lobby-buttons ' + desc().slice(0, 900));

  // 春天大廳：點一下站在廳上的少年，看主動來找的台詞有沒有出來
  where = '第二年春 點少年';
  for (const id of names().filter((n) => /^crowd-/.test(n))) {
    const c = find(new RegExp('^' + id + '$')); if (!c) continue;
    await tap(c); await h.sleep(800); scan();
    const hit = texts().map(([t]) => t).find((t) => /主動來找/.test(t));
    console.log('STEP tap ' + id + ' youth-visit=' + (hit || '無'));
    if (hit) break;
  }
  if (MODE === 'lobby') {
    for (const label of ['第二年春→夏', '第二年夏→秋', '第二年秋→冬', '第二年冬→第三年春']) {
      if (!(await advance(label))) break;
      await h.sleep(1500); where = label + ' 大廳'; scan();
      console.log('STEP lobby-buttons ' + label + ' ' + desc().slice(0, 900));
    }
    // 逛大廳放最後：培育會直接開入學頁，先逛會干擾換季
    if (process.env.TOUR !== '0') { await settle(atLobby, 40); await tour(); }
  } else {
    await back();
    if (!ses().getItemCount?.('ITEM_ADMISSION_TOKEN')) { await ses().addItem('ITEM_ADMISSION_TOKEN', 1); console.log('STEP 替代：補一枚入學令'); }
    where = '學府入學'; const nur = find(/BtnCatNurture/); if (nur) await tap(nur);
    const ac = find(/hub\.nurture\.academy$/); console.log('STEP academy-entry ' + (ac ? h.labelOf(ac[0]) : '無') + ' :: ' + desc().slice(0, 400)); if (ac) await tap(ac);
    for (let n = 0; n < 3 && !h.snap(); n++) { const c = find(/^AcEnrollConfirm$/); if (c) await tap(c); await h.sleep(2500); scan(); }
    if (!h.snap()) { console.log('END enroll-failed notice=' + h.flow._notice + ' :: ' + desc().slice(0, 900)); }
    else {
      let same = 0, last = '', trail = [], k = 0, lastTurn = -1, letters = new Set();
      for (let i = 0; i < 900; i++) {
        const s = h.snap(), mode = h.flow._mode, list = h.clickables(), nm = list.map(([n]) => n.name);
        where = '學府 t=' + s?.currentTurn + ' ' + mode + '/' + (s?.pendingInterrupt || '-'); scan();
        if (s && s.currentTurn !== lastTurn) { lastTurn = s.currentTurn; }
        if (nm.some((n) => /btnLetter/.test(n)) && !letters.has(s?.currentTurn + nm.join())) { letters.add(s?.currentTurn + nm.join()); console.log('LETTER t=' + s?.currentTurn + ' :: ' + desc().slice(0, 300)); }
        const key = mode + '|' + s?.currentTurn + '|' + s?.pendingInterrupt + '|' + nm.join(',');
        same = key === last ? same + 1 : 0; last = key;
        if (!h.pages().some((p) => /Academy/i.test(p)) && !nm.some((n) => /Ac|Wide|Session|UiPopup|Rival|Festival|Grad|Result|Review|Event|Letter/i.test(n))) { h.dump('STEP left-academy t=' + s?.currentTurn + ' trail=' + trail.slice(-5).join('>')); break; }
        if (same >= 6) { h.dump('STEP stuck t=' + s?.currentTurn + ' pending=' + s?.pendingInterrupt + ' trail=' + trail.slice(-5).join('>')); break; }
        const pick = (re) => { const m = list.filter(([n]) => re.test(n.name)); return m.length ? m[same % m.length] : null; };
        let c = pick(/^btnLetterOption/) || pick(/^(Btn)?(Ac|Wide|Session)?Confirm$|^WideNext$/i)
          || pick(/^(?!.*(Enroll|Back|Leave|Shop|Help|Menu|Outing|Prev|Ledger|Formation|Decline)).*(Confirm|Continue|Next|Claim|Accept|Close|Done|Skip|Ok$|Go$)/i)
          || pick(/Option|Choice|EventBtn|AcEvent|PickA|BtnA$/i);
        if (!c && nm.includes('MobilePanel0')) c = list.filter(([n]) => /^MobilePanel/.test(n.name))[(k++) % 2];
        if (!c && nm.includes('WideTrain')) c = (k++ % 2 === 0) ? pick(/^SessionCourse/) : ((s?.stamina ?? 100) < 35 || k % 8 === 7 ? pick(/^WideRest$/) : pick(/^WideTrain$/));
        if (!c) { const rest = list.filter(([n]) => !/Back|Leave|Shop|Help|Menu|Outing|Prev|Ledger|Formation|Decline|backdrop/i.test(n.name)); c = rest[(i + same) % Math.max(1, rest.length)] || list[i % list.length]; }
        if (!c) { await h.sleep(1500); continue; }
        if (nm.includes('EventConfirm')) { const o = pick(/^EventOptA$/); if (o) await tap(o); c = find(/^EventConfirm$/) || c; }
        if (nm.includes('AcademyInterruptConfirm')) { const o = list.find(([n]) => /^AcademyInterruptOption/.test(n.name)); if (o) await tap(o); c = find(/^AcademyInterruptConfirm$/) || c; }
        if (nm.includes('WideCard0') && nm.includes('WidePanel0')) { const full = () => { const p = find(/^WidePanel0$/); const m = p && (p[0].children ?? []).map((x) => h.labelOf(x)).join(' ').match(/(\d+)\/(\d+)/); return !m || m[1] === m[2]; }; for (let j = 0; j < 8 && !full(); j++) { const card = h.clickables().find(([n]) => n.name === 'WideCard' + (j % 4)); if (card) await tap(card); } c = find(/^WidePanel0$/) || c; }
        trail.push(c[0].name); await tap(c);
        if (h.snap()?.graduated && h.flow._mode === 'graduated') { where = '學府結業'; console.log('STEP graduated-screen t=' + h.snap().currentTurn); for (let j = 0; j < 12; j++) { const b = h.clickables().find(([n]) => /Confirm|Continue|Next|Close|Done|Claim/i.test(n.name)); if (!b) break; await tap(b); } break; }
      }
      const e = h.snap(); h.dump('END turn=' + e?.currentTurn + ' grad=' + !!e?.graduated + ' pending=' + e?.pendingInterrupt);
      console.log('SEEN ' + JSON.stringify(Object.keys(ses().storyAuthority().meta().seen).filter((x) => /YEAR2|SEASON/.test(x))));
    }
    if (h.snap()?.graduated !== false) { where = '結業後大廳'; await settle(atLobby, 40); console.log('STEP after-academy time=' + JSON.stringify(ses().gameTime)); }
  }
  console.log('MISSING-KEYS ' + missing.size + ' ' + [...missing].join(' '));
  console.log('END ' + MODE + ' leaks=' + leaks.size);
};
