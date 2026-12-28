// 循環斷點走查：新流程第一年（六少年）→ 第三年春，只按畫面按鈕；順便記「無聊點」。
//   MODE=enroll|none npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./docs/cloud-drivers/walk-year2-preload.js \
//     -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/scene-smoke/walk.ts docs/cloud-drivers/walk-loop.js
// 環境變數：MODE=enroll（第二年春送一位入學）｜none（都不入學）；SEED；TOUR=0 不逛大廳；MAXTURN=0 讓代打戰敗
// 替代手法（不是真機）：(1) preload 把第一年改造開關蓋回開；(2) 戰鬥用 tests/scene-smoke/fight.ts 整場代打；
// (3) 打完「重建大廳元件」當作回大廳（不是真的重載場景）；(4) 假引擎沒有 schedule，代跑 _tickOverlayRules；
// (5) 日報整頁在假引擎裡沒有可按的鈕，開著就用程式收掉；(6) 代打的 battleClaimId 改成不重複（否則第二場起被當重複結算）。
module.exports = async (h) => {
  const root = require('path').resolve(__dirname, '../..');
  const req = (p) => require(root + '/' + p);
  const cc = require('cc');
  const fs = require('fs');
  const MODE = process.env.MODE || 'enroll';
  const ses = () => h.services().session;
  const canvas = h.L.node;
  let L = h.L;
  const T = () => { const g = ses().gameTime; return 'Y' + g.currentYear + 'S' + g.currentSeason; };
  let where = '開場';
  const log = (s) => console.log(s + '  @' + T() + ' [' + where + ']');

  const texts = () => { const out = []; const walk = (n) => { if (n.active === false) return; for (const c of n._components.values()) if (typeof c.string === 'string' && c.string.trim()) out.push(c.string.replace(/\s+/g, ' ').trim()); for (const c of n.children) walk(c); }; walk(cc.director.getScene()); return out; };
  const sigs = () => new Set(texts().map((t) => t.replace(/\d+/g, '#')));
  const names = () => h.clickables().map(([n]) => n.name);
  const lab = (c) => h.labelOf(c[0]).replace(/\s+/g, ' ').slice(0, 14);
  const desc = () => h.clickables().map((c) => c[0].name + (lab(c) ? '「' + lab(c) + '」' : '')).join(' ');

  // 提示字（toast）
  const ev = h.services().event; const emit = ev.emit.bind(ev);
  ev.emit = (n, p, ...r) => { if (n === 'SHOW_TOAST') log('TOAST ' + p?.message); return emit(n, p, ...r); };
  // 切戰場：記下參數
  let battle = null;
  const sm = h.services().scene; sm.switchScene = (n, p) => { log('SWITCH ' + n + ' enc=' + p?.encounterId); if (/Battle/i.test(n)) battle = p; };
  for (const k of ['loadScene', 'preloadScene']) { const old = cc.director[k]; cc.director[k] = (n, ...r) => { if (k === 'loadScene') log('loadScene ' + n); return old.call(cc.director, n, ...r); }; }
  setInterval(() => { try { L._tickOverlayRules(); } catch (e) { log('THREW tick ' + e.message); } }, 400);

  const LOBBYBTN = /^(BtnCat|BtnSub\d|BtnCitySwitch|LordAvatarMask|LobbyHallScreen|SeasonPlateHit|Face$|crowd-|PortraitMenu|Icon\d|UiButton:mind|Treasury|__ui-backdrop|UiButton:hub\.)/;
  const atLobby = () => names().includes('BtnCatSortie') && !h.pages().length && !names().some((n) => /lordVisit|btnProposal|^UiPopup:|ami\.|BtnScout/.test(n));

  // 無聊點：連續「只有一顆往前鈕」的點擊；按了畫面字沒變
  let run = [];
  const flush = () => { if (run.length >= 3) log('BORING-RUN x' + run.length + ' ' + run.join(' > ').slice(0, 400)); run = []; };
  const FWD = /BtnCloseOpeningLetter|BtnNextTutorial|知道|領取|收下|繼續|下一|確定|確認|開始|BtnConfirm|Confirm|Continue|Next|Claim|Accept|Done|Skip|略過|RewardScreen|完成|出戰|出陣|前往|照樣|迎戰|看|好/i;
  const BACK = /BtnClose|關閉|返回|Close|Back|暫離|取消|稍後|晚點|先回|先不/i;
  const tap = async (c, choices) => {
    const before = sigs();
    await h.tap(c[0], c[1]); await h.sleep(500);
    const after = sigs(); const fresh = [...after].filter((t) => !before.has(t));
    log('TAP ' + c[0].name + '「' + lab(c) + '」 choices=' + choices + ' new=' + fresh.join('｜').slice(0, 260));
    if (choices <= 1) run.push(c[0].name + '「' + lab(c) + '」'); else flush();
  };
  // 往前按到 until 成立。choices＝畫面上非大廳、非關閉的鈕數
  const settle = async (until, max) => {
    let last = '', same = 0;
    for (let i = 0; i < max; i++) {
      // 替代：日報整頁在假引擎裡沒有任何可按的鈕（會把底下的窗全擋住），開著就直接收掉
      if (L._coreUx?.openDailyNode?.()) { log('CLOSE-DAILY[替代]'); L._coreUx.hideDaily(); await h.sleep(800); }
      if (until()) { flush(); return true; }
      const all = h.clickables().filter((c) => !/__ui-backdrop|TreasuryStatus|mind\.mailbox/.test(c[0].name));
      const list = all.filter((c) => !LOBBYBTN.test(c[0].name));
      if (!list.length) { await h.sleep(1500); if (i > max - 3) break; continue; }
      const key = list.map(([n]) => n.name).join(',') + lab(list[0]); same = key === last ? same + 1 : 0; last = key;
      const lord = list.filter(([n]) => /lordVisit\.option/.test(n.name));
      const fw = list.filter((c) => FWD.test(c[0].name + ' ' + lab(c)) && !/Help|Shop|Back|Skill|Tab_|BtnPick|BtnMore|BtnBest/.test(c[0].name));
      const bk = list.filter((c) => BACK.test(c[0].name + ' ' + lab(c)));
      const choices = list.filter((c) => !bk.includes(c)).length;
      let c;
      if (lord.length) c = lord[lord.length - 1];
      else { const pool = fw.length ? [...fw, ...bk] : bk.length ? bk : list; if (same > pool.length + list.length) break; c = same < pool.length ? pool[same] : list[(same - pool.length) % list.length]; }
      await tap(c, lord.length || choices);
    }
    flush(); log('STUCK :: ' + desc().slice(0, 700) + ' || TEXT ' + texts().slice(-25).join('｜').slice(0, 700) + ' || all=' + names().join(',').slice(0, 300)); return false;
  };

  // 打完回大廳：同一個 Canvas 上重建大廳元件（替代場景重載）
  const autoBind = (c, rel, node) => {
    const p = require('path'); const src = fs.readFileSync('assets/scripts/' + rel + '.ts', 'utf8');
    const load = (cls) => { const m = src.match(new RegExp('import\\s+(?:type\\s+)?\\{[^}]*\\b' + cls + '\\b[^}]*\\}\\s+from\\s+[\'"](\\.[^\'"]+)[\'"]')); return m ? req(p.join('assets/scripts', p.dirname(rel), m[1]))[cls] : undefined; };
    for (const m of src.matchAll(/@property\((?:\{\s*type:\s*)?([A-Z]\w*)[^\n]*\)\s*\n?\s*(?:public |private |protected )?(\w+)!?\??\s*:\s*([\w]+)/g)) {
      const [, dec, field, decl] = m; if (c[field]) continue;
      const child = new cc.Node(field); child.parent = node; child.addComponent(cc.UITransform);
      const want = field === 'deployHost' ? 'DeployComposite' : dec === 'Node' ? null : dec;
      const K = want ? (load(want) ?? (field === 'deployHost' ? req('assets/scripts/ui/components/DeployComposite')[want] : cc[want])) : null;
      const comp = K ? child.addComponent(K) : null; c[field] = decl === 'Node' ? child : comp;
    }
  };
  const rebuild = async () => {
    for (const m of ['onDisable', 'onDestroy']) { try { L[m]?.(); } catch (e) { log('rebuild ' + m + ' ' + e.message); } }
    for (const child of [...canvas.children]) child.destroy();
    for (const [k, v] of canvas._components) if (v === L) canvas._components.delete(k);
    const C = req('assets/scripts/ui/scenes/LobbyScene').LobbyScene;
    for (const child of new Set([...fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8').matchAll(/this\.node\.getChildByName\('(\w+)'\)/g)].map((m) => m[1]))) { const n = new cc.Node(child); n.parent = canvas; n.addComponent(cc.UITransform); }
    L = canvas.addComponent(C); h.L = L; autoBind(L, 'ui/scenes/LobbyScene', canvas);
    for (const m of ['onLoad', 'onEnable', 'start']) if (L[m]) await Promise.race([L[m](), h.sleep(8000)]);
    await h.sleep(3000);
  };
  const fight = async () => {
    const params = battle; battle = null;
    const { runFight } = req('tests/scene-smoke/fight.ts');
    // 代打每次都從同一個 battleClaimId 起算，第二場起會被當成重複結算；這裡換成不重複的代號
    if (!ses().__wrapped) { const rb = ses().recordBattle.bind(ses()); let n = 0; ses().recordBattle = (a, b, o) => rb(a, b, { ...o, battleClaimId: 'walk-' + (++n) }); ses().__wrapped = true; }
    const r = await runFight(params);
    log('BATTLE[代打] ' + r.id + ' ' + r.result + ' turns=' + r.turns + ' lead=' + r.lead + ' err=' + r.errors.join('|'));
    await rebuild();
    log('REBUILT :: ' + desc().slice(0, 300));
    return r;
  };

  const back = async () => { for (let i = 0; i < 6 && (h.pages().length || !names().includes('BtnCatSortie')); i++) { const c = h.clickables().find((x) => /BtnClose|BtnBack|^Back|Close|返回|關閉|知道|稍後|晚點|先回/i.test(x[0].name + lab(x))); if (!c) break; await h.tap(c[0], c[1]); await h.sleep(400); } };
  const tour = async (tag) => {
    if (process.env.TOUR === '0') return;
    for (const cat of names().filter((n) => /^BtnCat/.test(n))) {
      await back(); const open = async () => { const c = h.clickables().find(([n]) => n.name === cat); if (!c) return false; await h.tap(c[0], c[1]); await h.sleep(500); return true; };
      where = tag + ' 逛 ' + cat; if (!(await open())) continue;
      const subs = h.clickables().filter(([n]) => /^BtnSub\d|hub\./.test(n.name)).map((c) => [c[0].name, lab(c)]);
      log('TOUR ' + cat + ' pages=' + h.pages().join(',') + ' subs=' + subs.map((s) => s.join(':')).join(' ') + (subs.length ? '' : ' :: ' + desc().slice(0, 200)));
      for (const [sub, label] of subs) {
        await back(); await open();
        const b = h.clickables().find(([n]) => n.name === sub); if (!b) continue;
        where = tag + ' 逛 ' + cat + '>' + label; const before = sigs();
        await h.tap(b[0], b[1]); await h.sleep(900);
        log('TOUR-SUB pages=' + h.pages().join(',') + ' new=' + [...sigs()].filter((t) => !before.has(t)).join('｜').slice(0, 350) + ' :: ' + desc().slice(0, 250));
      }
      await back();
    }
    await back(); where = tag;
    if (!atLobby()) { log('TOUR 回不了大廳 pages=' + h.pages().join(',') + ' :: ' + desc().slice(0, 300)); await rebuild(); }
  };
  const press = async (re) => { const c = h.clickables().find((x) => re.test(x[0].name + ' ' + lab(x))); if (!c) { log('MISSING ' + re + ' :: ' + desc().slice(0, 500)); return false; } await tap(c, 2); return true; };

  // 換季：遇到劇情關／守城就進出征、代打、回大廳
  const advance = async (label) => {
    where = label;
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!(await settle(atLobby, 80))) return false;
      const before = ses().gameTime.totalSeasonsElapsed;
      log('ADVANCE gate=' + ses().seasonGateStageId() + ' yearEndDue=' + ses().isYearEndDefenseDue() + ' deployable=' + ses().getDeployableGenerals().map((g) => g.id).join(','));
      if (!(await press(/推進一季/))) return false;
      await h.sleep(1500);
      const gateModal = h.clickables().find((x) => /^前往$/.test(lab(x)) && !/Proposal/.test(x[0].name));
      if (ses().gameTime.totalSeasonsElapsed === before && (gateModal || names().includes('BtnConfirmSortie') || ses().seasonGateStageId() || ses().isYearEndDefenseDue())) {
        if (gateModal) await tap(gateModal, 2);
        const und = h.clickables().find((x) => /照樣換季/.test(lab(x)));
        if (und) { await tap(und, 2); }
        for (let i = 0; i < 25 && !battle && ses().gameTime.totalSeasonsElapsed === before; i++) {
          await h.sleep(800);
          const c = h.clickables().find(([n]) => n.name === 'BtnConfirmSortie') || h.clickables().find((x) => !LOBBYBTN.test(x[0].name) && !/Skill|Tab_|BtnPick|BtnMore|BtnClose|BtnBest|Explain|Cancel/.test(x[0].name) && /出戰|出陣|出征|迎戰|開始|知道|確定|收下|BtnConfirm|BtnScoutSortie/.test(x[0].name + lab(x)));
          if (!c) { if (i > 3) break; continue; }
          await tap(c, 1);
        }
        if (battle) { await fight(); where = label + ' 戰後'; if (!(await settle(atLobby, 120))) return false; where = label; if (ses().gameTime.totalSeasonsElapsed > before) break; continue; }
        if (ses().gameTime.totalSeasonsElapsed === before) { log('NO-BATTLE pages=' + h.pages().join(',') + ' :: ' + desc().slice(0, 600)); await back(); if (attempt >= 1) return false; continue; }
      }
      if (!(await settle(() => ses().gameTime.totalSeasonsElapsed > before && atLobby(), 150))) return false;
      break;
    }
    await h.sleep(2500); await settle(atLobby, 60);
    log('OK season=' + ses().gameTime.totalSeasonsElapsed + ' roster=' + ses().roster.map((g) => g.id + ':' + Math.floor(g.age)).join(' ') + ' token=' + ses().itemCount('ITEM_ADMISSION_TOKEN') + ' gold=' + JSON.stringify(ses().cityEconomy ?? ses()._cityEconomy).slice(0, 80));
    return true;
  };

  const sortieProbe = async () => {
    where = '出征探測';
    log('PROBE deployable=' + ses().getDeployableGenerals().map((g) => g.id).join(','));
    if (!(await press(/BtnCatSortie/))) return;
    for (const sub of h.clickables().filter(([n]) => /^BtnSub\d/.test(n.name)).map((c) => c[0].name)) {
      if (!h.clickables().find(([n]) => n.name === sub)) await press(/BtnCatSortie/);
      const b = h.clickables().find(([n]) => n.name === sub); if (!b) continue;
      await tap(b, 2); await h.sleep(800);
      log('PROBE ' + sub + ' pages=' + h.pages().join(',') + ' battle=' + !!battle + ' :: ' + desc().slice(0, 300));
      await back();
    }
    await back();
  };

  // FIGHT=1：第二年起每季打一場大廳「戰場」，看打完有沒有下一關
  const oneFight = async (label) => {
    if (process.env.FIGHT !== '1') return;
    where = label + ' 戰場';
    const enc = L._currentEncounter();
    log('STAGE current=' + enc?.id + ' cleared=' + JSON.stringify(ses().clearedStageIds) + ' lockedHint=' + L._seasonLockedNextHint());
    if (!(await press(/BtnCatSortie/))) return;
    const b = h.clickables().find(([n]) => n.name === 'BtnSub0'); if (b) await tap(b, 2);
    await h.sleep(1500);
    for (let i = 0; i < 6 && !battle; i++) {
      const c = h.clickables().find(([n]) => n.name === 'BtnScoutSortie') || h.clickables().find(([n]) => n.name === 'BtnConfirmSortie') || h.clickables().find((x) => /出征|出戰|迎戰|先不理/.test(lab(x)) && !LOBBYBTN.test(x[0].name) && !/Cancel/.test(x[0].name));
      if (!c) break; await tap(c, 1); await h.sleep(1200);
    }
    if (battle) { await fight(); where = label + ' 戰後'; await settle(atLobby, 120); log('STAGE after current=' + L._currentEncounter()?.id + ' cleared=' + JSON.stringify(ses().clearedStageIds)); }
    else { log('NO-BATTLE :: ' + desc().slice(0, 500)); await back(); }
  };

  const enroll = async () => {
    where = '學府入學';
    log('ENROLL token=' + ses().itemCount('ITEM_ADMISSION_TOKEN'));
    if (!(await press(/BtnCatNurture/))) return;
    await h.sleep(800);
    const ac = h.clickables().find(([n]) => /hub\.nurture\.academy$/.test(n.name)); if (ac) await tap(ac, 2);
    await h.sleep(1500);
    log('ENROLL page :: ' + desc().slice(0, 700) + ' || ' + texts().slice(-30).join('｜').slice(0, 500));
    for (let n = 0; n < 3 && !h.flow?._snapshot?.() && !L._academyFlow._snapshot(); n++) { const c = h.clickables().find(([x]) => x.name === 'AcEnrollConfirm'); if (c) await tap(c, 2); await h.sleep(2500); }
    const flow = L._academyFlow; const snap = () => flow._snapshot?.();
    if (!snap()) { log('ENROLL-FAILED notice=' + flow._notice + ' :: ' + desc().slice(0, 700)); await back(); return; }
    let same = 0, last = '', k = 0, noChoice = 0; const kinds = {};
    for (let i = 0; i < 900; i++) {
      const s = snap(), mode = flow._mode, list = h.clickables(), nm = list.map(([n]) => n.name);
      where = '學府 t=' + s?.currentTurn;
      const key = mode + '|' + s?.currentTurn + '|' + s?.pendingInterrupt + '|' + nm.join(',');
      same = key === last ? same + 1 : 0; last = key;
      kinds[mode + '/' + (s?.pendingInterrupt || '-')] = (kinds[mode + '/' + (s?.pendingInterrupt || '-')] || 0) + 1;
      if (!h.pages().some((p) => /Academy/i.test(p)) && !nm.some((n) => /Ac|Wide|Session|UiPopup|Rival|Festival|Grad|Result|Review|Event|Letter/i.test(n))) { log('left-academy :: ' + desc().slice(0, 500)); break; }
      if (same >= 6) { log('ACADEMY-STUCK pending=' + s?.pendingInterrupt + ' :: ' + desc().slice(0, 600)); break; }
      const pick = (re) => { const m = list.filter(([n]) => re.test(n.name)); return m.length ? m[same % m.length] : null; };
      let c = pick(/^btnLetterOption/) || pick(/^(Btn)?(Ac|Wide|Session)?Confirm$|^WideNext$/i)
        || pick(/^(?!.*(Enroll|Back|Leave|Shop|Help|Menu|Outing|Prev|Ledger|Formation|Decline)).*(Confirm|Continue|Next|Claim|Accept|Close|Done|Skip|Ok$|Go$)/i)
        || pick(/Option|Choice|EventBtn|AcEvent|PickA|BtnA$/i);
      if (!c && nm.includes('MobilePanel0')) c = list.filter(([n]) => /^MobilePanel/.test(n.name))[(k++) % 2];
      if (!c && nm.includes('WideTrain')) c = (k++ % 2 === 0) ? pick(/^SessionCourse/) : ((s?.stamina ?? 100) < 35 || k % 8 === 7 ? pick(/^WideRest$/) : pick(/^WideTrain$/));
      if (!c) { const rest = list.filter(([n]) => !/Back|Leave|Shop|Help|Menu|Outing|Prev|Ledger|Formation|Decline|backdrop/i.test(n.name)); c = rest[(i + same) % Math.max(1, rest.length)] || list[i % list.length]; }
      if (!c) { await h.sleep(1500); continue; }
      if (nm.includes('EventConfirm')) { const o = pick(/^EventOptA$/); if (o) await h.tap(o[0], o[1]); c = h.clickables().find(([n]) => n.name === 'EventConfirm') || c; }
      if (nm.includes('AcademyInterruptConfirm')) { const o = list.find(([n]) => /^AcademyInterruptOption/.test(n.name)); if (o) await h.tap(o[0], o[1]); c = h.clickables().find(([n]) => n.name === 'AcademyInterruptConfirm') || c; }
      if (nm.includes('WideCard0') && nm.includes('WidePanel0')) { for (let j = 0; j < 8; j++) { const p = h.clickables().find(([n]) => n.name === 'WidePanel0'); const m = p && (p[0].children ?? []).map((x) => h.labelOf(x)).join(' ').match(/(\d+)\/(\d+)/); if (!m || m[1] === m[2]) break; const card = h.clickables().find(([n]) => n.name === 'WideCard' + (j % 4)); if (card) await h.tap(card[0], card[1]); } c = h.clickables().find(([n]) => n.name === 'WidePanel0') || c; }
      await h.tap(c[0], c[1]); await h.sleep(300);
      if (snap()?.graduated && flow._mode === 'graduated') { log('GRADUATED t=' + snap().currentTurn + ' taps=' + i); for (let j = 0; j < 12; j++) { const b = h.clickables().find(([n]) => /Confirm|Continue|Next|Close|Done|Claim/i.test(n.name)); if (!b) break; await h.tap(b[0], b[1]); await h.sleep(400); } break; }
    }
    log('ACADEMY-KINDS ' + JSON.stringify(kinds));
    where = '結業後大廳'; await settle(atLobby, 60);
    log('AFTER-GRAD active=' + ses().isAcademyActive + ' deployable=' + ses().getDeployableGenerals().map((g) => g.id + ':' + Math.floor(g.age)).join(','));
  };

  await h.sleep(1000);
  if (!(await settle(atLobby, 60))) return;
  log('START rework=' + ses().isReworkSave() + ' roster=' + ses().roster.map((g) => g.id + ':' + g.age).join(' ') + ' token=' + ses().itemCount('ITEM_ADMISSION_TOKEN'));
  await sortieProbe();
  await tour('Y1春');
  if (!(await advance('Y1春→夏'))) return;
  await sortieProbe();
  if (!(await advance('Y1夏→秋'))) return;
  if (!(await advance('Y1秋→冬'))) return;
  if (!(await advance('Y1冬→Y2春'))) return;
  await tour('Y2春');
  if (MODE === 'enroll') await enroll();
  await sortieProbe();
  for (const l of ['Y2春→夏', 'Y2夏→秋', 'Y2秋→冬', 'Y2冬→Y3春']) { await oneFight(l); if (!(await advance(l))) return; }
  await oneFight('Y3春');
  await sortieProbe();
  await tour('Y3春');
  log('END ' + MODE);
};
