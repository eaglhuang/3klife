/* eslint-disable */
// scen-r49-d.ts：r45（88c317528）待命盟軍情境產生器。只用公開流程：S.inviteAllyAid()，不注入內部欄位。
// 複製到工作樹 tests/zzScen.ts 執行（由 scen-r49-d 執行指令呼叫）。  --out=<目錄>
const path = require('path'), fs = require('fs');
const repo = process.cwd(); const A = path.join(repo, 'assets/scripts');
const arg = (k: string, d: string) => (process.argv.find((x: string) => x.startsWith('--' + k + '=')) || '=' + d).split('=').slice(1).join('=');
const CASE = 'd', OUT = arg('out', ''), seed = 1;
const LOG = path.join(OUT, CASE + '.log'); fs.mkdirSync(OUT, { recursive: true });
const L = (...x: any[]) => fs.appendFileSync(LOG, x.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ') + '\n');
const DISK = new Map<string, unknown>(); const LSM = new Map<string, string>();
{ const M = require(path.join(A, 'core/storage/MemoryStorageAdapter')).MemoryStorageAdapter.prototype as any; const s0 = M.set, d0 = M.delete;
  M.set = async function (k: string, v: unknown) { DISK.set(k, JSON.parse(JSON.stringify(v))); return s0.call(this, k, v); };
  M.delete = async function (k: string) { DISK.delete(k); return d0.call(this, k); }; }
{ const lsx = require('cc').sys.localStorage; const si = lsx.setItem.bind(lsx), ri = lsx.removeItem.bind(lsx);
  lsx.setItem = (k: string, v: any) => { LSM.set(k, String(v)); si(k, v); }; lsx.removeItem = (k: string) => { LSM.delete(k); ri(k); }; }
let clock = Date.UTC(2026, 11, 25, 4); Date.now = () => clock;
const errs: string[] = []; console.log = console.info = console.debug = console.warn = () => {}; console.error = (...x: any[]) => { errs.push(String(x[0]).slice(0, 160)); };
const json = (p: string) => JSON.parse(fs.readFileSync(path.join(repo, 'assets/resources', p + '.json'), 'utf8'));
// 讀檔後探測（--probe=<存檔 json>）：同 swap.ts 的讀檔接線，讀入後直接看 S.pendingAlly 與守城相關人數。
async function probeRun(file: string) {
    const dump = JSON.parse(fs.readFileSync(file, 'utf8'));
    const { MemoryStorageAdapter } = require(path.join(A, 'core/storage/MemoryStorageAdapter'));
    const store = new Map<string, any>(dump.store); const P = MemoryStorageAdapter.prototype as any;
    P.get = async function (k: string) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null; };
    P.set = async function (k: string, v: unknown) { store.set(k, JSON.parse(JSON.stringify(v))); };
    P.delete = async function (k: string) { store.delete(k); };
    P.setIfMatches = async function (k: string, ok: any, entries: [string, unknown][]) { if (!ok(store.has(k) ? store.get(k) : null)) return false; for (const [x, y] of entries) await this.set(x, y); return true; };
    const lsx = require('cc').sys.localStorage; for (const [k, v] of dump.ls) lsx.setItem(k, v);
    const { services } = require(A + '/core/managers/ServiceLoader');
    const s = services(); s.initialize(); s.resource.loadJson = async (p: string) => json(p);
    const S = s.session; S.setRosterStore(s.rosterStore); S.setAutoSave(false);
    const gens = json('data/generals'); const list: any[] = Array.isArray(gens) ? gens : gens.generals ?? gens.data;
    S.setGeneralTemplates(list); S.configureFamily(json('data/family-config'));
    const ok = await S.load(); await new Promise((r) => setTimeout(r, 60));
    const allyId = dump.meta?.allyGeneralId ?? null;
    const roster: any[] = S.roster ?? []; const alive = roster.filter((g: any) => g.status !== 'Dead' && !g.captivity);
    const res = {
        loadOk: ok === true, pendingAlly: S.pendingAlly ?? null, pendingAllyIsNull: (S.pendingAlly ?? null) === null,
        // 守城人數：查無守城名單 getter，暫以存活武將數代理；另查盟軍武將是否在我方名冊
        aliveCount: alive.length, allyInRoster: allyId ? roster.some((g: any) => g.id === allyId) : null,
        alliedNations: (S.rivals?.nations ?? []).filter((n: any) => n.allied).map((n: any) => n.id), errors: errs.slice(0, 5),
    };
    fs.writeFileSync(path.join(OUT, path.basename(file) + '.probe.json'), JSON.stringify(res)); process.exit(0);
}
const PROBE = arg('probe', '');
(async () => {
    if (PROBE) { await probeRun(PROBE); return; }
    const { services } = require(A + '/core/managers/ServiceLoader');
    const s = services(); s.initialize(); s.useEphemeralStorage();
    s.resource.loadJson = async (p: string) => json(p);
    const gens = json('data/generals'); const list: any[] = Array.isArray(gens) ? gens : gens.generals ?? gens.data;
    const S = s.session; S.setGeneralTemplates(list);
    await s.loadStarterYouthConfig(); await s.loadStarterSeedlingConfig(); await s.loadSeasonModifiers(); await s.prepareBreeding(); await s.loadRewardConfig();
    await S.startNewGameWithStarters(seed, list, {}); await s.prepareBreeding(); await S.save();
    // 同大廳 LobbyScene._setupRivalOfficers：他國逐將名冊（盟友才有援兵人選；沒有名冊邀請必被拒）
    {
        const { buildRivalOfficerSetup } = require(A + '/core/systems/RivalOfficerSetup');
        const { rivalRulerIds } = require(A + '/core/systems/FallenOfficerMarket');
        const rosters = json('data/rival-rosters'); const troops = json('data/troops'); const difficultyTable = json('data/ai-difficulty');
        const setup = buildRivalOfficerSetup({ rosters, generals: list, troops, difficultyTable, playerOwnedIds: new Set(S.roster.map((g: any) => g.templateId ?? g.id)) });
        S.setRivalOfficerContext(setup.rosters, setup.context, rivalRulerIds(rosters));
    }
    const adv = async (n: number) => { for (let i = 0; i < n; i++) { clock += 90 * 86400000; await S.advanceSeason(clock); } };
    const pause = () => new Promise((r) => setTimeout(r, 60));
    // 公開流程第一步：先求盟成為盟友（同 UI 的 DiplomacyModel.askAlliance，deps 取自 LobbyRivalModel 的公開接線）。
    // 被拒會擋住同一國再求，故換季重試；最多 30 季。
    const { askAlliance } = require(A + '/ui/coreux/DiplomacyModel');
    const { playerPowerOf } = require(A + '/ui/scenes/lobby/LobbyRivalModel');
    let seedR = 20261229; const rnd = () => { seedR = (seedR * 1103515245 + 12345) & 0x7fffffff; return seedR / 0x80000000; };
    const deps: any = {
        world: () => S.rivals, setWorld: (w: any) => S.setRivals(w), gold: () => 0, spendGold: () => false, food: () => S.military.food,
        random: rnd, season: () => S.gameTime.totalSeasonsElapsed, playerPower: () => playerPowerOf(S),
        recordAlliance: (id: string, msg: string) => S.recordRivalDiplomacy('alliance', id, msg),
        sieges: () => S.peekPlayerBesiegers(), cityName: (id: string) => id, respondProposal: async () => ({ ok: false }),
    };
    let formed: any = null;
    // 邦交要 ≥ allianceMinRelation（40）才能求盟：先用公開的送禮（DiplomacyModel.giveGift）養交情，求盟不成就換季再來。
    const { giveGift } = require(A + '/ui/coreux/DiplomacyModel');
    const gw: any = { ...deps, gold: () => 1000000, spendGold: () => true };
    for (let i = 0; i < 40 && !formed; i++) {
        const cands = S.rivals.nations.filter((n: any) => !n.allied && !n.fallen && !n.refusesAlliance && n.relation > -80);
        if (!cands.length) { L('no-cands'); break; }
        const pick = cands.sort((a: any, b: any) => b.relation - a.relation)[0];
        for (let k = 0; k < 4; k++) { const rel = await giveGift(gw, pick.id); L('gift', i, k, pick.id, rel); }
        const r = await askAlliance(deps, pick.id); L('ally', i, pick.id, r);
        if (r && r !== 'refused') formed = r; else await adv(1);
    }
    // 公開流程第二步：邀請盟軍，直到有人答應（一場只來一位；答應前不寫冷卻）。最多邀 20 季。
    let inv: any = null;
    for (let i = 0; formed && i < 40 && !(inv && inv.status === 'accepted'); i++) {
        inv = S.inviteAllyAid(); L('invite', i, 'season', S.gameTime.totalSeasonsElapsed, inv, 'allied', S.rivals.nations.filter((n: any) => n.allied).map((n: any) => n.id + (n.fallen ? '/fallen' : '')));
        if (inv.status === 'none') { const again = await askAlliance(deps, 'shu'); L('really', again); if (!again || again === 'refused') await adv(1); }
        else if (inv.status === 'declined' && i % 12 === 11) await adv(1);
    }
    const preAlly: any = S.pendingAlly ?? null; L('pendingAlly', preAlly ?? 'null');
    await S.save(); await pause();
    fs.writeFileSync(path.join(OUT, CASE + '.json'), JSON.stringify({ name: CASE, note: 'r45 真流程 seed=' + seed, meta: { seed, case: CASE, allyGeneralId: preAlly?.generalId ?? null, allyNation: preAlly?.nationId ?? null }, store: [...DISK], ls: [...LSM] }));
    L('errors', errs.slice(0, 5)); process.exit(0);
})().catch((e) => { L('FAIL', String(e?.stack ?? e).slice(0, 600)); process.exitCode = 1; });
