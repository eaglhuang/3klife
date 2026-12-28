// 年終守城與之後：換季 → 守城編隊 → 戰鬥（替代：整場代打）→ 換年 → 第 1 年總結、年終典禮 → 回大廳。先跑 build-walk.py 與 build-fight.py；MAXTURN=0 走敗。
// 替代三處：戰鬥用代打、回大廳沒重建場景（直接叫換年入口）、假引擎沒有 schedule 由腳本代跑浮層巡檢。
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
  // 年終守城：攔下「切到戰場場景」，改用十年模擬的整場代打算勝負（替代），再呼叫回大廳時會跑的換年入口（替代：沒有重建大廳場景）
  let params = null;
  h.services().scene.switchScene = (n, p) => { console.log('STEP switchScene ' + n + ' encounter=' + p?.encounterId); params = p; };
  for (let q = 1; q <= 4; q++) {
    if (!(await settle('回大廳' + q, atLobby, 60))) return;
    const before = season(); seen.clear();
    if (!(await press(/「?推進一季/, '換季' + q))) return;
    if (!(await settle('換季' + q, () => params !== null || (season() > before && atLobby()), 150))) { console.log('STEP season-state q=' + q + ' ' + before + '->' + season()); return; }
    if (params) break;
    console.log('STEP ok 第 ' + q + ' 次換季 ' + before + '->' + season());
  }
  if (!params) { console.log('END no-yearend-battle seasons=' + season()); return; }
  const { runFight } = require(require('path').resolve('tests/scene-smoke/fight.ts'));
  const year0 = h.services().session.gameTime.currentYear;
  const r = await runFight(params);
  console.log('STEP battle[替代] ' + r.id + ' result=' + r.result + ' turns=' + r.turns + ' errors=' + r.errors.join('|'));
  console.log('STEP after-battle year=' + h.services().session.gameTime.currentYear + ' season=' + h.services().session.gameTime.currentSeason + ' defYear=' + h.services().session.yearEndDefenseYear);
  seen.clear(); params = null;
  // 替代：假引擎沒有 schedule，這裡代跑大廳每 0.4 秒的浮層巡檢（推彈窗佇列）
  setInterval(() => { try { h.L._tickOverlayRules(); } catch (e) { console.log('STEP threw tick ' + e.message); } }, 400);
  // 記下每個彈窗出現時的文字
  const shown = new Set();
  const read = () => { const cc = require('cc'); const out = []; const walk = (n) => { if (n.active === false) return; const l = n.getComponent(cc.Label); if (l?.string && /Popup|Modal|Ceremony|Reward|Lord|Event|Report|UiPopup/i.test(chain(n))) out.push(String(l.string).replace(/\n/g, ' ').slice(0, 30)); (n.children ?? []).forEach(walk); }; const chain = (n) => { let s = ''; while (n) { s += n.name + '/'; n = n.parent; } return s; }; walk(h.L.node.parent ?? h.L.node); return out.slice(0, 8).join(' | '); };
  setInterval(() => { const t = read(); if (t && !shown.has(t)) { shown.add(t); if (shown.size < 40) console.log('STEP text ' + t.slice(0, 260)); } }, 300);
  h.L._resumeYearEndRollover().catch((e) => console.log('STEP threw resume ' + e.stack));
  await h.sleep(3000);
  // 換年後只按彈窗上的鈕，不碰大廳入口（碰了會開別的窗，把年終典禮壓在佇列裡）
  const LOBBY = /^(BtnCat|BtnSub|BtnCitySwitch|LordAvatarMask|LobbyHallScreen|SeasonPlateHit|Face$|crowd-|PortraitMenu|Icon\d|UiButton:mind|Treasury|__ui-backdrop)/;
  let quiet = 0; const trail = [];
  for (let i = 0; i < 400 && quiet < 12; i++) {
    note('換年後彈窗');
    const list = h.clickables().filter(([n]) => !LOBBY.test(n.name));
    if (!list.length) { quiet++; await h.sleep(1500); continue; }
    quiet = 0;
    const fw = list.filter((c) => FORWARD.test(text(c))); const bk = list.filter((c) => BACK.test(text(c)));
    const pool = fw.length ? fw : bk.length ? bk : list; const c = pool[i % pool.length];
    trail.push(c[0].name); await tap(c);
  }
  console.log('STEP rollover year=' + year0 + '->' + h.services().session.gameTime.currentYear + ' season=' + h.services().session.gameTime.currentSeason + ' taps=' + trail.length + ' visits=' + trail.filter((x) => /lordVisit/.test(x)).length + ' tail=' + trail.slice(-8).join('>'));
  console.log('STEP ceremony pending=' + h.L._pendingCeremonyYear + ' last=' + h.services().session.lastCeremonyYear + ' active=' + h.L._ceremonyHost?.node?.active + ' windows=' + h.L._openWindowIds?.().join(',') + ' result=' + JSON.stringify(h.services().session.yearEndDefenseResult ?? h.services().session._yearEndDefenseResult));
  h.dump('END yearend');
};
