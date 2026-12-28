// 第一年四季：開場 → 第一次出征 → 換季四次（含年終）。只按畫面按鈕。
module.exports = async (h) => {
  const names = () => h.clickables().map(([n]) => n.name);
  const desc = () => h.clickables().map(([n]) => n.name + (h.labelOf(n) ? '「' + h.labelOf(n).slice(0, 8) + '」' : '')).join(' ');
  const text = ([n]) => n.name + ' ' + h.labelOf(n);
  const tap = async (c) => { await h.tap(c[0], c[1]); await h.sleep(500); };
  const seen = new Set();
  const note = (tag) => { const sig = names().join(' ').replace(/\d+/g, '#'); if (!seen.has(sig)) { seen.add(sig); console.log('STEP new [' + tag + '] pages=' + h.pages().join(',') + ' :: ' + desc().slice(0, 500)); } };
  const atLobby = () => names().includes('BtnCatSortie') && !h.pages().length;
  const season = () => h.services().session.gameTime.totalSeasonsElapsed;
  const FORWARD = /BtnCloseOpeningLetter|BtnNextTutorial|知道|領取|收下|繼續|下一|確定|確認|開始|出陣|出戰|出發|迎戰|BtnConfirm|Confirm|Continue|Next|Claim|Accept|Done|Skip|略過|RewardScreen|完成|結束回合/i;
  const BACK = /BtnClose|關閉|返回|Close|Back|暫離|取消/i;
  // 盡量往前按；同一畫面按不動就換下一顆，換過一輪還不動就回報卡住
  const settle = async (tag, until, max) => {
    let last = '', same = 0; const trail = [];
    for (let i = 0; i < max; i++) {
      note(tag);
      if (until()) return true;
      const list = h.clickables().filter((c) => !/__ui-backdrop|TreasuryStatus|mind.mailbox/.test(c[0].name));
      if (!list.length) { await h.sleep(1500); if (!h.clickables().length) { console.log('STEP blank [' + tag + '] trail=' + trail.slice(-6).join('>')); return false; } continue; }
      const key = names().join(',') + h.labelOf(list[0][0]); same = key === last ? same + 1 : 0; last = key;
      const fw = list.filter((c) => FORWARD.test(text(c)) && !/Help|Shop|Back/i.test(c[0].name));
      const bk = list.filter((c) => BACK.test(text(c)));
      const pool = fw.length ? [...fw, ...bk] : bk.length ? bk : list;
      if (same > pool.length + list.length) { console.log('STEP stuck [' + tag + '] pages=' + h.pages().join(',') + ' trail=' + trail.slice(-6).join('>') + ' :: ' + desc().slice(0, 700)); return false; }
      const c = same < pool.length ? pool[same] : list[(same - pool.length) % list.length];
      trail.push(c[0].name); await tap(c);
    }
    console.log('STEP timeout [' + tag + '] trail=' + trail.slice(-10).join('>') + ' :: ' + desc().slice(0, 700)); return false;
  };
  const press = async (re, tag) => { const c = h.clickables().find((x) => re.test(text(x))); if (!c) { console.log('STEP missing [' + tag + '] ' + re + ' :: ' + desc().slice(0, 700)); return false; } await tap(c); note(tag); return true; };

  if (!(await settle('開場', atLobby, 40))) return;
  console.log('STEP ok 開場到大廳');
  // 替代：測試 stub 把隨包 first-year-flow.json 強制成 firstYearRework=false，這裡改用程式打開開關，再用正式的開場 API startNewGameWithStarters 開六少年新局
  const FY = require('../../assets/scripts/core/systems/FirstYearFlow');
  FY.configureFirstYearFlow({ firstYearRework: true });
  const gsx = JSON.parse(require('fs').readFileSync('assets/resources/data/generals.json', 'utf8'));
  await h.services().session.startNewGameWithStarters(101, Array.isArray(gsx) ? gsx : gsx.generals ?? Object.values(gsx));
  console.log('STEP substitute: configureFirstYearFlow(on) + startNewGameWithStarters -> fyOn=' + FY.isFirstYearReworkOn() + ' rework=' + h.services().session.isReworkSave());
  // SORTIE=1 只走出征（假引擎切不到戰場場景，走到要求載入戰場為止）；不帶就走換季四次
  if (process.env.SORTIE === '1') {
    const cc = require('cc'); let scene = '';
    for (const k of ['loadScene', 'preloadScene']) { const old = cc.director[k]; cc.director[k] = (n, ...rest) => { if (k === 'loadScene') scene = n; console.log('STEP ' + k + ' ' + n); return old.call(cc.director, n, ...rest); }; }
    if (!(await press(/BtnCatSortie/, '出征')) || !(await press(/BtnSub0/, '戰場'))) return;
    await settle('第一次出征', () => scene !== '', 80);
    console.log('END sortie scene=' + scene);
    return;
  }
  // 推進一季直到擋換季的彈窗（秋＝黃巾城郊，冬＝年關夜襲）出現；彈窗按鈕文字：前往／先回大廳
  const gateUp = () => h.services().session.seasonGateStageId() !== null;
  // 季初提案彈窗（btnProposalGo「前往」）不是擋換季的關：一律按「稍後再說」
  const dismiss = async () => { for (let i = 0; i < 4; i++) { const c = h.clickables().find((x) => x[0].name === 'btnProposalLater'); if (!c) break; console.log('STEP dismiss btnProposalLater'); await tap(c); } };
  { const S = h.services().session; console.log('STEP cfg=' + JSON.stringify(require('../../assets/scripts/core/systems/FirstYearFlow').firstYearFlowConfig()).slice(0,300)); console.log('STEP start roster=' + JSON.stringify(S._roster.getAll().map((x) => [x.id, x.hiddenFlags])).slice(0, 600) + ' fyOn=' + require('../../assets/scripts/core/systems/FirstYearFlow').isFirstYearReworkOn()); }
  for (let q = 1; q <= 6; q++) {
    await dismiss();
    if (!(await settle('回大廳' + q, atLobby, 60))) return;
    const before = season(); seen.clear();
    { const S = h.services().session, g = S.gameTime; console.log('STEP pre q=' + q + ' y=' + g.currentYear + ' s=' + g.currentSeason + ' gate=' + S.seasonGateStageId()); }
    if (!(await press(/「?推進一季/, '換季' + q))) return;
    await h.sleep(800);
    await dismiss();
    { const S = h.services().session, g = S.gameTime; console.log('STEP diag q=' + q + ' y=' + g.currentYear + ' s=' + g.currentSeason + ' total=' + g.totalSeasonsElapsed + ' gate=' + S.seasonGateStageId() + ' rework=' + S.isReworkSave() + ' roster=' + JSON.stringify(S._roster.getAll().map((x) => [x.id, x.hiddenFlags])).slice(0, 500) + ' fyOn=' + require('../../assets/scripts/core/systems/FirstYearFlow').isFirstYearReworkOn() + ' firstYearRework=' + S._firstYearRework + ' cleared=' + JSON.stringify(S._clearedStageIds)); }
    if (gateUp()) { console.log('STEP gate-up q=' + q + ' season=' + before + ' :: ' + desc().slice(0, 700)); break; }
    if (!(await settle('換季' + q, () => season() > before && atLobby(), 150))) { console.log('STEP season-state q=' + q + ' ' + before + '->' + season()); return; }
    console.log('STEP ok 第 ' + q + ' 次換季 ' + before + '->' + season());
  }
  if (!gateUp()) { console.log('STEP no-gate-shown season=' + season()); return; }
  if (!(await settle('gate前回大廳', atLobby, 40))) return;
  await dismiss();
  const S0 = h.services().session;
  console.log('STEP pre-gate-press y=' + S0.gameTime.currentYear + ' s=' + S0.gameTime.currentSeason + ' gate=' + S0.seasonGateStageId());
  if (!(await press(/「?推進一季/, '秋季推進'))) return;
  await h.sleep(800);
  { const out = []; const wk = (n) => { if (!n || n.active === false) return; const l = h.labelOf(n); if (l && /城郊|夜襲|黃巾|打贏|輸了|前往|先回/.test(l)) out.push(l); for (const c of n.children ?? []) wk(c); }; wk(h.L.node); console.log('STEP gate-texts :: ' + [...new Set(out)].join(' / ').slice(0, 600)); }
  console.log('STEP after-press-gate :: ' + desc().slice(0, 900));
  const goBtn = h.clickables().find((x) => /前往/.test(text(x)) && x[0].name !== 'btnProposalGo');
  if (!goBtn) { console.log('STEP gate-modal-missing'); return; }
  console.log('STEP gate-modal 前往 found name=' + goBtn[0].name);
  if (process.env.WIN === '1') {
    // 替代：假引擎打不了秋季黃巾戰，這裡直接把 yellow-turban-outskirts 寫進通關紀錄（程式設，非正常打贏），再看冬季夜襲關
    const SS = h.services().session; SS._clearedStageIds = ['yellow-turban-outskirts'];
    const gt = () => { const out = []; const wk = (n) => { if (!n || n.active === false) return; const l = h.labelOf(n); if (l && /夜襲|年關|黃巾|前往|先回/.test(l)) out.push(l); for (const c of n.children ?? []) wk(c); }; wk(h.L.node); return [...new Set(out)].join(' / ').slice(0, 400); };
    const back = h.clickables().find((x) => /先回大廳/.test(text(x))); if (back) await tap(back);
    for (let k = 1; k <= 3; k++) {
      await settle('冬前' + k, atLobby, 60); await dismiss();
      const g0 = SS.gameTime; console.log('STEP win pre k=' + k + ' s#=' + g0.currentSeason + ' gate=' + SS.seasonGateStageId());
      if (!(await press(/「?推進一季/, '冬推進' + k))) return;
      await h.sleep(800); await dismiss();
      if (SS.seasonGateStageId() !== null) { console.log('STEP winter-gate k=' + k + ' s#=' + SS.gameTime.currentSeason + ' gateId=' + SS.seasonGateStageId() + ' texts=' + gt()); await settle('冬夜襲前', atLobby, 60); await dismiss(); if (!(await press(/「?推進一季/, '夜襲推進'))) return; await h.sleep(800); console.log('STEP winter-modal texts=' + gt() + ' :: ' + desc().slice(0, 300)); const fb = h.clickables().find((x) => /前往/.test(text(x))); if (fb) { await tap(fb); await h.sleep(800); console.log('STEP winter after-前往 pages=' + h.pages().join(',')); } break; }
      console.log('STEP win no-gate k=' + k + ' s#=' + SS.gameTime.currentSeason);
    }
    return;
  }
  await tap(goBtn); await h.sleep(800);
  console.log('STEP after-前往 pages=' + h.pages().join(',') + ' :: ' + desc().slice(0, 700));
  if (process.env.GO === '1') {
    const cc = require('cc'); let scene = '';
    const old = cc.director.loadScene; cc.director.loadScene = (n, ...r) => { scene = n; console.log('STEP loadScene ' + n); return old.call(cc.director, n, ...r); };
    const ok = await press(/BtnConfirmSortie/, '出陣');
    await settle('出陣後', () => scene !== '', 20);
    console.log('END 出陣 pressed=' + ok + ' scene=' + scene + ' pages=' + h.pages().join(','));
  }
  console.log('END gate-reached season#=' + S0.gameTime.currentSeason + ' gateId=' + S0.seasonGateStageId());
};
