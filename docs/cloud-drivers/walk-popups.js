// 年終守城打完到新年，以「視窗」為單位記錄每一個跳出來的東西：名稱、順序、按幾下、按了什麼。
// 由 walk-yearend.js 改寫。環境變數：MAXTURN=0 走敗；YEARS=2 連走兩年；ORIGIN=<出身 id>（不設＝跳過出身）。
// 跑法：npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
//   --project tsconfig.test.json tests/scene-smoke/walk.ts docs/cloud-drivers/walk-popups.js
// 替代：戰鬥整場代打（沒有戰場結算畫面）、回大廳不重建場景（直接叫換年入口）、浮層巡檢由腳本代跑、出身由腳本直接寫入。
module.exports = async (h) => {
  const LOBBY = /^(BtnCat|BtnSub|BtnCitySwitch|LordAvatarMask|LobbyHallScreen|SeasonPlateHit|Face$|crowd-|PortraitMenu|Icon\d|UiButton:mind|Treasury|__ui-backdrop)/;
  const DECOR = /^(Avatar|CrowdAvatar|NameTag|YcStage|SkillExplainCard)/;
  const cc = require('cc');
  const rootOf = (n) => { while (n.parent && n.parent !== h.L.node) n = n.parent; return n; };
  const texts = (n, out = []) => { if (!n || n.active === false) return out; const l = n.getComponent(cc.Label); if (l?.string) out.push(String(l.string).replace(/\s+/g, ' ')); for (const c of n.children ?? []) texts(c, out); return out; };
  const top = () => {
    const list = h.clickables().filter(([n]) => !LOBBY.test(n.name));
    if (!list.length) return null;
    const root = rootOf(list[list.length - 1][0]);
    const mine = list.filter(([n]) => rootOf(n) === root);
    const all = texts(root);
    return { root, name: root.name, buttons: mine.filter(([n]) => !DECOR.test(n.name)), all: mine, head: all.slice(0, 3).join(' / ').slice(0, 60) };
  };
  const label = ([n]) => n.name + (h.labelOf(n) ? '「' + h.labelOf(n).slice(0, 8) + '」' : '');
  const PREFER = [/BtnCloseOpeningLetter|BtnNextTutorial/, /lordVisit\.option0|btnEventOptionA/, /BtnYcClose|btnCloseYearReport|BtnYearEndNext/, /RewardScreen/, /btnProposalLater|BtnEnvoyNo/, /BtnConfirmSortie/, /BtnClose|btnClose|Back|關閉|返回|確認|知道/];
  const pick = (w) => { for (const re of PREFER) { const c = w.buttons.find((x) => re.test(label(x))); if (c) return c; } return w.buttons[0]; };
  let n = 0, log = true;
  const used = new Map();
  // 把目前能看到的視窗一個個按掉，直到安靜；回傳視窗清單
  const drain = async (tag, stop) => {
    const windows = []; let cur = null, quiet = 0;
    for (let i = 0; i < 300 && quiet < 8; i++) {
      if (stop?.()) break;
      const w = top();
      if (!w) { quiet++; await h.sleep(700); continue; }
      quiet = 0;
      // 同一個視窗：同一個根節點＋同一段標頭（典禮、年終三頁整段算一個）
      const key = /Ceremony|YearEndPages|SortieSetup|DiplomacyPage/.test(w.name) ? w.name : w.name + '|' + w.head;
      if (!cur || cur.key !== key) { cur = { key, name: w.name, head: w.head, taps: 0, pressed: [], seen: new Set(), waits: 0 }; windows.push(cur); }
      w.buttons.forEach((b) => cur.seen.add(label(b)));
      if (!w.buttons.length) { cur.waits++; if (cur.waits > 120) { cur.pressed.push('STUCK'); break; } await h.sleep(500); continue; }
      // 按過卻沒關掉（例如銀兩不夠付「撥款」）就改按另一顆
      const tried = (b) => (used.get(key + label(b)) ?? 0) > 0;
      const c = w.name === 'SeasonEventHost' ? (w.buttons.find((b) => !tried(b)) ?? pick(w)) : pick(w);
      used.set(key + label(c), (used.get(key + label(c)) ?? 0) + 1);
      cur.taps++; cur.pressed.push(label(c));
      if (cur.taps > 25) { cur.pressed.push('STUCK'); break; }
      await h.tap(c[0], c[1]); await h.sleep(700);
    }
    if (log) for (const w of windows) console.log('WIN ' + (++n) + ' [' + tag + '] ' + w.name + ' 「' + w.head + '」 taps=' + w.taps + ' pressed=' + w.pressed.join(',') + ' buttons=' + [...w.seen].join(' ') + (w.waits ? ' waits=' + w.waits : ''));
    return windows;
  };

  const session = h.services().session;
  if (process.env.ORIGIN) {
    session.setPlayerOriginId(process.env.ORIGIN);
    await require(require('path').resolve('assets/scripts/ui/core/PlayerOriginOpening.ts')).grantPlayerOriginGift(process.env.ORIGIN);
  }
  console.log('STEP origin=' + session.playerOriginId + ' maxturn=' + (process.env.MAXTURN ?? '(預設)'));
  // fight.ts 每次都用同一個戰鬥認領代號，第二年會被當成重複而不記帳；這裡加上年份
  const record = session.recordBattle.bind(session);
  session.recordBattle = (a, b, o) => record(a, b, { ...o, battleClaimId: o.battleClaimId + '-y' + session.gameTime.currentYear });
  let params = null;
  h.services().scene.switchScene = (nm, p) => { params = p; };
  setInterval(() => { try { h.L._tickOverlayRules(); } catch (e) { console.log('STEP threw tick ' + e.message); } }, 400);
  await h.sleep(1000);
  await drain('開場');
  const advance = () => h.clickables().find((x) => /「?推進一季/.test(x[0].name + ' ' + h.labelOf(x[0])));
  const years = Number(process.env.YEARS ?? 1);
  for (let y = 1; y <= years; y++) {
  for (let q = 1; q <= 6 && !params; q++) {
    let c = advance();
    for (let k = 0; !c && k < 5; k++) { await h.sleep(4000); await drain('補處理'); c = advance(); }
    if (!c) { console.log('STEP missing advance q=' + q + ' ' + h.clickables().map(label).join(' ').slice(0, 600)); return; }
    await h.tap(c[0], c[1]); await h.sleep(1500);
    // 每一季都把跳出的窗全部處理完，免得舊的諸侯來訪堆到年終
    await drain('換季' + q, () => params !== null);
    console.log('STEP season=' + session.gameTime.totalSeasonsElapsed + ' prep=' + !!h.L._yearEndPrep);
  }
  if (!params) { console.log('END no-yearend-battle'); return; }
  const year0 = session.gameTime.currentYear;
  const r = await require(require('path').resolve('tests/scene-smoke/fight.ts')).runFight(params);
  console.log('STEP battle[替代] ' + r.id + ' result=' + r.result + ' turns=' + r.turns + ' errors=' + r.errors.join('|'));
  console.log('STEP lordPending=' + h.L._lordInteractionHost?.hasPending() + ' seasonEvent=' + !!session.pendingSeasonEvent);
  params = null; n = 0;
  h.L._resumeYearEndRollover().catch((e) => console.log('STEP threw resume ' + e.stack));
  await h.sleep(2500);
  const wins = await drain('換年後');
  console.log('STEP rollover year=' + year0 + '->' + session.gameTime.currentYear + ' windows=' + wins.length + ' taps=' + wins.reduce((s, w) => s + w.taps, 0) + ' result=' + JSON.stringify(session.yearEndDefenseResult ?? session._yearEndDefenseResult) + ' ceremonyPending=' + h.L._pendingCeremonyYear + ' reportPending=' + h.L._yearReport?.isPending);
  }
  h.dump('END');
};
