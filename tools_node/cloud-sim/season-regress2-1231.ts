/**
 * season-regress2-1231.ts — 換季補強對比（1231）：A＝基準 131458dc39（worktree ../bA），B＝r40 a05b1887e6（worktree ../bB，四開關預設全關）。
 *
 * 執行（於 3klife 根目錄；先建 worktree：git worktree add --detach ../bA 131458dc39、../bB a05b1887e6，兩邊各 ln -sfn ../3klife/node_modules <wt>/node_modules）：
 *   npx ts-node --transpile-only --project tsconfig.test.json tools_node/cloud-sim/season-regress2-1231.ts
 * 環境變數：
 *   A_ROOT／B_ROOT（預設 ../bA、../bB）、T（季數，預設 40）、SEEDS（預設 20261227,20261228）、MAPS（預設 0,1；1＝大地圖開）
 *   SCENS（預設 plain,inject,hostile,era,intel,battle）、PC=1（另跑陽性對照：只在 B 開一個開關，對 A 比）、OUT（預設 scratch/season-regress2-1231）
 * 情境：
 *   plain：不動。inject：沿用舊版（假消息、退役虎符、被擒太守）。
 *   hostile：來犯。wei 交戰、關係 -100、兵糧充足（同 tests/IntelLoop.test.ts 的 hostile()），亂數固定 0；開局先印一次 advanceRivalSeason 的 events。
 *   era：天下大亂。每次「下一季是 4 的倍數」前，把諸侯領土集中到 wei（200，其餘 0）；大地圖開時另把城主全改 wei（9 成以上）。
 *   intel：假消息 believed，season＝下一季（每季重放）＋ hostile 設定。
 *   battle：被擒與陣亡。第 2 季前，太守 zhao（assignGovernor）、縣令 ma（_magistrateUid）、出征支援 guan（strategistUid）被擒，
 *           出征副將 zhang 開局即陣亡（status dead）；經 recordBattle 正式入口，判定強制為「囚禁」（亂數 0.999）。
 * 計數（兩版都要有）：attacks＝舊來攻事件數；warP＝諸侯對玩家宣戰（peekLordWorldEvents）；eraT＝天下大亂重排次數（攔截 applyEraShift／applyEraShiftByCities 的回傳）；
 *   foiled＝假消息撲空的出征數（_rumorOutcomes，A 版沒有此欄，計 0）；captives＝被擒人數最大值；postsCleared＝職位在戰後被卸下的次數。
 * 落盤：save 後讀 MemoryStorageAdapter 裡的 player.save（PlayerSaveService 寫出的那份），比兩版鍵路徑（深度 2）；另列 createSnapshot 是否含 progressSeq／pristine／heirCards／unificationSeen。
 * 扣除欄位（v66 已同意的新欄位，只扣實際出現的）：progressSeq、pristine、heirCards、unificationSeen、intelBought、falseIntel。
 * 退出碼：0＝全部一致；1＝有差異；2＝執行失敗。輸出：OUT/summary.txt、OUT/result.json。
 * 不改遊戲程式。子程序會把本檔複製成各 worktree 的 tools_node/cloud-sim/season-regress-child.ts。
 */
import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const IS_CHILD = process.env.CHILD === '1';
const REPO = path.join(__dirname, '..', '..');
const T = Number(process.env.T ?? 40);
const CHILD_NAME = 'season-regress-child.ts';
const ALLOWED_NEW_KEYS = ['progressSeq', 'pristine', 'heirCards', 'unificationSeen', 'intelBought', 'falseIntel'];
const NAMED_KEYS = ['progressSeq', 'pristine', 'heirCards', 'unificationSeen'];
const FIXED_EPOCH_MS = Date.UTC(2027, 0, 1);
const CAUSE = 'troop';

// ───────────────────────── 子程序：單一版本、單一格子 ─────────────────────────
function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function keyPaths(v: any, depth: number, pre = ''): string[] {
    if (!v || typeof v !== 'object' || Array.isArray(v) || depth === 0) return [];
    return Object.keys(v).flatMap((k) => [pre + k, ...keyPaths(v[k], depth - 1, pre + k + '.')]);
}

async function child(): Promise<void> {
    const SEED = Number(process.env.SEED);
    const MAP = process.env.MAP === '1';
    const SCEN = process.env.SCEN as string;
    const SW = process.env.SW ?? '';
    const OUTFILE = process.env.OUTFILE as string;
    const errors: string[] = [];
    const log: Record<string, any> = {};

    Math.random = seeded(SEED);
    const RealDate = Date;
    let tick = RealDate.UTC(2026, 11, 27, 0, 0, 0);
    class FakeDate extends RealDate {
        constructor(...a: any[]) { if (a.length) { super(...(a as [any])); } else { super(tick); } }
        static now(): number { return tick += 1; }
    }
    (global as any).Date = FakeDate;
    process.on('uncaughtException', (e: any) => errors.push(`未接例外 ${String(e?.message ?? e).slice(0, 200)}`));
    process.on('unhandledRejection', (e: any) => errors.push(`未接 rejection ${String(e?.message ?? e).slice(0, 200)}`));
    console.log = () => {}; console.info = () => {}; console.debug = () => {}; console.warn = () => {};
    console.error = (...a: any[]) => { errors.push(`error ${String(a[0]).slice(0, 200)}`); };

    const p = (rel: string) => path.join(REPO, rel);
    // 大地圖開關以測試替身明確設定（資料檔 worldTableOn 預設為 true，不能靠它判斷「關」）
    require(p('assets/scripts/core/world/CityStartOwners')).setWorldTableOnForTest(MAP);

    const { services } = require(p('assets/scripts/core/managers/ServiceLoader'));
    const { GameSession, InMemoryRosterStore, GAME_SESSION_EVENTS } = require(p('assets/scripts/core/managers/GameSession'));
    const { LegacyService } = require(p('assets/scripts/core/services/LegacyService'));
    const { PlayerSaveService, PLAYER_SAVE_KEY } = require(p('assets/scripts/core/services/PlayerSaveService'));
    const { MemoryStorageAdapter } = require(p('assets/scripts/core/storage/MemoryStorageAdapter'));
    const { createTallyHoldings, equipTally } = require(p('assets/scripts/core/systems/TigerTallyHoldings'));
    const { isCaptive } = require(p('assets/scripts/core/systems/GeneralCaptivity'));
    const { Faction } = require(p('assets/scripts/shared/CommonEnums'));
    const RN = require(p('assets/scripts/core/systems/RivalNations'));
    const { sys } = require('cc');
    if (SW) {
        const sw = require(p('assets/scripts/core/systems/V66Switches'));
        sw.setV66Switch(SW, true);
        log.switchOn = SW;
    }
    try { sys.localStorage.removeItem('CLIENT_DEVICE_ID'); } catch { /* 無 localStorage 就略過 */ }
    services().initialize();

    // 天下大亂計數：包住模組匯出（GameSession 以屬性查找呼叫，改寫有效）
    const cnt = { eraCalls: 0, eraTrig: 0, cityEraTrig: 0, intelCut: 0 };
    const FI = require(p('assets/scripts/core/systems/FalseIntelService'));
    const origFI = FI.applyFalseIntel;
    FI.applyFalseIntel = (list: any[], planted: any) => { const k = origFI(list, planted); if (k.length !== list.length) cnt.intelCut++; return k; };
    const origEra = RN.applyEraShift;
    RN.applyEraShift = (w: any, s: number, pt: number) => { const r = origEra(w, s, pt); cnt.eraCalls++; if (r !== w) cnt.eraTrig++; return r; };
    if (fs.existsSync(p('assets/scripts/core/systems/EraShiftByCities.ts'))) {
        const ESC = require(p('assets/scripts/core/systems/EraShiftByCities'));
        const origCity = ESC.applyEraShiftByCities;
        ESC.applyEraShiftByCities = (...a: any[]) => { const r = origCity(...a); if (r?.reshuffled) cnt.cityEraTrig++; return r; };
    }

    const WATCH = new Set<string>([GAME_SESSION_EVENTS.RivalSeasonEvents, GAME_SESSION_EVENTS.EraReshuffled].filter(Boolean));
    const seasonEvents: any[] = [];
    let saveCalls = 0;
    let curSeason = 0;

    const gen = (id: string, age: number, extra: Record<string, unknown> = {}): any => ({
        id, name: id, faction: 'shu', gender: '男', age, hp: 900, str: 80, int: 60, lea: 70, pol: 50, cha: 50, luk: 40, ep: 70,
        maxLifespan: 70, vitality: 100, maxVitality: 100, careerClass: 'Warrior', role: 'Combat', rarityTier: 'epic', ...extra,
    });
    const roster = [
        gen('liu', 69.75, { templateId: 'liu-bei-1', isHistorical: true, bloodlineId: 'bl-1', totalTp: 500 }),
        gen('cao', 66, { templateId: 'cao-cao-1', isHistorical: true, bloodlineId: 'bl-2' }),
        gen('zhang', 30, { templateId: 'zhang-fei-1', bloodlineId: 'bl-1', totalTp: 10 }),
        gen('zhao', 28, { templateId: 'zhao-yun-1', bloodlineId: 'bl-3' }),
        gen('ma', 27, { templateId: 'ma-chao-1', bloodlineId: 'bl-4' }),
        gen('guan', 33, { templateId: 'guan-yu-1', bloodlineId: 'bl-5' }),
    ];
    if (SCEN === 'battle') roster[2].status = 'dead'; // 出征副將開局即陣亡

    const build = (adapter: any, list: any[]): any => {
        const session = new GameSession(5);
        session.setRosterStore(new InMemoryRosterStore(list));
        session.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        const svc = new PlayerSaveService(adapter);
        const origSave = svc.save.bind(svc);
        svc.save = async (...a: any[]) => { saveCalls++; return origSave(...a); };
        session.setSaveService(svc);
        session.setAutoSave(true);
        const origEmit = session._emit.bind(session);
        session._emit = (name: string, payload: unknown) => {
            if (WATCH.has(name)) seasonEvents.push({ season: curSeason, name, payload: JSON.parse(JSON.stringify(payload ?? null)) });
            return origEmit(name, payload);
        };
        return session;
    };

    const adapter = new MemoryStorageAdapter();
    const session = build(adapter, roster);
    session.startNewGame(SEED);
    // 大地圖開：照 IntelLoop 測試釘住根據地（sili），諸侯才會向玩家宣戰
    if (MAP) Object.assign(session as any, { _playerSeatId: 'sili', _npcPlayerId: 'npc-intel-a' });

    const hostileSet = async () => {
        await session.setRivals({ nations: session.rivals.nations.map((n: any) => (n.id === 'wei' ? { ...n, atWar: true, relation: -100, troops: 50000, resources: { food: 99999, gold: 99999, fame: 50, intel: 100 } } : n)) });
        session.setRandomSource(() => 0);
    };

    if (SCEN === 'inject') {
        const nation = session.rivals.nations[0];
        const season = session.gameTime.totalSeasonsElapsed + 1;
        session.falseIntel.set(nation.id, { ok: true, nationId: nation.id, season, believed: true });
        await session.retireGeneral('cao');
        const uid = 'TT-INJ-ZHANG';
        (session as any)._tallyCards[uid] = { uid, templateId: 'inject-tally', sourceGeneralUid: 'cao', quality: 'R', score: 1, source: 'retire', producedSeason: 1 };
        (session as any)._tallyHoldings = equipTally(createTallyHoldings([uid]), uid, 'cao').state;
        const gov = session.assignGovernor('farming', 'zhao');
        log.assignGovernor = gov?.ok;
        (session as any)._prison.prisoners.push({ targetUid: 'zhao', targetName: 'zhao', imprisonedSeason: 1, yieldPerSeason: { intel: 0, resource: 0 } });
        (session as any)._prison.everCaptured = true;
    }
    if (SCEN === 'hostile' || SCEN === 'intel') {
        await hostileSet();
        const d = RN.advanceRivalSeason(session.rivals, () => 0, { troops: 0, food: 0, gold: 0, territories: 0 }, undefined);
        log.diagEvents = d.events.map((e: any) => `${e.nationId}:${e.kind}`).join(',') || '無';
    }
    if (SCEN === 'battle') {
        const g = session.assignGovernor('farming', 'zhao');
        log.assignGovernor = g?.ok;
        (session as any)._magistrateUid = 'ma';
        (session as any)._sortieSupport = { strategistUid: 'guan', deputyUid: 'zhang' };
    }

    const eraInject = () => {
        session._rivals = { ...session.rivals, nations: session.rivals.nations.map((n: any) => ({ ...n, territories: n.id === 'wei' ? 200 : 0 })) };
        const wc = session._worldSave?.worldCities;
        if (MAP && wc) {
            const toWei = (c: any) => ({ ...c, ownerId: 'wei' });
            session._worldSave = { ...session._worldSave, worldCities: Array.isArray(wc) ? wc.map(toWei) : Object.fromEntries(Object.entries(wc).map(([k, c]) => [k, toWei(c)])) };
        }
        log.eraInjects = (log.eraInjects ?? 0) + 1;
    };

    const battle = async () => {
        const recs = ['zhao', 'ma', 'guan'].map((id) => ({
            capturedFaction: Faction.Player, capturedGeneralId: id, capturedTemplateId: null, captorGeneralId: null,
            captorTemplateId: 'cao-cao', cause: CAUSE, tutorial: false, turn: 1,
        }));
        session.setRandomSource(() => 0.999);
        try {
            const res = await session.recordBattle(['liu', 'zhao', 'ma', 'guan'], 'player-win', { generalCaptures: recs as any });
            log.battleCalled = true;
            log.rosterAfter = session._roster.getAll().filter((g: any) => ['zhao', 'ma', 'guan', 'zhang'].includes(g.id)).map((g: any) => `${g.id}:${g.status ?? ''}:${g.captivity ? 'cap' : '-'}`).join(' ');
        } catch (e: any) { errors.push(`recordBattle 例外 ${String(e?.message ?? e).slice(0, 200)}`); }
        session.setRandomSource(() => Math.random());
    };

    const postsOf = () => ({
        gov: (session._governance ?? []).map((a: any) => a.generalUid),
        mag: session._magistrateUid ?? null,
        sup: session._sortieSupport ?? null,
        captives: session._roster.getAll().filter((g: any) => isCaptive(g)).map((g: any) => g.id),
    });

    if (process.env.REL !== undefined && process.env.REL !== '') {
        // 保留舊版覆蓋（不用於本矩陣）
        const tickRivals = session._tickRivals.bind(session);
        session._tickRivals = () => { session._rivals = { ...session.rivals, nations: session.rivals.nations.map((n: any) => ({ ...n, relation: Number(process.env.REL) })) }; return tickRivals(); };
    }

    const seasons: any[] = [];
    let prevPosts = JSON.stringify(postsOf());
    let postsCleared = 0;
    let attacks = 0, warP = 0, foiled = 0, captiveMax = 0, intelBefore = 0;
    for (let i = 1; i <= T; i++) {
        curSeason = i;
        const nextTotal = session.gameTime.totalSeasonsElapsed + 1;
        if (SCEN === 'intel') session.falseIntel.set('wei', { ok: true, nationId: 'wei', season: nextTotal, believed: true });
        if (SCEN === 'era' && nextTotal % 4 === 0) eraInject();
        if (SCEN === 'battle' && i === 2) await battle();
        const before = saveCalls;
        try {
            await session.advanceSeason(FIXED_EPOCH_MS);
        } catch (e: any) {
            errors.push(`S${i} advanceSeason 例外 ${String(e?.message ?? e).slice(0, 200)}`);
            break;
        }
        const ev = seasonEvents.splice(0);
        const sa = ev.filter((e) => e.name === GAME_SESSION_EVENTS.RivalSeasonEvents).flatMap((e) => (e.payload?.events ?? []).filter((x: any) => x.kind === 'attack')).length;
        const wp = session.peekLordWorldEvents().filter((e: any) => e.kind === 'warDeclared' && e.targetLordId === 'player').length;
        const fo = cnt.intelCut - intelBefore;
        intelBefore = cnt.intelCut;
        attacks += sa; warP += wp; foiled += fo;
        const posts = postsOf();
        const pj = JSON.stringify(posts);
        if (pj !== prevPosts && JSON.parse(prevPosts).gov.length + (JSON.parse(prevPosts).mag ? 1 : 0) > 0) postsCleared++;
        prevPosts = pj;
        captiveMax = Math.max(captiveMax, posts.captives.length);
        seasons.push({
            i, total: session.gameTime.totalSeasonsElapsed, y: session.gameTime.currentYear, q: session.gameTime.currentSeason,
            saves: saveCalls - before, events: ev, attacks: sa, warP: wp, foiled: fo, eraT: cnt.eraTrig + cnt.cityEraTrig,
            posts, snap: JSON.parse(JSON.stringify(session.createSnapshot(new Date(0)))),
        });
    }

    // 落盤：PlayerSaveService 寫進 adapter 的那份
    let persisted: any = null;
    let storeKeys: string[] = [];
    let snapHas: Record<string, boolean> = {};
    let load: any = { ok: false };
    try {
        await session.save();
        storeKeys = Array.from(((adapter as any)._store as Map<string, unknown>).keys());
        persisted = (await adapter.get(PLAYER_SAVE_KEY)) ?? null;
        const snapNow = session.createSnapshot(new Date(0)) as Record<string, unknown>;
        snapHas = Object.fromEntries(NAMED_KEYS.map((k) => [k, k in snapNow]));
        const pre = JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))));
        const again = build(adapter, []);
        saveCalls = 0;
        const ok = await again.load();
        load = { ok: !!ok, saveCalls, snap: JSON.parse(JSON.stringify(again.createSnapshot(new Date(0)))), pre };
    } catch (e: any) {
        errors.push(`存讀例外 ${String(e?.message ?? e).slice(0, 200)}`);
    }

    const counts = {
        attacks, warP, eraT: cnt.eraTrig + cnt.cityEraTrig, eraCalls: cnt.eraCalls, cityEraTrig: cnt.cityEraTrig,
        foiled, intelCut: cnt.intelCut, captiveMax, postsCleared, battleCalled: !!log.battleCalled,
    };
    fs.writeFileSync(OUTFILE, JSON.stringify({
        seed: SEED, map: MAP, scen: SCEN, sw: SW, log, counts, seasons, load, errors,
        persistedKeys: keyPaths(persisted, 2), persistedTop: persisted ? Object.keys(persisted).sort() : [], storeKeys, snapHas,
    }));
    process.exitCode = 0;
}

// ───────────────────────── 外層：跑兩邊、比對、出摘要 ─────────────────────────
function deepDiff(a: any, b: any, at: string, out: string[], cap: number): void {
    if (out.length >= cap) return;
    if (JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b))) return;
    const isObj = (x: any) => x && typeof x === 'object';
    if (isObj(a) && isObj(b) && Array.isArray(a) === Array.isArray(b)) {
        const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]));
        for (const k of keys) deepDiff(a[k], b[k], `${at}.${k}`, out, cap);
        return;
    }
    out.push(at);
}
function sortKeys(v: any): any {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
    return v;
}
const DROP_TIME = /savedAt|updatedAt|timestamp|lastSeen|At$/i;
function clean(snap: any, removedSeen: Set<string>): any {
    const c = JSON.parse(JSON.stringify(snap, (k, v) => (DROP_TIME.test(k) ? undefined : v)));
    for (const k of ALLOWED_NEW_KEYS) if (k in c) { removedSeen.add(k); delete c[k]; }
    return c;
}

async function runPool<T>(jobs: (() => Promise<T>)[], n: number): Promise<T[]> {
    const res: T[] = new Array(jobs.length);
    let next = 0;
    await Promise.all(Array.from({ length: n }, async () => {
        while (next < jobs.length) { const idx = next++; res[idx] = await jobs[idx](); }
    }));
    return res;
}

function runChild(root: string, env: Record<string, string>): Promise<number> {
    return new Promise((resolve) => {
        const rel = path.join('tools_node', 'cloud-sim', CHILD_NAME);
        const child = cp.spawn('npx', ['ts-node', '--transpile-only', '-r', './tests/register-cc-test-stub.js', '-r', './tests/register-tsconfig-test-paths.js', '--project', 'tsconfig.test.json', rel], {
            cwd: root, env: { ...process.env, ...env, CHILD: '1' }, stdio: ['ignore', 'ignore', 'pipe'],
        });
        let errTail = '';
        child.stderr.on('data', (d) => { errTail = (errTail + d.toString()).slice(-600); });
        const timer = setTimeout(() => child.kill('SIGKILL'), 45 * 60 * 1000);
        child.on('exit', (code) => { clearTimeout(timer); if (code) process.stderr.write(`[子程序失敗 ${env.OUTFILE}] ${errTail}\n`); resolve(code ?? 2); });
    });
}

function compareCell(a: any, b: any): any {
    const removedA = new Set<string>(); const removedB = new Set<string>();
    const nSeason = Math.min(a.seasons.length, b.seasons.length);
    const diffSeasons: { i: number; paths: string[] }[] = [];
    const pathCount = new Map<string, number>();
    for (let i = 0; i < nSeason; i++) {
        const sa = clean(a.seasons[i].snap, removedA);
        const sb = clean(b.seasons[i].snap, removedB);
        const out: string[] = [];
        deepDiff(sa, sb, 'save', out, 30);
        if (out.length) {
            diffSeasons.push({ i: i + 1, paths: out });
            for (const pth of out) { const key = pth.split('.').slice(0, 2).join('.'); pathCount.set(key, (pathCount.get(key) ?? 0) + 1); }
        }
    }
    const invA = a.seasons.flatMap((s: any) => s.events.filter((e: any) => e.name.includes('rival')).map((e: any) => ({ s: s.i, e: e.payload })));
    const invB = b.seasons.flatMap((s: any) => s.events.filter((e: any) => e.name.includes('rival')).map((e: any) => ({ s: s.i, e: e.payload })));
    const postsSame = JSON.stringify(a.seasons.map((s: any) => s.posts)) === JSON.stringify(b.seasons.map((s: any) => s.posts));
    const rt = (x: any) => x.load.ok ? (() => { const o: string[] = []; deepDiff(clean(x.load.pre, new Set()), clean(x.load.snap, new Set()), 'save', o, 5); return o.length; })() : -1;
    return {
        errA: a.errors.length, errB: b.errors.length,
        removed: [...new Set([...removedA, ...removedB])],
        diffSeasons: diffSeasons.length, firstDiff: diffSeasons[0]?.i ?? null,
        topPaths: [...pathCount.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8),
        rivalEventsSame: JSON.stringify(invA) === JSON.stringify(invB), postsSame,
        saveCallsLoadA: a.load.saveCalls ?? null, saveCallsLoadB: b.load.saveCalls ?? null,
        roundTripDiffA: rt(a), roundTripDiffB: rt(b),
        countsA: a.counts, countsB: b.counts,
        diagA: a.log.diagEvents ?? null, diagB: b.log.diagEvents ?? null,
        logA: a.log, logB: b.log,
        persistedOnlyB: b.persistedKeys.filter((k: string) => !a.persistedKeys.includes(k)),
        persistedOnlyA: a.persistedKeys.filter((k: string) => !b.persistedKeys.includes(k)),
        snapHasA: a.snapHas, snapHasB: b.snapHas,
        persistedTopOnlyB: b.persistedTop.filter((k: string) => !a.persistedTop.includes(k)),
        persistedTopOnlyA: a.persistedTop.filter((k: string) => !b.persistedTop.includes(k)),
    };
}

const fmtCounts = (c: any) => c ? `來犯${c.attacks} 戰宣${c.warP} 天下大亂${c.eraT} 假消息刪事件${c.foiled} 被擒最多${c.captiveMax} 職位卸下${c.postsCleared}` : '-';

async function outer(): Promise<number> {
    const roots = {
        A: path.resolve(REPO, process.env.A_ROOT ?? '../bA'),
        B: path.resolve(REPO, process.env.B_ROOT ?? '../bB'),
    };
    const outDir = path.resolve(REPO, process.env.OUT ?? 'scratch/season-regress2-1231');
    fs.mkdirSync(outDir, { recursive: true });
    const seeds = (process.env.SEEDS ?? '20261227,20261228').split(',').map(Number);
    const maps = (process.env.MAPS ?? '0,1').split(',');
    const scens = (process.env.SCENS ?? 'plain,inject,hostile,era,intel,battle').split(',');
    for (const r of Object.values(roots)) {
        fs.mkdirSync(path.join(r, 'tools_node', 'cloud-sim'), { recursive: true });
        fs.copyFileSync(__filename, path.join(r, 'tools_node', 'cloud-sim', CHILD_NAME));
    }
    const cells = seeds.flatMap((seed) => maps.flatMap((map) => scens.map((scen) => ({ seed, map, scen }))));
    const file = (tag: string, c: { seed: number; map: string; scen: string }) => path.join(outDir, `${tag}-${c.seed}-m${c.map}-${c.scen}.json`);
    const jobs: (() => Promise<number>)[] = [];
    for (const c of cells) for (const v of ['A', 'B'] as const) {
        jobs.push(() => runChild(roots[v], { SEED: String(c.seed), MAP: c.map, SCEN: c.scen, T: String(T), OUTFILE: file(v, c) }));
    }
    const pc = process.env.PC === '1' ? [
        { sw: 'rumorHold', scen: 'intel' }, { sw: 'eraCities', scen: 'era' }, { sw: 'tallyReclaim', scen: 'inject' }, { sw: 'vacatePosts', scen: 'battle' },
    ] : [];
    const pcCells = pc.flatMap((x) => maps.map((map) => ({ seed: seeds[0], map, scen: x.scen, sw: x.sw })));
    for (const c of pcCells) jobs.push(() => runChild(roots.B, { SEED: String(c.seed), MAP: c.map, SCEN: c.scen, SW: c.sw, T: String(T), OUTFILE: path.join(outDir, `Bsw-${c.sw}-${c.seed}-m${c.map}-${c.scen}.json`) }));
    const codes = await runPool(jobs, 6);
    if (codes.some((x) => x !== 0)) { console.error('有子程序失敗，見 stderr'); return 2; }

    const lines: string[] = [];
    const result: any[] = [];
    let totalDiffSeasons = 0;
    const allRemoved = new Set<string>();
    for (const c of cells) {
        const a = JSON.parse(fs.readFileSync(file('A', c), 'utf8'));
        const b = JSON.parse(fs.readFileSync(file('B', c), 'utf8'));
        const r = compareCell(a, b);
        totalDiffSeasons += r.diffSeasons;
        for (const k of r.removed) allRemoved.add(k);
        result.push({ cell: c, ...r });
        lines.push(`[${c.scen} 大地圖${c.map === '1' ? '開' : '關'} seed=${c.seed}] 差異季=${r.diffSeasons} 首差季=${r.firstDiff ?? '-'} A:${fmtCounts(r.countsA)} | B:${fmtCounts(r.countsB)}`);
        if (r.diagA || r.diagB) lines.push(`  advanceRivalSeason 首季 events A=${r.diagA} B=${r.diagB}`);
        if (r.topPaths.length) lines.push('  差異路徑: ' + r.topPaths.map(([k, n]: [string, number]) => `${k}×${n}`).join(', '));
    }
    if (pcCells.length) {
        lines.push('--- 陽性對照（B 只開一個開關，對 A 比）---');
        for (const c of pcCells) {
            const a = JSON.parse(fs.readFileSync(file('A', { seed: c.seed, map: c.map, scen: c.scen }), 'utf8'));
            const bs = JSON.parse(fs.readFileSync(path.join(outDir, `Bsw-${c.sw}-${c.seed}-m${c.map}-${c.scen}.json`), 'utf8'));
            const r = compareCell(a, bs);
            result.push({ positive: c, ...r });
            lines.push(`${c.sw} [${c.scen} 大地圖${c.map === '1' ? '開' : '關'}]: 差異季=${r.diffSeasons} 抓到=${r.diffSeasons > 0 ? '是' : '否'} B(開):${fmtCounts(r.countsB)} 路徑=${r.topPaths.map(([k, n]: [string, number]) => `${k}×${n}`).join(',') || '-'}`);
        }
    }
    const first = result.find((r) => !r.positive);
    if (first) {
        lines.push(`落盤鍵（深度2）只在 B：${first.persistedOnlyB.join(',') || '無'}`);
        lines.push(`落盤鍵只在 A：${first.persistedOnlyA.join(',') || '無'}`);
        lines.push(`落盤頂層鍵只在 B：${first.persistedTopOnlyB.join(',') || '無'}；只在 A：${first.persistedTopOnlyA.join(',') || '無'}`);
        lines.push(`createSnapshot 含 ${NAMED_KEYS.map((k) => `${k}:A=${first.snapHasA[k]}/B=${first.snapHasB[k]}`).join(' ')}`);
    }
    lines.unshift(`cells=${cells.length} T=${T} 有差異的季數合計=${totalDiffSeasons} 扣除欄位(實際出現)=${[...allRemoved].join(',') || '無'}`);
    fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 1));
    fs.writeFileSync(path.join(outDir, 'summary.txt'), lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    return totalDiffSeasons > 0 ? 1 : 0;
}

if (IS_CHILD) {
    child().then(() => process.exit(0), (e) => { process.stderr.write(String(e?.stack ?? e) + '\n'); process.exit(2); });
} else {
    outer().then((code) => process.exit(code), (e) => { console.error(String(e?.stack ?? e)); process.exit(2); });
}
