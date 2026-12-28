/**
 * season-regress-131458-e47c5b75fc.ts — 換季層級對比：基準 131458dc39 對 r39（e47c5b75fc）與 r40（a05b1887e6，四開關預設全關）。
 *
 * 執行（於 3klife 根目錄）：
 *   git worktree add --detach ../cmpA 131458dc39
 *   git worktree add --detach ../cmpB e47c5b75fc
 *   兩邊各做 ln -sfn <3klife>/node_modules <worktree>/node_modules
 *   npx ts-node --transpile-only --project tsconfig.test.json tools_node/cloud-sim/season-regress-131458-e47c5b75fc.ts
 * 可選環境變數：
 *   A_ROOT／B_ROOT（預設 ../cmpA、../cmpB；r40 重跑時指向新的 worktree 路徑）
 *   T（季數，預設 40）、SEEDS（逗號，預設 20261227,20261228,20261229,20261230）
 *   MAPS（大地圖開關，預設 0,1：0＝關、1＝worldTableOn）、SCENS（plain,inject，預設兩者）
 *   OUT（結果目錄，預設 scratch/season-regress-131458-e47c5b75fc）
 *
 * 做法：兩邊各以子程序跑同種子、同名冊、同固定時鐘，GameSession.advanceSeason 連走 T 季，
 *   每季取 createSnapshot(new Date(0))；結尾 save 後另開一個會話 load，記錄讀檔期間 save 被呼叫的次數。
 * 情境 inject：開局放一個 believed 的假消息、一位已退役仍持虎符的武將、一位被擒的太守（直接改記憶體狀態），讀檔後不動作直接看。
 * 扣除欄位（v66 已同意的新欄位，只扣實際出現的）：progressSeq、pristine、heirCards、unificationSeen、intelBought、falseIntel。
 * REL／ERA 為覆蓋補強（REL=-60 逼諸侯敵對、ERA=1 歸零諸侯領土）；實測仍逼不出來犯與天下大亂，見報告。
 * 輸出：OUT/result.json（完整逐季差異）、OUT/summary.txt（重點）。
 * 退出碼：0＝全部一致；1＝有差異（明細看 summary）；2＝執行失敗。
 * 不改遊戲程式；worktree 由執行者自行 remove。子程序會把本檔複製成各 worktree 的 tools_node/cloud-sim/season-regress-child.ts。
 */
import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const IS_CHILD = process.env.CHILD === '1';
const REPO = path.join(__dirname, '..', '..');
const T = Number(process.env.T ?? 40);
const CHILD_NAME = 'season-regress-child.ts';
/** v66 已同意的新欄位：比對前扣除（頂層鍵） */
const ALLOWED_NEW_KEYS = ['progressSeq', 'pristine', 'heirCards', 'unificationSeen', 'intelBought', 'falseIntel'];
const FIXED_EPOCH_MS = Date.UTC(2027, 0, 1);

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

async function child(): Promise<void> {
    const SEED = Number(process.env.SEED);
    const MAP = process.env.MAP === '1';
    const INJECT = process.env.SCEN === 'inject';
    const OUTFILE = process.env.OUTFILE as string;
    const errors: string[] = [];
    const log: string[] = [];

    // 固定亂數與時鐘（要在任何遊戲模組載入前）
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
    if (MAP) require(p('assets/resources/data/world-city-start-owner.v1.json')).worldTableOn = true;

    const { services } = require(p('assets/scripts/core/managers/ServiceLoader'));
    const { GameSession, InMemoryRosterStore, GAME_SESSION_EVENTS } = require(p('assets/scripts/core/managers/GameSession'));
    const { LegacyService } = require(p('assets/scripts/core/services/LegacyService'));
    const { PlayerSaveService } = require(p('assets/scripts/core/services/PlayerSaveService'));
    const { MemoryStorageAdapter } = require(p('assets/scripts/core/storage/MemoryStorageAdapter'));
    const { createTallyHoldings, equipTally } = require(p('assets/scripts/core/systems/TigerTallyHoldings'));
    const { sys } = require('cc');
    try { sys.localStorage.removeItem('CLIENT_DEVICE_ID'); } catch { /* 無 localStorage 就略過 */ }
    services().initialize();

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

    if (INJECT) {
        // 1) 開局放一個 believed 的假消息（直接寫入 falseIntel，生效季＝下一季）
        const nation = session.rivals.nations[0];
        const season = session.gameTime.totalSeasonsElapsed + 1;
        session.falseIntel.set(nation.id, { ok: true, nationId: nation.id, season, believed: true });
        log.push(`inject falseIntel nation=${nation.id} season=${season}`);
        // 2) 一位已退役的武將，仍持有虎符（先走真實退役，再直接把虎符掛在他身上）
        await session.retireGeneral('cao');
        const uid = 'TT-INJ-ZHANG';
        (session as any)._tallyCards[uid] = { uid, templateId: 'inject-tally', sourceGeneralUid: 'cao', quality: 'R', score: 1, source: 'retire', producedSeason: 1 };
        (session as any)._tallyHoldings = equipTally(createTallyHoldings([uid]), uid, 'cao').state;
        log.push('inject tally on retired cao');
        // 3) 一位被擒的太守（先指派太守，再把他放進我方監獄名單）
        const gov = session.assignGovernor('farming', 'zhao');
        log.push(`assign governor zhao ok=${gov?.ok}`);
        (session as any)._prison.prisoners.push({ targetUid: 'zhao', targetName: 'zhao', imprisonedSeason: 1, yieldPerSeason: { intel: 0, resource: 0 } });
        (session as any)._prison.everCaptured = true;
        log.push('inject captured governor zhao');
    }

    // 覆蓋補強（起始狀態逼出來；未設環境變數就不動）
    // REL=n：每季結算前把所有諸侯交情改成 n（不動 atWar），逼出來犯（同 E 量具的 TEN_REL）
    const REL = process.env.REL;
    if (REL !== undefined && REL !== '') {
        const tickRivals = session._tickRivals.bind(session);
        session._tickRivals = () => {
            session._rivals = { ...session.rivals, nations: session.rivals.nations.map((n: any) => ({ ...n, relation: Number(REL) })) };
            return tickRivals();
        };
        log.push(`force relation=${REL}`);
    }
    // ERA=1：開局把諸侯領土歸零，讓玩家領土占比逼到門檻，逼出天下大亂重組
    if (process.env.ERA === '1') {
        session._rivals = { ...session.rivals, nations: session.rivals.nations.map((n: any) => ({ ...n, territories: 0 })) };
        log.push(`force era: rival territories=0 player=${session.playerDomainCount} nations=${session.rivals.nations.map((n: any) => n.territories).join(',')}`);
    }

    const seasons: any[] = [];
    for (let i = 1; i <= T; i++) {
        curSeason = i;
        const before = saveCalls;
        try {
            await session.advanceSeason(FIXED_EPOCH_MS);
        } catch (e: any) {
            errors.push(`S${i} advanceSeason 例外 ${String(e?.message ?? e).slice(0, 200)}`);
            break;
        }
        const snap = session.createSnapshot(new Date(0));
        seasons.push({
            i, total: session.gameTime.totalSeasonsElapsed, y: session.gameTime.currentYear, q: session.gameTime.currentSeason,
            saves: saveCalls - before, events: seasonEvents.splice(0), snap: JSON.parse(JSON.stringify(snap)),
        });
    }

    // 存檔 → 另開會話讀檔，記錄讀檔期間 save 被呼叫次數與讀回的快照（讀檔後不動作）
    let load: any = { ok: false };
    try {
        await session.save();
        const pre = JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))));
        const again = build(adapter, []);
        saveCalls = 0;
        const ok = await again.load();
        load = { ok: !!ok, saveCalls, snap: JSON.parse(JSON.stringify(again.createSnapshot(new Date(0)))), pre };
    } catch (e: any) {
        errors.push(`讀檔例外 ${String(e?.message ?? e).slice(0, 200)}`);
    }

    fs.writeFileSync(OUTFILE, JSON.stringify({ seed: SEED, map: MAP, scen: INJECT ? 'inject' : 'plain', inject: log, seasons, load, errors }));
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

async function outer(): Promise<number> {
    const roots = {
        A: path.resolve(REPO, process.env.A_ROOT ?? '../cmpA'),
        B: path.resolve(REPO, process.env.B_ROOT ?? '../cmpB'),
    };
    const outDir = path.resolve(REPO, process.env.OUT ?? 'scratch/season-regress-131458-e47c5b75fc');
    fs.mkdirSync(outDir, { recursive: true });
    const seeds = (process.env.SEEDS ?? '20261227,20261228,20261229,20261230').split(',').map(Number);
    const maps = (process.env.MAPS ?? '0,1').split(',');
    const scens = (process.env.SCENS ?? 'plain,inject').split(',');
    for (const r of Object.values(roots)) {
        fs.mkdirSync(path.join(r, 'tools_node', 'cloud-sim'), { recursive: true });
        fs.copyFileSync(__filename, path.join(r, 'tools_node', 'cloud-sim', CHILD_NAME));
    }
    const cells = seeds.flatMap((seed) => maps.flatMap((map) => scens.map((scen) => ({ seed, map, scen }))));
    const jobs: (() => Promise<number>)[] = [];
    const file = (v: string, c: { seed: number; map: string; scen: string }) => path.join(outDir, `${v}-${c.seed}-m${c.map}-${c.scen}.json`);
    for (const c of cells) for (const v of ['A', 'B'] as const) {
        jobs.push(() => runChild(roots[v], { SEED: String(c.seed), MAP: c.map, SCEN: c.scen, T: String(T), OUTFILE: file(v, c) }));
    }
    const codes = await runPool(jobs, 6);
    if (codes.some((x) => x !== 0)) { console.error('有子程序失敗，見 stderr'); return 2; }

    const lines: string[] = [];
    let totalDiffSeasons = 0;
    const allRemoved = new Set<string>();
    const sumByCell: any[] = [];
    for (const c of cells) {
        const a = JSON.parse(fs.readFileSync(file('A', c), 'utf8'));
        const b = JSON.parse(fs.readFileSync(file('B', c), 'utf8'));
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
                for (const pth of out) {
                    const key = pth.split('.').slice(0, 2).join('.');
                    pathCount.set(key, (pathCount.get(key) ?? 0) + 1);
                }
            }
        }
        const evA = JSON.stringify(a.seasons.map((s: any) => s.events));
        const evB = JSON.stringify(b.seasons.map((s: any) => s.events));
        const invA = a.seasons.flatMap((s: any) => s.events.filter((e: any) => e.name.includes('rival')).map((e: any) => ({ s: s.i, e: e.payload })));
        const invB = b.seasons.flatMap((s: any) => s.events.filter((e: any) => e.name.includes('rival')).map((e: any) => ({ s: s.i, e: e.payload })));
        const eraA = a.seasons.filter((s: any) => s.events.some((e: any) => e.name.includes('era'))).map((s: any) => s.i);
        const eraB = b.seasons.filter((s: any) => s.events.some((e: any) => e.name.includes('era'))).map((s: any) => s.i);
        const loadDiff = a.load.ok && b.load.ok ? deepDiff(clean(a.load.snap, new Set()), clean(b.load.snap, new Set()), 'save', [], 5) : null;
        const rt = (x: any) => x.load.ok ? (() => { const o: string[] = []; deepDiff(clean(x.load.pre, new Set()), clean(x.load.snap, new Set()), 'save', o, 5); return o.length; })() : -1;
        for (const k of removedA) allRemoved.add(k);
        for (const k of removedB) allRemoved.add(k);
        totalDiffSeasons += diffSeasons.length;
        sumByCell.push({
            cell: `seed=${c.seed} 大地圖=${c.map === '1' ? '開' : '關'} 情境=${c.scen}`,
            errA: a.errors.length, errB: b.errors.length,
            removedA: [...removedA], removedB: [...removedB],
            diffSeasons: diffSeasons.length, firstDiff: diffSeasons[0]?.i ?? null,
            topPaths: [...pathCount.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8),
            invasionsSame: JSON.stringify(invA) === JSON.stringify(invB), invA: invA.length, invB: invB.length,
            eraA, eraB, eventsSame: evA === evB,
            saveCallsLoadA: a.load.saveCalls ?? null, saveCallsLoadB: b.load.saveCalls ?? null,
            loadDiffPaths: loadDiff ? loadDiff.slice(0, 5) : null, roundTripDiffA: rt(a), roundTripDiffB: rt(b),
            inject: a.inject ?? [],
        });
    }
    fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ T, cells: sumByCell }, null, 1));
    lines.push(`cells=${cells.length} T=${T} 有差異的季數合計=${totalDiffSeasons} 扣除欄位(實際出現)=${[...allRemoved].join(',') || '無'}`);
    for (const s of sumByCell) {
        lines.push(`${s.cell}: 差異季=${s.diffSeasons} 首差季=${s.firstDiff ?? '-'} 來犯同=${s.invasionsSame}(${s.invA}/${s.invB}) 天下大亂季A=${s.eraA.join('|') || '-'} B=${s.eraB.join('|') || '-'} 讀檔save次數A=${s.saveCallsLoadA} B=${s.saveCallsLoadB} 讀檔往返差A=${s.roundTripDiffA} B=${s.roundTripDiffB}`);
        if (s.topPaths.length) lines.push('  差異路徑: ' + s.topPaths.map(([k, n]: [string, number]) => `${k}×${n}`).join(', '));
    }
    fs.writeFileSync(path.join(outDir, 'summary.txt'), lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    return totalDiffSeasons > 0 ? 1 : 0;
}

if (IS_CHILD) {
    child().then(() => process.exit(0), (e) => { process.stderr.write(String(e?.stack ?? e) + '\n'); process.exit(2); });
} else {
    outer().then((code) => process.exit(code), (e) => { console.error(String(e?.stack ?? e)); process.exit(2); });
}
