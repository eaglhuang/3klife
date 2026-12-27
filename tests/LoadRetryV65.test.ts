/**
 * v65 載入重試：loadJson 失敗重試 2 次（400ms／1200ms）、資源表沒有的路徑不重試、
 * 並發呼叫共用同一輪；任務板 mission-boards 重試後仍失敗時給空板，任務進度不變。
 */
import { assert, TestSuite } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';
import { assetManager, resources } from 'cc';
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
    const am = assetManager as any;
    const origLoad = r.load;
    const origInfo = r.getInfoWithPath;
    const origLoadAny = am.loadAny;
    r.load = (path: string, _type: unknown, cb: LoadCb) => loadImpl(path, cb);
    // 重試那一輪走 assetManager.loadAny（帶 maxRetryCount: 0），這裡接到同一個假實作
    am.loadAny = (path: string, _opts: unknown, _progress: unknown, cb: LoadCb) => loadImpl(path, cb);
    r.getInfoWithPath = (path: string) => (inTable(path) ? { path } : null);
    return body().finally(() => { r.load = origLoad; r.getInfoWithPath = origInfo; am.loadAny = origLoadAny; });
}

function failing(error: Error, calls: string[], succeedOn?: number): (path: string, cb: LoadCb) => void {
    return (path, cb) => {
        calls.push(path);
        if (succeedOn !== undefined && calls.length === succeedOn) cb(null, { json: { ok: true }, addRef() { return this; } });
        else cb(error, null);
    };
}

async function degradedBundle() {
    const loaded = await loadMissionDataBundle(async (p) => {
        if (p === 'data/mission-boards') throw new Error('503');
        return readRes(p);
    });
    if (!loaded.ok || !loaded.boardsDegraded) throw new Error('expected degraded bundle');
    return loaded.bundle;
}

function openCards(session: GameSession) {
    const b = session.missionService!.getBoard();
    if (!b.ok) throw new Error('board');
    return b.value.missions.filter((m) => m.status === 'OPEN');
}

async function reload(adapter: MemoryStorageAdapter): Promise<GameSession> {
    const restored = new GameSession();
    restored.setRosterStore(new InMemoryRosterStore([]));
    restored.setSaveService(new PlayerSaveService(adapter));
    await restored.load();
    return restored;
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

    suite.test('任務板失敗（降級）→ 新玩家：不建服務、存檔不寫空板；之後載入成功照常產生 12 張、不重複', async () => {
        const adapter = new MemoryStorageAdapter();
        const degraded = await degradedBundle();
        const session = await newSession(adapter);
        assert.isFalse(session.bindMissionData(degraded, fakeWallet()), '降級時不產生');
        assert.isFalse(session.hallMissionsReady);
        await session.save();
        const restored = await reload(adapter);
        assert.isFalse(restored.hallMissionsReady, '存檔裡沒有任務空板');
        assert.isTrue(restored.bindMissionData(realBundle(), fakeWallet()), '正常載入才第一次產生');
        const cards = openCards(restored);
        assert.equals(12, cards.length);
        assert.equals(cards.length, new Set(cards.map((c) => c.id)).size, '沒有重複');
    });

    suite.test('任務板失敗（降級）→ 舊玩家：有存檔的任務經一般存檔後原樣保留，載入成功後不少領不重複', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = await newSession(adapter);
        session.bindMissionData(realBundle(), fakeWallet());
        await session.save();
        const before = JSON.stringify(session.missionService!.getSnapshot());

        const restored = await reload(adapter);
        assert.isFalse(restored.bindMissionData(await degradedBundle(), fakeWallet()), '降級時不補板、不遷移');
        await restored.save();

        const again = await reload(adapter);
        assert.isFalse(again.bindMissionData(realBundle(), fakeWallet()), '有存檔就不重新產生');
        assert.equals(before, JSON.stringify(again.missionService!.getSnapshot()));
        assert.equals(12, openCards(again).length);
    });
    return suite;
}
