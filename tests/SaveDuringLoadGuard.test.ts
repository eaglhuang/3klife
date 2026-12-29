/**
 * SaveDuringLoadGuard.test.ts — GameSession.load() 未完成前呼叫 save()：不可寫檔、也不可默默丟掉。
 *
 * 規則：讀檔期間的 save() 只記下「要存」並立刻回傳（不 await 讀檔，避免 load 內部自己 await 造成死結）；
 * 讀完後若記憶體狀態和剛讀到的檔案不同（或根本沒有舊檔），就補存一次；狀態一樣就不寫。
 * 讀檔失敗時照現行處理（PlayerSaveService 擋存檔、原檔不動），失敗不會讓之後的讀檔／存檔永遠被擋。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';

/** 可以卡住主檔讀取、也可以讓下一次主檔讀取失敗的假儲存；只算主檔鍵的寫入次數 */
class GateStorage extends MemoryStorageAdapter {
    public gate: Promise<void> | null = null;
    public failNextRead = false;
    public mainWrites = 0;
    public override async get<T>(key: string): Promise<T | null> {
        if (key === PLAYER_SAVE_KEY) {
            if (this.gate) await this.gate;
            if (this.failNextRead) { this.failNextRead = false; throw new Error('讀取失敗（測試）'); }
        }
        return super.get<T>(key);
    }
    public override async set<T>(key: string, value: T): Promise<void> {
        if (key === PLAYER_SAVE_KEY) this.mainWrites += 1;
        await super.set(key, value);
    }
}

function rig(storage: GateStorage): GameSession {
    const store = new PlayerSaveService(storage);
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new ApiSaveGateway(bundle.api, store));
    return session;
}

/** 先用一局正常存好一份舊檔（由 GameSession 自己寫，格式與遊戲一致） */
async function seedOldSave(storage: GateStorage): Promise<string> {
    await rig(storage).save();
    const raw = await MemoryStorageAdapter.prototype.get.call(storage, PLAYER_SAVE_KEY);
    assert.isTrue(raw !== null, '前提：舊檔已寫入');
    storage.mainWrites = 0;
    return JSON.stringify(raw);
}

/** 直接讀底層值，不經過讀取閘門（閘門關著時一般 get 會等到放行） */
async function stored(storage: GateStorage): Promise<string> {
    return JSON.stringify(await MemoryStorageAdapter.prototype.get.call(storage, PLAYER_SAVE_KEY));
}

/** 開始讀檔但先卡在主檔讀取上；回傳放行函式與讀檔 Promise */
function holdLoad(storage: GateStorage, session: GameSession) {
    let release!: () => void;
    storage.gate = new Promise<void>((done) => { release = done; });
    const loading = session.load();
    const pending: Promise<unknown>[] = [];
    const during = (): void => { pending.push(session.save().catch(() => undefined)); };
    const open = (): void => { storage.gate = null; release(); };
    return { loading, open, during, settle: () => Promise.all(pending) };
}

const tick = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

export function createSaveDuringLoadGuardSuite(): TestSuite {
    const suite = new TestSuite('SaveDuringLoadGuard（讀檔未完成前的存檔：不寫、不丟，讀完補一次）');

    suite.test('(1) 讀檔等待中 save：原存檔不變，讀完狀態沒變也不改寫', async () => {
        const storage = new GateStorage();
        const original = await seedOldSave(storage);
        const session = rig(storage);
        const { loading, open, during, settle } = holdLoad(storage, session);
        await tick();
        const writesBefore = storage.mainWrites;
        during();
        assert.equals(writesBefore, storage.mainWrites, '讀檔等待中不可寫主檔');
        assert.equals(original, await stored(storage), '等待中原存檔不變');
        open();
        assert.isTrue(await loading);
        await settle();
        assert.equals(original, await stored(storage), '讀完狀態沒變，原存檔不變');
    });

    suite.test('(2) 讀檔失敗：原檔不被覆蓋；之後讀檔成功就能存', async () => {
        const storage = new GateStorage();
        const original = await seedOldSave(storage);
        const session = rig(storage);
        const { loading, open, during, settle } = holdLoad(storage, session);
        await tick();
        during();
        storage.failNextRead = true;
        open();
        let failed = false;
        try { await loading; } catch { failed = true; }
        await settle();
        assert.isTrue(failed, '前提：讀檔失敗');
        assert.equals(original, await stored(storage), '讀檔失敗時原檔不可被覆蓋');
        // 現行失敗處理：讀檔失敗後仍擋存檔，不會拿空白記憶體蓋舊檔
        let blocked = false;
        try { await session.save(); } catch { blocked = true; }
        assert.isTrue(blocked, '現行處理：讀檔失敗後存檔仍被擋');
        assert.equals(original, await stored(storage));
        // 重新讀檔成功後，存檔照常可以寫
        assert.isTrue(await session.load());
        const before = storage.mainWrites;
        await session.save();
        assert.isTrue(storage.mainWrites > before, '讀檔成功後存檔確實寫入');
    });

    suite.test('(3) 新玩家（沒有舊檔）：讀檔期間 save，讀完後第一次存檔成功', async () => {
        const storage = new GateStorage();
        const session = rig(storage);
        const { loading, open, during, settle } = holdLoad(storage, session);
        await tick();
        during();
        assert.equals('null', await stored(storage), '讀檔期間不可寫第一份檔');
        open();
        assert.isFalse(await loading, '沒有舊檔時 load 回 false');
        await settle();
        assert.isTrue((await stored(storage)) !== 'null', '讀完後補存出第一份檔');
        const before = storage.mainWrites;
        await session.save();
        assert.isTrue(storage.mainWrites > before, '之後的正常存檔也會寫');
    });

    suite.test('(4) 等待中多次 save：讀完只補寫一次', async () => {
        const storage = new GateStorage();
        const session = rig(storage);
        const { loading, open, during, settle } = holdLoad(storage, session);
        await tick();
        during(); during(); during();
        assert.equals(0, storage.mainWrites, '等待中零次寫入');
        open();
        await loading;
        await settle();
        assert.equals(1, storage.mainWrites, '連續三次 save 只補寫一次');
    });

    suite.test('(5) 讀完狀態沒變：不必多寫', async () => {
        const storage = new GateStorage();
        await seedOldSave(storage);
        const session = rig(storage);
        const { loading, open, during, settle } = holdLoad(storage, session);
        await tick();
        during();
        open();
        assert.isTrue(await loading);
        await settle();
        assert.equals(0, storage.mainWrites, '讀完與檔案一致時不寫');
    });

    return suite;
}
