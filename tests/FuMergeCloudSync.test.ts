/** 傅肜併傅彤 × 雲端同步：真的 SyncManager／CloudSaveSync／同步伺服器（記憶體、127.0.0.1） */
import { sys } from 'cc';
import { TestSuite, assert } from './TestRunner';
import { SyncManager, EVENT_SAVE_CONFLICT_RESOLVED, SaveSyncOutcome } from '../assets/scripts/core/systems/SyncManager';
import { NetworkService } from '../assets/scripts/core/systems/NetworkService';
import { EventSystem } from '../assets/scripts/core/systems/EventSystem';
import { CloudSaveSync } from '../assets/scripts/core/managers/CloudSaveSync';
import { migrateFuMerge } from '../assets/scripts/core/storage/FuMergeMigration';
import { unknownServerRoots } from '../assets/scripts/core/systems/SyncServerRoots';
import { createDefaultPlayerStore, createSyncApp, PlayerStore } from '../server/src/sync';

const realFetch: typeof fetch = (globalThis as any).fetch;
type Save = Record<string, any>;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export const SAMPLE: Save = {
    discoveryLevel: 1,
    roster: [{ id: 'fu-shou', str: 72 }, { id: 'fu-tong', str: 74 }, { id: 'guan-yu', str: 97 }],
    economy: { treasury: { gold: 5, grain: 0 }, personalGold: { 'fu-shou': 300, 'fu-tong': 500 } },
    soulFragments: { 'fu-shou': { fromTemplateId: 'GEN_SHU_FU_SHOU', bloodlineId: 'BL_SHU_FU_SHOU', tp: 7 }, 'fu-tong': { fromTemplateId: 'GEN_SHU_FU_TONG', bloodlineId: 'BL_SHU_FU_TONG', tp: 5 } },
    friendships: { 'fu-shou': 40, 'fu-tong': 55 },
};

/** 玩家之後的進度：傅彤多賺 10 私銀、碎片 +1 */
function play(save: Save): Save {
    const next = copy(save);
    next.economy.personalGold['fu-tong'] += 10;
    next.soulFragments['fu-tong'].tp += 1;
    return next;
}

export type Scenario = 'cloudOld' | 'cloudOld409' | 'cloudOldOffline' | 'cloudMerged409' | 'bothMerged409' | 'serverWins' | 'bakRestore';
export const SCENARIOS: Scenario[] = ['cloudOld', 'cloudOld409', 'cloudOldOffline', 'cloudMerged409', 'bothMerged409', 'serverWins', 'bakRestore'];

export async function runScenario(name: Scenario, old: Save): Promise<string[]> {
    const store: PlayerStore = createDefaultPlayerStore();
    const player = store.PLAYER_TEST_01;
    let server: { close(cb: () => void): void } | null = null;
    const app = createSyncApp(store, { log: () => undefined });
    const port = await new Promise<number>((r) => { const l = app.listen(0, '127.0.0.1', () => r((l.address() as any).port)); server = l; });
    const oldFetch = (globalThis as any).fetch;
    (globalThis as any).fetch = realFetch;
    (sys as any).getNetworkType = () => sys.NetworkType.LAN;
    sys.localStorage.clear();
    const events = new EventSystem(); const net = new NetworkService(); const sync = new SyncManager();
    net.setup(events); sync.setServerUrl(`http://127.0.0.1:${port}`); sync.setup(events, net);
    await sync.whenHydrated();
    let local: Save = {};
    const cloud = new CloudSaveSync(sync, { applySnapshot: async (s: any) => { await new Promise((r) => setTimeout(r, 20)); local = copy(s); } }, () => undefined);
    const pending: Promise<void>[] = [];
    events.on(EVENT_SAVE_CONFLICT_RESOLVED, (o: SaveSyncOutcome) => { pending.push(cloud.onConflictResolved(o)); });
    const save = async (s: Save): Promise<void> => { local = s; await cloud.onSaved(copy(s) as any); await Promise.all(pending.splice(0)); };
    const load = (raw: Save): void => { local = migrateFuMerge(copy(raw)) as Save; cloud.onLoaded(copy(local) as any); };
    /** 別的裝置改了伺服器：錨點跟著換 */
    const otherDevice = (next: Save): void => { player.Save_Snapshot = copy(next); player.Last_Sync_Hash = 'OTHER'; };
    const problems: string[] = [];
    try {
        // 舊版程式上傳過的雲端檔（伺服器不收的欄位本來就不在）
        const uploaded = copy(old);
        for (const root of unknownServerRoots(uploaded)) delete uploaded[root];
        player.Save_Snapshot = uploaded;
        const merged = migrateFuMerge(copy(old)) as Save;
        let gold = merged.economy.personalGold['fu-tong'];
        let tp = merged.soulFragments['fu-tong'].tp;
        const progress = (): Promise<void> => { gold += 10; tp += 1; return save(play(local)); };

        if (name === 'cloudOld') { load(old); await progress(); }
        if (name === 'cloudOld409') { load(old); otherDevice({ ...(player.Save_Snapshot as Save), discoveryLevel: 9 }); await progress(); }
        if (name === 'cloudOldOffline') {
            load(old);
            (net as any)._isOnline = false; await progress(); // 合併後離線，重開遊戲
            (net as any)._isOnline = true; load(local); await progress();
        }
        if (name === 'cloudMerged409') { otherDevice({ ...(migrateFuMerge(copy(player.Save_Snapshot as Save)) as Save), discoveryLevel: 9 }); load(old); await progress(); }
        if (name === 'bothMerged409') {
            load(old); await progress();
            otherDevice({ ...(player.Save_Snapshot as Save), discoveryLevel: 9 });
            await progress();
        }
        if (name === 'serverWins') {
            load(old);
            const s = copy(player.Save_Snapshot as Save); s.roster = s.roster.slice(0, 1).concat(s.roster.filter((g: Save) => String(g.id).startsWith('fu-')).slice(0, 2));
            s.roster = (old.roster as Save[]).filter((g) => String(g.id).startsWith('fu-'));
            otherDevice(s);
            const next = copy(local); next.roster[next.roster.length - 1].str += 1;
            await save(next);                    // 重套失敗→伺服器版
            gold = merged.economy.personalGold['fu-tong']; tp = merged.soulFragments['fu-tong'].tp;
            await progress();
        }
        if (name === 'bakRestore') {
            load(old); await progress();
            load(old);                            // 主檔壞了，退回併前的 .bak
            gold = merged.economy.personalGold['fu-tong']; tp = merged.soulFragments['fu-tong'].tp;
            await progress();
        }

        const check = (label: string, s: Save): void => {
            const text = JSON.stringify({ ...s, commandOutbox: undefined });
            if (/fu-shou|FU_SHOU/.test(text)) problems.push(`${label} 帶回 fu-shou：${Object.keys(s).filter((k) => k !== 'commandOutbox' && /fu-shou|FU_SHOU/.test(JSON.stringify(s[k]))).join(',')}`);
            const g = s.economy?.personalGold?.['fu-tong']; const t = s.soulFragments?.['fu-tong']?.tp;
            if (g !== gold) problems.push(`${label} 私銀 ${g} 應 ${gold}`);
            if (t !== tp) problems.push(`${label} 碎片 ${t} 應 ${tp}`);
            const ids = (s.roster ?? []).filter((x: Save) => x.id === 'fu-tong').length;
            if (ids !== 1) problems.push(`${label} 傅彤 ${ids} 人`);
            for (const root of ['inventoryRecords', 'lordSum', 'lordDeeds']) {
                if (JSON.stringify(s[root]) !== JSON.stringify(merged[root])) problems.push(`${label} ${root} 與併後不同`);
            }
        };
        check('雲端', player.Save_Snapshot as Save);
        check('本機', local);
        if (/409/.test(name) && (player.Save_Snapshot as Save).discoveryLevel !== 9) problems.push('另一裝置的進度被蓋掉');
        const before = JSON.stringify(player.Save_Snapshot);
        const beforeLocal = JSON.stringify(local);
        await save(copy(local));
        load(local); await save(copy(local));
        if (JSON.stringify(player.Save_Snapshot) !== before) problems.push('再同步雲端又變');
        if (JSON.stringify(local) !== beforeLocal) problems.push('再同步本機又變');
    } finally {
        (globalThis as any).fetch = oldFetch;
        await new Promise<void>((r) => server!.close(() => r()));
        await sync.flushLocalState();
    }
    return problems;
}

/** 假 fetch：記下打了哪些端點；pull 的回應由呼叫端決定 */
async function rig(pull: () => { status: number; body: unknown }): Promise<{ sync: SyncManager; calls: string[]; done: () => void }> {
    const old = (globalThis as any).fetch;
    const calls: string[] = [];
    (globalThis as any).fetch = async (url: string) => {
        const path = String(url).replace('http://fake', '');
        calls.push(path);
        const r = path === '/sync/pull' ? pull() : { status: 200, body: { success: true } };
        return { ok: r.status === 200, status: r.status, json: async () => r.body, clone() { return this; } };
    };
    (sys as any).getNetworkType = () => sys.NetworkType.LAN;
    sys.localStorage.clear();
    const events = new EventSystem(); const net = new NetworkService(); const sync = new SyncManager();
    net.setup(events); sync.setServerUrl('http://fake'); sync.setup(events, net);
    await sync.whenHydrated();
    return { sync, calls, done: () => { (globalThis as any).fetch = old; } };
}
const pulled = (snapshot: unknown) => () => ({ status: 200, body: { success: true, snapshot, anchorHash: 'INIT_HASH' } });
const count = (calls: string[], path: string): number => calls.filter((c) => c === path).length;

export function createFuMergeCloudSyncSuite(): TestSuite {
    const suite = new TestSuite('FuMergeCloudSync (傅肜併傅彤 × 雲端同步)');
    suite.test('顯示名傅肜併後不加尾碼', () => {
        const out = migrateFuMerge({ journalEntries: [{ name: '傅肜' }, { name: '傅彤' }] }) as Save;
        assert.equals('[{"name":"傅彤"},{"name":"傅彤"}]', JSON.stringify(out.journalEntries));
    });
    const send = async (pull: () => { status: number; body: unknown }, expected: string, posts: number): Promise<void> => {
        const r = await rig(pull);
        try {
            assert.equals(expected, (await r.sync.syncDelta({}, copy(SAMPLE))).status);
            assert.equals(posts, count(r.calls, '/sync/delta'));
        } finally { r.done(); }
    };
    suite.test('雲端沒有存檔（snapshot null）：照常上傳', () => send(pulled(null), 'synced', 1));
    suite.test('雲端沒有存檔（pull 404）：照常上傳', () => send(() => ({ status: 404, body: {} }), 'synced', 1));
    suite.test('雲端空存檔 {}：照常上傳', () => send(pulled({}), 'synced', 1));
    suite.test('pull 連線失敗：排佇列、不送 delta', () => send(() => { throw new Error('offline'); }, 'failed', 0));
    suite.test('pull 500：排佇列、不送 delta', () => send(() => ({ status: 500, body: {} }), 'failed', 0));

    suite.test('讀檔（含換帳號）或換伺服器後重新查一次雲端', async () => {
        const r = await rig(pulled({}));
        try {
            const cloud = new CloudSaveSync(r.sync, { applySnapshot: async () => undefined }, () => undefined);
            await cloud.onSaved(copy(SAMPLE) as any); await cloud.onSaved(play(SAMPLE) as any);
            assert.equals(1, count(r.calls, '/sync/pull'), '確認過就不再拉');
            cloud.onLoaded(copy(SAMPLE) as any); await cloud.onSaved(play(SAMPLE) as any);
            assert.equals(2, count(r.calls, '/sync/pull'), '讀檔後要重查');
            r.sync.setServerUrl('http://fake'); await r.sync.syncDelta({}, copy(SAMPLE));
            assert.equals(3, count(r.calls, '/sync/pull'), '換伺服器後要重查');
        } finally { r.done(); }
    });

    suite.test('沒有傅彤：整份存檔只序列化查一次', async () => {
        const r = await rig(pulled({}));
        const save = { discoveryLevel: 1 };
        const real = JSON.stringify;
        let full = 0;
        JSON.stringify = ((v: any, ...rest: any[]) => { if (v === save) full++; return (real as any)(v, ...rest); }) as typeof JSON.stringify;
        try {
            for (let i = 0; i < 5; i++) await r.sync.syncDelta({}, save);
            assert.equals(1, full);
            assert.equals(0, count(r.calls, '/sync/pull'));
        } finally { JSON.stringify = real; r.done(); }
    });
    for (const name of SCENARIOS) {
        suite.test(name, async () => {
            assert.equals('', (await runScenario(name, SAMPLE)).join('；'));
        });
    }
    return suite;
}
