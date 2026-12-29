/* gen-crosspair.ts：產生「跨局配對」用的兩局存檔（換存檔驗收 ③ 用，不靠真實存檔）。
 * 甲局（--phase=A）：開局後，走正式入口 GameSession.recordBattle(..., 'player-win') 打贏首戰並結算，再落盤。
 * 乙局（--phase=B）：同一版程式、不同種子，開局後不打首戰，直接落盤。
 * 甲、乙的 npcPlayerId 應不同（analyze.py 以此判斷換局）；腳本會印出來。
 * 用法（於工作樹根目錄，複製成 tests/zzCross.ts 後執行）：
 *   SAMPLE_OUT=<輸出目錄> SAMPLE_TAG=<版本> node -r <本目錄>/tscache.js -r ./tests/register-cc-test-stub.js \
 *     -r ./tests/register-tsconfig-test-paths.js tests/zzCross.ts --phase=A --seed=1 --name=xp-A
 *   同上，--phase=B --seed=2 --name=xp-B
 * 甲局另走正式函式補內容：任命官職、購買打探、活教官（makeLivingInstructor）、坐騎（商隊邀約→收下→配馬）、教官卡（retireGeneral）。
 *   做不到的會印在 stderr「甲局未做」，不偽造。乙局不補內容（只開同樣旗標）。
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
// 驗收網址參數（預覽模式才讀）：甲、乙兩局都開，讓官職、打探、活教官、坐騎的正式分支都在
const { setPreviewUrlSwitches } = require(A + '/core/systems/PreviewUrl'); const { cityTributeCatalog } = require(A + '/core/systems/CityTribute'); const { officialPostsOfCity } = require(A + '/core/systems/OfficerPostSuggest');
setPreviewUrlSwitches(true); (globalThis as { location?: unknown }).location = { search: '?cityTribute=1&powFour=1&mount=1' };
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
  const phase = arg('phase', 'A'); const name = arg('name', phase === 'A' ? 'xp-A' : 'xp-B');
  const s = services(); s.initialize(); s.useEphemeralStorage();
  s.resource.loadJson = async (p: string) => json(p);
  const generals = json('data/generals'); const gens: any[] = Array.isArray(generals) ? generals : generals.generals ?? generals.data;
  const S = s.session; S.setGeneralTemplates(gens);
  await s.loadStarterYouthConfig(); await s.loadStarterSeedlingConfig(); await s.loadSeasonModifiers(); await s.prepareBreeding(); await s.loadRewardConfig();
  const gacha = new LocalGachaService({ readPity: () => S.gachaPityBook, writePity: (b: any) => S.setGachaPityBook(b), readWallet: () => S.gachaWalletSave, writeWallet: (w: any) => S.setGachaWalletSave(w), revision: () => S.gachaRevision, enroll: () => [] });
  const { GachaWalletPort } = require(A + '/' + arg('port', 'core/api/localserver/GachaWalletPort')); s.bindWalletAuthority(new GachaWalletPort(gacha));
  await S.startNewGameWithStarters(seed, gens, {}); await s.prepareBreeding(); await S.save();
  if (phase === 'A') {
    const ids = S.roster.filter((g: any) => g.status !== 'dead').slice(0, 5).map((g: any) => g.id);
    const stage = arg('stage', '');
    const r: any = await S.recordBattle(ids, 'player-win', { battleClaimId: 'xp-first-win', ...(stage ? { stageId: stage } : {}) });
    if (!S.firstBattleCleared) { process.stderr.write('FAIL 正式入口未設首戰旗標\n'); process.exit(3); }
    process.stderr.write(`甲局：recordBattle ok=${r?.ok ?? 'n/a'} firstBattleCleared=${S.firstBattleCleared}\n`);
  }
  if (phase === 'A') { // 甲局補內容：只走正式函式；做不到的記入 todo，不偽造
    const done: string[] = [], todo: string[] = [];
    const tryStep = async (label: string, f: () => Promise<string | null>) => { try { const why = await f(); if (why === null) done.push(label); else todo.push(label + '：' + why); } catch (e) { todo.push(label + '：例外 ' + (e as Error).message.slice(0, 120)); } };
    const pool: string[] = S.roster.filter((g: any) => g.status !== 'dead' && !g.isMentorCard).map((g: any) => g.id);
    const [gAppoint, gRider, gTutor] = pool;
    const city: any = S.officerPostCities()[0]; const post: any = city ? officialPostsOfCity(city)[0] : undefined;
    await tryStep('任命官職', async () => { if (!post) return '無可任官職的城'; const r: any = S.setOfficerAppointment(city.cityId, post.id, gAppoint); return r?.ok ? null : String(r?.reasonKey ?? r?.reason ?? '被拒'); });
    const own = new Set(S.officerPostCities().map((c: any) => c.cityId));
    const foreign: string = [...cityTributeCatalog(S.cityTributeHome()).keys()].find((id: string) => !own.has(id)) as string;
    await tryStep('購買打探', async () => { if (!foreign) return '目錄內無外城'; const r: any = S.scoutCity(foreign, 1); return r?.ok ? null : String(r?.reasonKey ?? '被拒'); });
    await tryStep('活教官（makeLivingInstructor）', async () => (await S.makeLivingInstructor(gTutor)) ? null : '不符教官資格');
    await tryStep('坐騎（商隊邀約→收下→配馬）', async () => {
      await S._offerMount('caravan'); const nt = S.peekMountNotice(true); if (!nt) return '本季無邀約';
      const res = await S.takeMountOffer(nt); S.dropMountNotice(nt); if (res !== 'ok') return '取馬結果 ' + res;
      const reasons: string[] = []; // 逐匹試配：前主是非自家人的馬會被拒（not_owned），換下一匹
      for (const row of S.mountState.list) { const a: any = await S.assignMountTo(row.id, gRider, true); if (a?.ok) return null; reasons.push(String(a?.reason ?? a?.code ?? '無理由')); }
      return '配馬全被拒（' + (reasons.join('、') || '無馬') + '）';
    });
    // 教官卡：照 tests/HeirUnificationSave1231 的寫法，以正式入冊入口（addGenerals）加入一位 70 歲武將再退役
    const elderFixture = { id: 'xp-elder', name: 'xp-elder', faction: 'shu', gender: '男', age: 70, hp: 1000, vitality: 100, maxVitality: 100, str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40, isHistorical: true, maxLifespan: 90 };
    await tryStep('教官卡（retireGeneral）', async () => { await S.addGenerals([elderFixture as any]); return (await S.retireGeneral('xp-elder')) ? null : '無教官卡'; });
    await S.save();
    process.stderr.write(`甲局正式函式 完成：${done.join('、') || '無'}\n甲局未做：${todo.join('；') || '無'}\n`);
  }
  await S.save();
  dumpSample(name, 0);
  const npc = (DISK.get('player.save') as any)?.npcPlayerId;
  process.stderr.write(`${name}：seed=${seed} phase=${phase} firstBattleCleared=${S.firstBattleCleared} npcPlayerId=${npc}\n`);
  process.exit(0);
})().catch(e => { process.stderr.write(String(e.stack).slice(0, 800) + '\n'); process.exit(2); });
