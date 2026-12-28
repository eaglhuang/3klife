// 年終守城會不會卡死：MODE=vit0|captive|busy|nurture|one|cancel。先跑 build-walk.py。假引擎；名冊狀態由腳本直接改（替代）。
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
  // 年終守城「無人可派／只剩一人」：第 4 次推進前把名冊改成 MODE 指定的狀態（替代：直接改記憶體，不寫存檔欄位）
  let params = null;
  h.services().scene.switchScene = (n, p) => { console.log('STEP switchScene ' + n + ' encounter=' + p?.encounterId); params = p; };
  setInterval(() => { try { h.L._tickOverlayRules(); } catch (e) { console.log('STEP threw tick ' + e.message); } }, 400);
  const S = () => h.services().session;
  for (let q = 1; q <= 3; q++) {
    if (!(await settle('回大廳' + q, atLobby, 60))) return;
    const before = season(); seen.clear();
    if (!(await press(/「?推進一季/, '換季' + q))) return;
    if (!(await settle('換季' + q, () => season() > before && atLobby(), 150))) return;
  }
  if (!(await settle('回大廳4', atLobby, 60))) return;
  await h.sleep(3000);
  const mode = process.env.MODE || 'vit0';
  const all = S()._roster.getAll();
  if (mode === 'vit0') all.forEach((g) => { g.vitality = 0; });
  if (mode === 'captive') all.forEach((g) => { g.captivity = { nationId: 'x' }; });
  if (mode === 'busy') S().hallBusyGeneralIds = () => all.map((g) => g.id);
  if (mode === 'nurture') S()._nurturingIds = () => all.map((g) => g.id);
  // 只剩名冊最後一人能出戰（通常不是大廳原本選的主將）
  if (mode === 'one') { const keep = S().getDeployableGenerals().at(-1).id; all.forEach((g) => { if (g.id !== keep) g.vitality = 0; }); }
  S()._roster.replaceAll(all);
  const state = () => 'year=' + S().gameTime.currentYear + ' season=' + S().gameTime.currentSeason + ' due=' + S().isYearEndDefenseDue() + ' deployable=' + S().getDeployableGenerals().map((g) => g.id).join(',') + ' roster=' + all.length;
  console.log('STEP before mode=' + mode + ' ' + state());
  const year0 = S().gameTime.currentYear;
  seen.clear(); if (!(await press(/「?推進一季/, '年終換季'))) return;
  await h.sleep(3000);
  console.log('STEP modal ' + desc().slice(0, 300));
  if (mode === 'cancel') {
    const c = h.clickables().find((x) => x[0].name === 'BtnCloseSortie'); await tap(c); await h.sleep(2000);
    console.log('STEP after-cancel prep=' + !!h.L._yearEndPrep + ' ' + state() + ' lobby=' + atLobby());
    await press(/「?推進一季/, '再推一次'); await h.sleep(3000);
    console.log('END cancel prep=' + !!h.L._yearEndPrep + ' confirm=' + names().includes('BtnConfirmSortie') + ' ' + state());
    return;
  }
  if (mode !== 'one') {
    // 先按「先回大廳」，再推一次，確認彈窗會再出現、不會鎖死
    if (await press(/先回大廳/, '先回大廳')) { await h.sleep(1500); console.log('STEP after-cancel ' + state()); await press(/「?推進一季/, '再推一次'); await h.sleep(2000); console.log('STEP modal2 ' + desc().slice(0, 300)); }
    if (!(await press(/照樣換季/, '照樣換季'))) return;
    for (let i = 0; i < 120 && S().gameTime.currentYear === year0; i++) await h.sleep(500);
    console.log('END ' + mode + ' ' + state() + ' result=' + JSON.stringify(S().yearEndDefenseResult ?? S()._yearEndDefenseResult));
    return;
  }
  for (let i = 0; i < 30 && !params; i++) {
    const list = h.clickables();
    const c = list.find((x) => /^BtnConfirmSortie$/.test(x[0].name)) || list.find((x) => /確認出戰|出陣|迎戰|BtnConfirm/.test(x[0].name + h.labelOf(x[0]))) || list.find((x) => !/SkillExplain|Tab_|BtnPick|BtnMore|BtnClose|BtnBest/.test(x[0].name) && FORWARD.test(text(x)));
    if (!c) { await h.sleep(1000); continue; }
    console.log('STEP press ' + c[0].name + ' ' + h.labelOf(c[0]).slice(0, 12)); await tap(c); await h.sleep(1500);
  }
  console.log('END one switchScene=' + !!params + ' ' + state() + ' player=' + JSON.stringify(params?.playerGeneralId ?? params?.generalId ?? null));
};
