/* scen-r49-b.ts：情境 b 守過城的年份（r45 真流程）。
 * 固定種子開局 → 正式換季（GameSession.advanceSeason）到年終守城到期 → S.recordBattle(defense) 真打守城 → 存 → 讀 → 存 → 讀。
 * 只用正式公開入口，不注入欄位。輸出三份樣本（讀入前／存後／再讀）與 getters.json。
 * 用法：複製到工作樹 tests/zzScenB.ts，於工作樹根目錄執行：
 *   SAMPLE_OUT=<輸出目錄> node -r <本目錄>/tscache.js -r ./tests/register-cc-test-stub.js \
 *     -r ./tests/register-tsconfig-test-paths.js tests/zzScenB.ts
 */
const path = require('path'), fs = require('fs');
const repo = process.cwd(); const A = path.join(repo, 'assets/scripts');
const OUT = process.env.SAMPLE_OUT as string; const SEED = 1;
const log = (...a: any[]) => process.stdout.write(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n');
const fail = (msg: string, code = 3) => { log('FAIL', msg); process.exit(code); };

const DISK = new Map<string, unknown>(); const LSM = new Map<string, string>();
{ const M = require(A + '/core/storage/MemoryStorageAdapter').MemoryStorageAdapter.prototype as any; const s0 = M.set, d0 = M.delete;
  M.set = async function (k: string, v: unknown) { DISK.set(k, JSON.parse(JSON.stringify(v))); return s0.call(this, k, v); };
  M.delete = async function (k: string) { DISK.delete(k); return d0.call(this, k); }; }
{ const lsx = require('cc').sys.localStorage; const si = lsx.setItem.bind(lsx), ri = lsx.removeItem.bind(lsx);
  lsx.setItem = (k: string, v: any) => { LSM.set(k, String(v)); si(k, v); }; lsx.removeItem = (k: string) => { LSM.delete(k); ri(k); }; }
const dumpStage = (name: string, note: string) => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify({ name, note, store: [...DISK.entries()], ls: [...LSM.entries()] }, null, 1));
};

let st = SEED * 1103515245 + 12345; const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) | 0; return (st >>> 0) / 4294967296; };
let clock = Date.UTC(2026, 11, 25, 4); Date.now = () => clock; Math.random = rnd;
const origErr = console.error; console.log = console.info = console.debug = console.warn = () => {}; console.error = () => {};

(async () => {
  const { services } = require(A + '/core/managers/ServiceLoader');
  const { GameSession, InMemoryRosterStore } = require(A + '/core/managers/GameSession');
  const { LocalGachaService } = require(A + '/core/services/LocalGachaService');
  const { PlayerSaveService } = require(A + '/core/services/PlayerSaveService');
  const { MemoryStorageAdapter } = require(A + '/core/storage/MemoryStorageAdapter');
  const { parseSeasonPayrollConfig } = require(A + '/core/economy/SeasonPayrollRule');
  const { NurtureService } = require(A + '/core/services/NurtureService');
  const { GachaWalletPort } = require(A + '/core/api/localserver/GachaWalletPort');
  const json = (p: string) => JSON.parse(fs.readFileSync(path.join(repo, 'assets/resources', p + '.json'), 'utf8'));

  const s = services(); s.initialize(); s.useEphemeralStorage();
  s.resource.loadJson = async (p: string) => json(p);
  const generals = json('data/generals'); const gens: any[] = Array.isArray(generals) ? generals : generals.generals ?? generals.data;
  const S = s.session; S.setGeneralTemplates(gens);
  await s.loadStarterYouthConfig(); await s.loadStarterSeedlingConfig(); await s.loadSeasonModifiers(); await s.prepareBreeding(); await s.loadRewardConfig();
  const gacha = new LocalGachaService({ readPity: () => S.gachaPityBook, writePity: (b: any) => S.setGachaPityBook(b), readWallet: () => S.gachaWalletSave, writeWallet: (w: any) => S.setGachaWalletSave(w), revision: () => S.gachaRevision, enroll: () => [] });
  s.bindWalletAuthority(new GachaWalletPort(gacha));
  const grant = (n: number) => gacha.grantCurrency('gold', n);
  await S.startNewGameWithStarters(SEED, gens, {}); await s.prepareBreeding(); await S.save();
  await s.bindMissionData({ gold: () => gacha.getCurrencyAmount('gold'), spend: (n: number) => gacha.spendCurrency('gold', n), grant });
  const cfg = parseSeasonPayrollConfig(json('data/season-payroll.provisional'));

  // 1) 正式換季到年終守城到期（第一年整年不打，故會跨年）
  let adv = 0;
  for (let k = 0; k < 16 && !S.isYearEndDefenseDue(); k++) {
    clock += 86400000;
    await S.advanceSeason(clock); adv++;
    await S.planSeasonEndListings(); await S.planSeasonEndNpcBuys(s.api); await S.settleSeasonPayroll(cfg); await S.applySeasonEndGrainDelist(cfg);
  }
  log('到期', { due: S.isYearEndDefenseDue(), year: S.gameTime.currentYear, season: S.gameTime.currentSeason, advances: adv, defYearBefore: S.yearEndDefenseYear });
  if (!S.isYearEndDefenseDue()) fail('未到年終守城');

  // 2) 真打守城（正式入口 recordBattle，帶 defense）
  const yearAt = S.gameTime.currentYear;
  const team = S.roster.filter((g: any) => g.status !== 'dead').slice(0, 5).map((g: any) => g.id);
  const res = await S.recordBattle(team, 'player-win', { battleClaimId: 'r49b-siege-' + yearAt, defense: { moraleOnVictory: 5, playerGeneralsDown: false } });
  log('守城', { ok: res?.ok ?? null, yearAt, defYearAfter: S.yearEndDefenseYear, dueAfter: S.isYearEndDefenseDue() });
  if (S.yearEndDefenseYear !== yearAt) fail('守城後年份未記錄');
  const getters: any = { siege: S.yearEndDefenseYear };

  // 3) 存 → 樣本「讀入前」（X）
  await S.save();
  if (!DISK.has('player.save')) fail('存檔未寫 player.save');
  const snapX = JSON.parse(JSON.stringify(DISK.get('player.save')));
  dumpStage('siege-pre', '年終守城後、正式 S.save() 之後的落盤（讀入前）');

  // 讀入：新會話 load（經 PlayerSaveService），讀完再存
  const mk = () => { const ad = new MemoryStorageAdapter(); const sv = new PlayerSaveService(ad); const r = new GameSession(5); const rs = new InMemoryRosterStore([]); r.setRosterStore(rs); r.setNurtureStatePort(new NurtureService(rs)); r.setSaveService(sv); r.setAutoSave(false); r.setGeneralTemplates(gens); return { r, sv }; };
  const loadFrom = async (snap: any) => { const { r, sv } = mk(); await sv.save(JSON.parse(JSON.stringify(snap))); const ok = await r.load(); if (!ok) fail('讀檔失敗'); return r; };

  // 4) 第一次讀入 → 存（Y：存後）
  const r1 = await loadFrom(snapX); getters.readA = r1.yearEndDefenseYear;
  DISK.clear(); LSM.clear(); await r1.save();
  if (!DISK.has('player.save')) fail('第一次存檔未寫 player.save');
  const snapY = JSON.parse(JSON.stringify(DISK.get('player.save')));
  dumpStage('save1', '讀入→存 之後（存後）');

  // 5) 再讀 → 再存（Z）→ 再讀
  const r2 = await loadFrom(snapY); getters.readB = r2.yearEndDefenseYear;
  DISK.clear(); LSM.clear(); await r2.save();
  if (!DISK.has('player.save')) fail('第二次存檔未寫 player.save');
  const snapZ = JSON.parse(JSON.stringify(DISK.get('player.save')));
  dumpStage('save2', '再讀→再存 之後（再存）');
  const r3 = await loadFrom(snapZ); getters.readC = r3.yearEndDefenseYear;

  fs.writeFileSync(path.join(OUT, 'getters.json'), JSON.stringify({ yearAt, ...getters }, null, 1));
  log('getters', { yearAt, ...getters });
  process.exit(0);
})().catch((e: any) => { origErr(e?.stack ?? e); process.stdout.write('FATAL ' + (e?.stack ?? e) + '\n'); process.exit(2); });
