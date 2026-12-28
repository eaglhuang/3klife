// 第二年「六少年都沒入學」複查（改寫自 walk-year2.js）。
// 跑法同 walk-year2.js，腳本路徑換成 docs/cloud-drivers/walk-year2-noacademy.js。
// 環境變數：SEED=n（假引擎種子）、FLAGS=1（打開年二相關預設關開關，預設 0＝隨包設定）、FORCE=1（換季亂數固定回 0，看機率事件長相）、CROWD=0
// 與原版差異：每季重新記字串（不只記第一次）、直接讀換季回傳值與信箱紀要、逐季開信箱與點少年。
// 再加：回掉諸侯來訪、自己推大廳 0.4 秒巡檢（假引擎的 schedule 是空的；TICK=0 關掉）、第一年真的推進三季（JUMP=1 改回撥時鐘）。
// 替代手法：第一年兩關劇情戰直接記為已通關（沒有真的打）。不改任何資料檔。
module.exports = async (h) => {
  const root = require('path').resolve(__dirname, '../..');
  const req = (p) => require(root + '/' + p);
  const cc = require('cc');
  const MODE = process.env.MODE || 'lobby';
  const ses = () => h.services().session;
  const i18n = h.services().i18n;

  if (process.env.FLAGS === '1') {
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
  if (process.env.FLAGS === '1' && process.env.TEXT !== '0' && table) {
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
  const atLobby = () => names().includes('BtnCatSortie') && !h.pages().length && !names().some((n) => /lordVisit\.option/.test(n));
  const season = () => ses().gameTime.totalSeasonsElapsed;
  const FORWARD = /BtnCloseOpeningLetter|BtnNextTutorial|知道|領取|收下|繼續|下一|確定|確認|開始|BtnConfirm|Confirm|Continue|Next|Claim|Accept|Done|Skip|略過|RewardScreen|完成|結束回合/i;
  const BACK = /BtnClose|關閉|返回|Close|Back|暫離|取消|稍後|晚點/i;
  const settle = async (until, max) => {
    let last = '', same = 0; const trail = [];
    for (let i = 0; i < max; i++) {
      scan();
      if (until()) return true;
      const list = h.clickables().filter((c) => !/__ui-backdrop|TreasuryStatus|mind.mailbox/.test(c[0].name) && !(MODE === 'lobby' && /Enroll|BtnCatNurture|OpenSortie|crowd-/.test(c[0].name)));
      // 原版走不掉的兩種窗：諸侯來訪（按「先不理」）、性格事件（按最後一個選項）；不關掉，後面的換季窗全排在它後面
      const lord = list.find(([n]) => /lordVisit\.option2/.test(n.name));
      if (lord) { console.log('STEP 回掉諸侯來訪 [' + where + ']'); await h.tap(lord[0], lord[1]); await h.sleep(900); continue; }
      const skip = list.find(([n]) => /先不理|不理會|暫不/.test(h.labelOf(n)) && !/lordVisit/.test(n.name));
      if (skip) { console.log('STEP 守城窗選不理 [' + where + '] ' + h.labelOf(skip[0])); await h.tap(skip[0], skip[1]); await h.sleep(900); continue; }
      if (!list.length) { await h.sleep(1500); if (!h.clickables().length) { console.log('STEP blank [' + where + '] pages=' + h.pages().join(',') + ' trail=' + trail.slice(-6).join('>')); return false; } continue; }
      const key = names().join(',') + h.labelOf(list[0][0]); same = key === last ? same + 1 : 0; last = key;
      const fw = list.filter((c) => FORWARD.test(text(c)) && !/Help|Shop|Back/i.test(c[0].name));
      const bk = list.filter((c) => BACK.test(text(c)));
      const pool = fw.length ? [...fw, ...bk] : bk.length ? bk : list;
      if (same > pool.length + list.length) { console.log('STEP stuck [' + where + '] pages=' + h.pages().join(',') + ' trail=' + trail.slice(-6).join('>') + ' :: ' + desc().slice(0, 700)); return false; }
      const c = same < pool.length ? pool[same] : list[(same - pool.length) % list.length];
      console.log('CLICK [' + where + '] ' + c[0].name + '「' + h.labelOf(c[0]).slice(0, 14) + '」');
      trail.push(c[0].name + '「' + h.labelOf(c[0]).slice(0, 8) + '」'); await h.tap(c[0], c[1]); await h.sleep(500);
    }
    console.log('STEP timeout [' + where + '] trail=' + trail.slice(-10).join('>') + ' :: ' + desc().slice(0, 700)); return false;
  };
  const find = (re) => h.clickables().find((x) => re.test(x[0].name));
  const back = async () => { for (let i = 0; i < 6 && (h.pages().length || !names().includes('BtnCatSortie')); i++) { const c = h.clickables().find((x) => /BtnClose|BtnBack|^Back|Close|返回|關閉|知道|稍後|晚點/i.test(text(x))); if (!c) break; await h.tap(c[0], c[1]); await h.sleep(400); } };

  // 假引擎的 schedule() 是空的：大廳每 0.4 秒的巡檢（自動跳窗佇列、來訪補開、排隊視窗）要自己推
  if (process.env.TICK !== '0') setInterval(() => { try { h.L._tickOverlayRules(); } catch (e) { console.log('STEP tick ' + e.message); } }, 400);
  if (!(await settle(atLobby, 40))) return;
  // 第一年：JUMP=1 照原版直接撥到冬天（少年只長一季）；預設改成真的推進三季，年齡跟正常玩一樣
  if (process.env.JUMP === '1') ses()._clock.restore({ ...ses().gameTime, currentYear: 1, currentSeason: 4, totalSeasonsElapsed: 3 });
  for (const id of ['yellow-turban-outskirts', 'first-year-winter-raid']) ses()._clearedStageIds.push(id);
  const youth = req('assets/resources/data/first-year-flow.json').youthIds;
  if (process.env.FORCE === '1') { ses()._governanceEventRandom = () => 0; ses()._seasonEventRandom = () => 0; }

  let payload = null;
  { const old = ses().advanceSeason.bind(ses()); ses().advanceSeason = async (...a) => (payload = await old(...a)); }
  const seenNote = new Set();
  const j = (x, n = 700) => { try { return JSON.stringify(x).slice(0, n); } catch (e) { return 'ERR ' + e.message; } };
  const safe = (f) => { try { return f(); } catch (e) { return 'ERR ' + e.message; } };
  const dumpState = (label) => {
    console.log('AGES [' + label + '] ' + ses().roster.map((g) => g.id + ':' + g.age).join(' '));
    for (const [k, v] of Object.entries(payload || {})) if (v && !(Array.isArray(v) && !v.length)) console.log('PAY [' + label + '] ' + k + ' = ' + j(v, 500));
    for (const n of safe(() => ses().seasonDigest) || []) if (!seenNote.has(n.id)) { seenNote.add(n.id); console.log('MAIL [' + label + '] ' + n.id + ' ' + j(n.args, 900)); }
    console.log('STATE [' + label + '] seasonEvent=' + j(safe(() => ses().pendingSeasonEvent)));
    console.log('STATE [' + label + '] personality=' + j(safe(() => ses()._seasonPersonality?.pending)));
    console.log('STATE [' + label + '] governance=' + j(safe(() => ses().governanceEventNotice)));
    console.log('STATE [' + label + '] stories=' + j(safe(() => ses().pendingSeasonStories())));
    console.log('STATE [' + label + '] idle=' + j(safe(() => ses().idleProposalIds().map((id) => ses().idleProposalView(id)?.text))));
    console.log('STATE [' + label + '] lordDefense=' + j(safe(() => ses().pendingLordDefense())));
    console.log('STATE [' + label + '] lordNotice=' + j(safe(() => ({ encounters: h.L._defenseEncounters.length, due: h.L._lordDefenseDue(), unseen: h.L._lordAttackDue() }))));
    console.log('STATE [' + label + '] autoPopups=' + j(safe(() => ({ run: h.L._autoPopups && { left: h.L._autoPopups._steps.map((s) => s.id), cur: h.L._autoPopups._current?.id, shown: h.L._autoPopups._shown, cap: h.L._autoPopups._cap }, pending: h.L._seasonFlowPending, queue: !!h.L._seasonPopupQueue }))));
    console.log('STATE [' + label + '] blockers=' + j(safe(() => ({ modalsIdle: h.L._eventModals.isIdle(), prisoner: h.L._prisonerShowing(), epiphany: h.L._epiphanyCard?.asking, hosts: h.L._activeCanvasHostNames(), ceremonyYear: h.L._pendingCeremonyYear }))));
    console.log('STATE [' + label + '] lineage=' + j(safe(() => ses().pendingLineageMilestone)) + ' marriage=' + j(safe(() => h.L._marriageProposal?.hasPending())) + ' matchmakerNotice=' + !!payload?.matchmakerOfferNotice);
    console.log('STATE [' + label + '] guideQueue=' + j(safe(() => h.L._guideQueue.getAll().map((g) => [g.id, g.priority, g.guideSpeech])), 900));
    console.log('STATE [' + label + '] requests=' + j(safe(() => ses().mind.openRequests?.() ?? ses().mind.pendingRequests?.()), 900));
  };
  const allText = () => texts().map(([t]) => t).join(' ｜ ');
  const probe = async (label) => {
    where = label + ' 信箱';
    const box = h.clickables().find(([n]) => /mind\.mailbox/.test(n.name));
    if (box) {
      const before = new Set(texts().map(([t]) => t));
      await h.tap(box[0], box[1]); await h.sleep(900);
      console.log('BOX [' + label + '] ' + texts().map(([t]) => t).filter((t) => !before.has(t)).join(' ｜ ').slice(0, 1800));
      console.log('BOXBTN [' + label + '] ' + desc().slice(0, 500));
      await back();
    } else console.log('BOX [' + label + '] 大廳找不到信箱鈕 :: ' + names().filter((n) => /mind|mail|Mail/.test(n)).join(' '));
    if (process.env.CROWD === '0') return;
    where = label + ' 點少年';
    for (const id of names().filter((n) => /^crowd-/.test(n))) {
      const c = find(new RegExp('^' + id + '$')); if (!c) continue;
      const before = new Set(texts().map(([t]) => t));
      await h.tap(c[0], c[1]); await h.sleep(900);
      console.log('CROWD [' + label + '] ' + id + ' :: ' + (texts().map(([t]) => t).filter((t) => !before.has(t)).join(' ｜ ').slice(0, 500) || '無新字') + ' pages=' + h.pages().join(','));
      await back();
    }
  };
  const advance = async (label) => {
    where = label + ' 回大廳'; if (!(await settle(atLobby, 60))) return false;
    const before = season(); said.clear(); payload = null;
    const c = h.clickables().find((x) => /推進一季/.test(text(x))); if (!c) { console.log('STEP missing 推進一季'); return false; }
    where = label; await tap(c);
    if (!(await settle(() => season() > before && atLobby(), 150))) { console.log('STEP season-state ' + before + '->' + season()); return false; }
    await h.sleep(2500); await settle(atLobby, 40); scan();
    console.log('STEP ok ' + label + ' ' + j(ses().gameTime));
    return true;
  };
  if (process.env.JUMP !== '1') for (const label of ['第一年夏', '第一年秋', '第一年冬']) if (!(await advance(label))) return;
  seenNote.clear(); for (const n of ses().seasonDigest || []) seenNote.add(n.id);
  for (const [label, last] of [['第二年春'], ['第二年夏'], ['第二年秋'], ['第二年冬'], ['第三年春', 1]]) {
    if (!(await advance(label))) break;
    dumpState(label); await probe(label);
    console.log('HALL [' + label + '] ' + allText().slice(0, 900));
  }
  console.log('END seed=' + (process.env.SEED ?? 1) + ' leaks=' + leaks.size);
};
