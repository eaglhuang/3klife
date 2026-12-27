/**
 * v65 載入重試：loadJson 失敗重試 2 次（400ms／1200ms）、資源表沒有的路徑不重試、
 * 並發呼叫共用同一輪；任務板 mission-boards 重試後仍失敗時給空板，任務進度不變。
 */
import { assert, TestSuite } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';
import { resources } from 'cc';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';
import { loadMissionDataBundle } from '../assets/scripts/core/mission/MissionLoader';
import { GameSession, InMemoryRosterStore, type HallMissionWallet } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { realBundle } from './mission/missionTestKit';

const resRoot = join(__dirname, '..', 'assets/resources');
const readRes = (p: string): unknown => JSON.parse(readFileSync(join(resRoot, `${p}.json`), 'utf8'));

type LoadCb = (err: Error | null, asset: unknown) => void;

/** 暫時換掉 resources.load／getInfoWithPath，測完還原 */
function withStubbedResources(
    loadImpl: (path: string, cb: LoadCb) => void,
    inTable: (path: string) => boolean,
    body: () => Promise<void>,
): Promise<void> {
    const r = resources as any;
    const origLoad = r.load;
    const origInfo = r.getInfoWithPath;
    r.load = (path: string, _type: unknown, cb: LoadCb) => loadImpl(path, cb);
    r.getInfoWithPath = (path: string) => (inTable(path) ? { path } : null);
    return body().finally(() => { r.load = origLoad; r.getInfoWithPath = origInfo; });
}

function failing(error: Error, calls: string[], succeedOn?: number): (path: string, cb: LoadCb) => void {
    return (path, cb) => {
        calls.push(path);
        if (succeedOn !== undefined && calls.length === succeedOn) cb(null, { json: { ok: true }, addRef() { return this; } });
        else cb(error, null);
    };
}

function fakeWallet(): HallMissionWallet {
    let gold = 5000;
    return { gold: () => gold, spend: (n: number) => { if (gold < n) return false; gold -= n; return true; }, grant: (n: number) => { gold += n; } };
}

async function newSession(adapter: MemoryStorageAdapter): Promise<GameSession> {
    services().initialize();
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setAutoSave(true);
    session.startNewGame(7);
    return session;
}

export function createLoadRetryV65Suite(): TestSuite {
    const suite = new TestSuite('LoadRetryV65 (loadJson 重試／資源不存在不重試／任務板空值保底)');

    suite.test('loadJson：第一次失敗、第二次成功 → 回傳成功結果，共 2 次請求', async () => {
        const rm = new ResourceManager();
        const calls: string[] = [];
        await withStubbedResources(failing(new Error('503'), calls, 2), () => true, async () => {
            const v = await rm.loadJson<any>('data/retry-test-a');
            assert.isTrue(v.ok === true);
            assert.equals(2, calls.length);
        });
    });

    suite.test('loadJson：三次都失敗 → 丟出原本的同一個錯誤，共 3 次請求', async () => {
        const rm = new ResourceManager();
        const calls: string[] = [];
        const err = new Error('503 service unavailable');
        await withStubbedResources(failing(err, calls), () => true, async () => {
            let thrown: unknown = null;
            try { await rm.loadJson('data/retry-test-b'); } catch (e) { thrown = e; }
            assert.isTrue(thrown === err, '應丟出同一個錯誤物件');
            assert.equals(3, calls.length);
        });
    });

    suite.test('loadJson：資源表沒有這個路徑 → 不重試，只請求 1 次', async () => {
        const rm = new ResourceManager();
        const calls: string[] = [];
        await withStubbedResources(failing(new Error('not found'), calls), () => false, async () => {
            let failed = false;
            try { await rm.loadJson('data/optional-missing-xyz'); } catch { failed = true; }
            assert.isTrue(failed);
            assert.equals(1, calls.length);
        });
    });

    suite.test('loadJson：同一路徑並發多次呼叫 → 共用同一輪重試（3 次請求，不是 9 次）', async () => {
        const rm = new ResourceManager();
        const calls: string[] = [];
        await withStubbedResources(failing(new Error('503'), calls), () => true, async () => {
            const results = await Promise.allSettled([rm.loadJson('data/retry-test-c'), rm.loadJson('data/retry-test-c'), rm.loadJson('data/retry-test-c')]);
            assert.isTrue(results.every((r) => r.status === 'rejected'));
            assert.equals(3, calls.length);
        });
    });

    suite.test('任務板：mission-boards 重試後仍失敗 → 空板保底，其餘任務資料照常，標記 boardsDegraded', async () => {
        const loaded = await loadMissionDataBundle(async (p) => {
            if (p === 'data/mission-boards') throw new Error('503');
            return readRes(p);
        });
        assert.isTrue(loaded.ok, '不因任務板失敗而整包拒絕');
        if (!loaded.ok) return;
        assert.isTrue(loaded.boardsDegraded);
        assert.equals(0, Object.keys(loaded.bundle.boards.walls).length);
        assert.isTrue(loaded.bundle.defs.size > 0, '任務定義照常');
    });

    suite.test('任務板：讀得到時不標記 boardsDegraded', async () => {
        const loaded = await loadMissionDataBundle(async (p) => readRes(p));
        assert.isTrue(loaded.ok);
        if (loaded.ok) assert.isFalse(loaded.boardsDegraded);
    });

    suite.test('任務板失敗時進度不變：有存檔的任務狀態綁定空板後逐字相同，且不產生新任務', async () => {
        const adapter = new MemoryStorageAdapter();
        const bundle = realBundle();
        const session = await newSession(adapter);
        session.bindMissionData(bundle, fakeWallet());
        await session.save();
        const before = JSON.stringify(session.missionService!.getSnapshot());

        const degraded = await loadMissionDataBundle(async (p) => {
            if (p === 'data/mission-boards') throw new Error('503');
            return readRes(p);
        });
        assert.isTrue(degraded.ok && degraded.boardsDegraded);
        if (!degraded.ok) return;

        const restored = new GameSession();
        restored.setRosterStore(new InMemoryRosterStore([]));
        restored.setSaveService(new PlayerSaveService(adapter));
        await restored.load();
        const generated = restored.bindMissionData(degraded.bundle, fakeWallet());
        assert.isFalse(generated, '有存檔且不需補板，不產生也不應觸發存檔');
        assert.equals(before, JSON.stringify(restored.missionService!.getSnapshot()));
    });
    return suite;
}
