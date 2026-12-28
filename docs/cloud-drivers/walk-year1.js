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
  // SORTIE=1 只走出征（假引擎切不到戰場場景，走到要求載入戰場為止）；不帶就走換季四次
  if (process.env.SORTIE === '1') {
    const cc = require('cc'); let scene = '';
    for (const k of ['loadScene', 'preloadScene']) { const old = cc.director[k]; cc.director[k] = (n, ...rest) => { if (k === 'loadScene') scene = n; console.log('STEP ' + k + ' ' + n); return old.call(cc.director, n, ...rest); }; }
    if (!(await press(/BtnCatSortie/, '出征')) || !(await press(/BtnSub0/, '戰場'))) return;
    await settle('第一次出征', () => scene !== '', 80);
    console.log('END sortie scene=' + scene);
    return;
  }
  for (let q = 1; q <= 4; q++) {
    if (!(await settle('回大廳' + q, atLobby, 60))) return;
    const before = season(); seen.clear();
    if (!(await press(/「?推進一季/, '換季' + q))) return;
    if (!(await settle('換季' + q, () => season() > before && atLobby(), 150))) { console.log('STEP season-state q=' + q + ' ' + before + '->' + season()); return; }
    console.log('STEP ok 第 ' + q + ' 次換季 ' + before + '->' + season());
  }
  console.log('END year1 done seasons=' + season());
};
