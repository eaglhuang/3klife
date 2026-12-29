/* gen-samples.ts：固定種子長跑（與 longrun2 同一驅動），在開局、第 3 年起（累計 8 季）、第 10 年起（累計 36 季）
 * 經 PlayerSaveService 實際落盤的內容，寫成樣本 {name,note,meta,store,ls}（格式同 swap.ts 的輸入）。
 * 用法：複製到工作樹 tests/zzGen.ts，於工作樹根目錄執行（該版程式即產生該版樣本）：
 *   SAMPLE_OUT=<輸出目錄> SAMPLE_TAG=<版本> node -r <本目錄>/tscache.js -r ./tests/register-cc-test-stub.js \
 *     -r ./tests/register-tsconfig-test-paths.js tests/zzGen.ts --seed=1 --seasons=36 --mode=active \
 *     --port=core/api/localserver/GachaWalletPort
 * 只寫樣本，不做判定。
 */
// 十年長跑：走 ServiceLoader＋GameSession 正式組裝與大廳換季順序（LobbyScene._advanceSeasonWithSalaries）
const path = require('path'), fs = require('fs'); const repo = process.cwd(); const A = path.join(repo, 'assets/scripts');
const arg = (k: string, d: string) => (process.argv.find((x: string) => x.startsWith('--' + k + '=')) || '=' + d).split('=').slice(1).join('=');
const seed = Number(arg('seed', '1')), N = Number(arg('seasons', '40')), out = arg('out', ''), mode = arg('mode', 'active');

const OUTDIR = process.env.SAMPLE_OUT as string; const CK: Record<number, string> = { 8: 'Y3S1', 36: 'Y10S1' };
const DISK = new Map<string, unknown>(); const LSM = new Map<string, string>();
{ const M = require(path.join(repo, 'assets/scripts/core/storage/MemoryStorageAdapter')).MemoryStorageAdapter.prototype as any; const s0 = M.set, d0 = M.delete;
  M.set = async function (k: string, v: unknown) { DISK.set(k, JSON.parse(JSON.stringify(v))); return s0.call(this, k, v); };
  M.delete = async function (k: string) { DISK.delete(k); return d0.call(this, k); }; }
{ const lsx = require('cc').sys.localStorage; const si = lsx.setItem.bind(lsx), ri = lsx.removeItem.bind(lsx);
  lsx.setItem = (k: string, v: any) => { LSM.set(k, String(v)); si(k, v); }; lsx.removeItem = (k: string) => { LSM.delete(k); ri(k); }; }
const dumpSample = (name: string, elapsed: number) => { fs.mkdirSync(OUTDIR, { recursive: true }); const tgt = path.join(OUTDIR, name + '.json'); const dst = (name === 'fresh' && fs.existsSync(tgt)) ? path.join(OUTDIR, 'fresh.regen.json') : tgt; fs.writeFileSync(dst, JSON.stringify({ name, note: 'seed=' + seed + ' elapsed=' + elapsed + ' 由 ' + process.env.SAMPLE_TAG + ' 之 PlayerSaveService 落盤', meta: { seed, elapsed, tag: process.env.SAMPLE_TAG }, store: [...DISK.entries()], ls: [...LSM.entries()] }, null, 1)); };
const log = console.log; const warns: Record<string, number> = {};
const cap = (...a: any[]) => { const k = a.map(x => x instanceof Error ? x.message : typeof x === 'string' ? x : '').join(' ').slice(0, 160); warns[k] = (warns[k] || 0) + 1; };
console.log = console.info = console.debug = () => {}; console.warn = console.error = cap;
let st = seed * 1103515245 + 12345; const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) | 0; return (st >>> 0) / 4294967296; };
const pick = (a: any[]) => a[Math.floor(rnd() * a.length)];
let clock = Date.UTC(2026, 11, 25, 4); const realNow = Date.now.bind(Date); Date.now = () => clock; Math.random = rnd;
const { services } = require(A + '/core/managers/ServiceLoader'); const { GameSession, InMemoryRosterStore } = require(A + '/core/managers/GameSession');
const { LocalGachaService } = require(A + '/core/services/LocalGachaService'); const { PlayerSaveService } = require(A + '/core/services/PlayerSaveService');
const { MemoryStorageAdapter } = require(A + '/core/storage/MemoryStorageAdapter');
const { parseSeasonPayrollConfig } = require(A + '/core/economy/SeasonPayrollRule'); const { DOMESTIC_TASK_IDS } = require(A + '/core/systems/DomesticTasks');
const { isYearEndDefenseDue } = require(A + '/core/systems/YearEndDefense');
if (process.argv.includes('--fast')) { const L = require(A + '/core/systems/LifespanSave'), J = require(A + '/core/systems/JournalLog'); L.normalizeJournalEntries = (raw: any) => { const ids = new Set(), o: any[] = []; if (!Array.isArray(raw)) return o; for (const x of raw) { if (!x || typeof x !== 'object' || ids.has(x.entryId)) continue; const r = J.appendJournalEntry({ entries: [] }, x); if (r.ok) { ids.add(x.entryId); o.push(r.state.entries[0]); } } return o; }; if (L.normalizeJournalEntries.length !== 1) throw 0; }
const json = (p: string) => JSON.parse(fs.readFileSync(path.join(repo, 'assets/resources', p + '.json'), 'utf8'));
const actErr: Record<string, number> = {}; const actOk: Record<string, number> = {};
const actMs: Record<string, number> = {};
const act = async (name: string, f: () => any) => { const q0 = performance.now(); try { const r = await f(); if (r && r.ok === false) { const k = name + ':拒 ' + (r.reason ?? r.code ?? ''); actErr[k] = (actErr[k] || 0) + 1; } else if (r !== undefined && r !== null && r !== false) actOk[name] = (actOk[name] || 0) + 1; return r; } catch (e) { const k = name + ':例外 ' + (e as Error).message.slice(0, 120) + ' @' + String((e as Error).stack).split('\n')[1]?.trim().slice(0, 140); actErr[k] = (actErr[k] || 0) + 1; } finally { actMs[name] = (actMs[name] || 0) + performance.now() - q0; } };
const bad: string[] = [];
const allowNeg = /delta|mod|offset|relation|affinity|favor|diplom|opinion|penalty|change|seed|state$|valence|birthSeason|lastPraiseSeason|patSeason|admission\.season/i;
function scan(o: any, p: string, season: number) { if (typeof o === 'number') { if (!Number.isFinite(o)) bad.push(`S${season} 非有限 ${p}=${o}`); else if (o < 0 && !allowNeg.test(p)) bad.push(`S${season} 負數 ${p}=${o}`); } else if (o && typeof o === 'object') for (const k of Object.keys(o)) scan(o[k], p + '.' + k, season); else if (typeof o === 'string' && /\bNaN\b|undefined|\[object Object\]/.test(o)) bad.push(`S${season} 壞字串 ${p}=${o.slice(0, 80)}`); }
(async () => {
  const s = services(); s.initialize(); s.useEphemeralStorage(); const loadFail: string[] = [];
  s.resource.loadJson = async (p: string) => { try { return json(p); } catch (e) { loadFail.push(p); throw e; } };
  const generals = json('data/generals'); const gens: any[] = Array.isArray(generals) ? generals : generals.generals ?? generals.data;
  const S = s.session; S.setGeneralTemplates(gens);
  await s.loadStarterYouthConfig(); await s.loadStarterSeedlingConfig(); await s.loadSeasonModifiers(); await s.prepareBreeding(); await s.loadRewardConfig();
  const gacha = new LocalGachaService({ readPity: () => S.gachaPityBook, writePity: (b: any) => S.setGachaPityBook(b), readWallet: () => S.gachaWalletSave, writeWallet: (w: any) => S.setGachaWalletSave(w), revision: () => S.gachaRevision, enroll: () => [] });
  const { GachaWalletPort } = require(A + '/' + arg('port', 'core/gacha/GachaWalletPort')); s.bindWalletAuthority(new GachaWalletPort(gacha));
  const { NurtureService } = require(A + '/core/services/NurtureService');
  const grant = (n: number) => gacha.grantCurrency('gold', n);
  await S.startNewGameWithStarters(seed, gens, {}); await s.prepareBreeding(); await S.save(); dumpSample('fresh', 0);
  await s.bindMissionData({ gold: () => gacha.getCurrencyAmount('gold'), spend: (n: number) => gacha.spendCurrency('gold', n), grant });
  const cfg = parseSeasonPayrollConfig(json('data/season-payroll.provisional'));
  let saves = 0; const P0 = PlayerSaveService.prototype.save; PlayerSaveService.prototype.save = function (...a: any[]) { saves++; return P0.apply(this, a); }; let phase: any = {};
  const rows: any[] = []; const sizeByKey: any[] = []; let battles = 0, rtDiff: string[] = [], stuck = 0;
  for (let i = 0; i < N; i++) {
    if (mode === 'active') {
      for (let day = 0; day < 5; day++) {
        clock += 86400000;
        await act('登入', () => { S.recordLoginAt(clock, grant); return true; }); await act('補給', () => S.claimDailySubsidy(clock, gacha.getCurrencyAmount('gold'), grant));
        const idle = S.dispatchIdleGenerals ? S.dispatchIdleGenerals(clock) : []; const jobs = S.dispatchBoardRows(clock);
        if (idle.length && jobs.length) await act('打工', () => S.dispatchJobById(pick(jobs).id ?? pick(jobs).job?.id, clock, pick(idle).id));
        clock += 8 * 3600000; await act('打工收', () => { const d = S.settleDispatchJobs(clock, grant); return d.length ? d : null; });
      }
      const alive = () => S.roster.filter((g: any) => g.status !== 'dead');
      await act('內政', () => S.chooseDomesticTask(pick(DOMESTIC_TASK_IDS), grant));
      if (i % 4 === 0) for (const t of DOMESTIC_TASK_IDS) await act('主事', () => S.assignGovernor(t, pick(alive()).id));
      const ms = S.missionService; if (ms) { const b = ms.getBoard(); if (b.ok) for (const m of b.value.missions.filter((x: any) => x.status === 'OPEN').slice(0, 3)) { if (rnd() < 0.5) await act('偵查', () => ms.recon({ requestId: S.nextMissionRequestId('r'), missionId: m.id })); await act('任務派遣', () => ms.dispatch({ requestId: S.nextMissionRequestId('d'), missionId: m.id, generalIds: 'delegate' })); } }
      const males = alive().filter((g: any) => g.gender === '男' && g.age >= 18), females = alive().filter((g: any) => g.gender === '女' && g.age >= 18);
      if (S.matchmakerOffer().open) await act('媒人配偶', () => S.enrollMatchmakerSpouse(0));
      if (males.length && females.length) await act('結緣', () => { const r = s.breeding.breed(pick(males).id, pick(females).id); return r.outcome === 'conceived' ? r : { ok: false, reason: r.outcome + JSON.stringify(r.eligibility ?? r.reason ?? r.reasons ?? '') }; });
      for (const c of s.unveiling?.getPendingFate?.() ?? []) await act('宿命', () => s.unveiling.choose(c.id, 'accept'));
      const kids = alive().filter((g: any) => g.fate && g.age >= 5 && g.age < 18 && !s.nurture.getSession(g.id));
      if (kids.length) { const k = pick(kids); await act('培育', () => { s.nurture.start(k.id); let g = 0; while (s.nurture.getSession(k.id)?.status === 'active' && g++ < 80) s.nurture.train(k.id, s.nurture.getSession(k.id).vigor < 45 ? 'rest' : pick(['str', 'int', 'lea', 'pol', 'cha'])); return s.nurture.graduate(k.id); }); }
      for (let b = 0; b < 3; b++) { const team = alive().filter((g: any) => g.age >= 15).slice(0, 5).map((g: any) => g.id); const perf: any = {}; team.forEach((id: string) => perf[id] = { kills: Math.floor(rnd() * 4), damageDealt: 500, damageTaken: 300, healing: 0 }); await act('戰鬥', () => S.recordBattle(team, rnd() < 0.65 ? 'player-win' : 'enemy-win', { stageId: 'stage-' + (1 + battles % 12), performance: perf, battleClaimId: 'b' + battles++, sortie: { lostTroops: Math.floor(rnd() * 400), foodSpent: 60 } })); }
      if (rnd() < 0.5) { const t = pick(gens); const rec = await act('俘虜', () => S.capturePrisoner({ ...t })); if (rec) await act('處置', () => S.resolvePrisoner(t.id, pick(['RECRUIT', 'IMPRISON', 'RELEASE', 'EXECUTE']))); }
      for (const g of S.roster.filter((g: any) => g.age >= 60 && g.status !== 'dead').slice(0, 1)) if (rnd() < 0.3) await act('退役', () => S.retireGeneral(g.id));
      await act('擴地', () => S.orderTerritoryUpgrade((n: number) => gacha.spendCurrency('gold', n)));
      for (const r of S.mindMailbox()) await act('心事', () => S.resolveMindRequest(r.id, rnd() < 0.5));
      for (const e of S.pendingBloodlineEvents()) await act('成長事件', () => S.resolveBloodlineEvent(e.childId, e.eventId, (e as any).options?.[0]?.id ?? 'a'));
      if (S.gameTime.currentSeason === 4) await act('年終守城', () => S.recordBattle(alive().slice(0, 5).map((g: any) => g.id), rnd() < 0.7 ? 'player-win' : 'enemy-win', { battleClaimId: 'y' + i, defense: { moraleOnVictory: 5, playerGeneralsDown: false } }));
    }
    phase = { act: saves }; saves = 0; const before = S.gameTime.totalSeasonsElapsed; const t0 = performance.now();
    const p = await act('換季', () => S.advanceSeason(clock)); const t1 = performance.now();
    await act('武將掛單', () => S.planSeasonEndListings()); await act('NPC買', () => S.planSeasonEndNpcBuys(s.api)); await act('發薪', () => S.settleSeasonPayroll(cfg)); await act('下架', () => S.applySeasonEndGrainDelist(cfg)); const t2 = performance.now(); phase.season = saves; saves = 0;
    if (S.gameTime.totalSeasonsElapsed !== before + 1) stuck++;
    if (!p) bad.push(`S${i + 1} 換季失敗`);
    const snap = S.createSnapshot(new Date(0)); const js = JSON.stringify(snap); scan(snap, 'save', i + 1); const t3 = performance.now(); await S.save(); const t4 = performance.now(); if (CK[S.gameTime.totalSeasonsElapsed] && !(globalThis as any)['d' + S.gameTime.totalSeasonsElapsed]) { (globalThis as any)['d' + S.gameTime.totalSeasonsElapsed] = 1; dumpSample(CK[S.gameTime.totalSeasonsElapsed], S.gameTime.totalSeasonsElapsed); }
    // 讀檔往返
    const ad = new MemoryStorageAdapter(); const sv = new PlayerSaveService(ad); await sv.save(JSON.parse(js)); const r = new GameSession(5); const rs = new InMemoryRosterStore([]); r.setRosterStore(rs); r.setNurtureStatePort(new NurtureService(rs)); r.setSaveService(sv); r.setAutoSave(false); r.setGeneralTemplates(gens); const t5 = performance.now(); const ok = await r.load(); const t6 = performance.now(); if (!ok) bad.push(`S${i + 1} 讀檔失敗`);
    if (i % 8 === 7 || i === N - 1) { const b = JSON.parse(JSON.stringify(r.createSnapshot(new Date(0)))), a = JSON.parse(js); const can = (v: any) => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([m], [n]) => m < n ? -1 : 1)) : x); for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (can(a[k]) !== can(b[k])) rtDiff.push(`S${i + 1} ${k}: ${can(a[k])?.length}→${can(b[k])?.length}`); }
    process.stderr.write(`P s${i + 1} t=${(performance.now() / 1000).toFixed(1)} adv=${(t1 - t0).toFixed(0)} econ=${(t2 - t1).toFixed(0)} save=${(t4 - t3).toFixed(0)} load=${(t6 - t5).toFixed(0)} KB=${(js.length / 1024).toFixed(0)} roster=${S.roster.length} top=${Object.entries(actMs).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => k + (v / 1000).toFixed(1)).join(' ')}\n`);
    const sizes: any = {}; for (const k of Object.keys(snap)) sizes[k] = JSON.stringify((snap as any)[k])?.length ?? 0; sizeByKey.push(sizes);
    saves = 0; if (arg('dump', '') && (i === 3 || i === N - 1)) fs.writeFileSync(arg('dump', '') + (i + 1) + '.json', js);
    rows.push({ saveCalls: phase,  s: i + 1, roster: S.roster.length, alive: S.roster.filter((g: any) => g.status !== 'dead').length, gold: gacha.getCurrencyAmount('gold'), food: S.military.food, troops: S.military.cityTroops, treasury: S.economy?.treasury?.gold ?? (snap as any).economy?.treasury?.gold, bytes: js.length, adv: +(t1 - t0).toFixed(0), econ: +(t2 - t1).toFixed(0), save: +(t4 - t3).toFixed(0), load: +(t6 - t5).toFixed(0) });
  }
  const uniq: Record<string, any> = {}; for (const b of bad) { const k = b.replace(/^S\d+ /, '').replace(/\d+/g, '#').slice(0, 110); uniq[k] ??= { n: 0, first: b.slice(0, 200) }; uniq[k].n++; }
  const first = sizeByKey[0], mid = sizeByKey[Math.floor(N / 2)], last = sizeByKey[N - 1]; const growth = Object.keys(last).map(k => [k, first[k] ?? 0, mid[k] ?? 0, last[k]]).sort((a: any, b: any) => b[3] - a[3]).slice(0, 14);
  const o = { seed, mode, rows, uniq, growth, rtDiff, stuck, actOk, actErr, warns, loadFail }; if (out) fs.writeFileSync(out, JSON.stringify(o, null, 1));
  log(`== seed ${seed} ${mode} stuck=${stuck}`); for (const r of rows.filter((_, i) => i % 5 === 4 || i === 0)) log(JSON.stringify(r)); log('growth', JSON.stringify(growth)); log('bad', JSON.stringify(uniq, null, 0)); log('rt', rtDiff.slice(0, 10).join(' | ')); log('ok', JSON.stringify(actOk)); log('err', JSON.stringify(Object.entries(actErr).sort((a, b) => b[1] - a[1]).slice(0, 25), null, 0)); log('warn', JSON.stringify(Object.entries(warns).sort((a, b) => b[1] - a[1]).slice(0, 12))); log('loadFail', [...new Set(loadFail)].slice(0, 10).join(','));
  process.exit(0);
})().catch(e => { log('FATAL', e.stack); process.exit(2); });
