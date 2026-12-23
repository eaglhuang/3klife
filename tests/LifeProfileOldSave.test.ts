/**
 * LifeProfileOldSave.test.ts — 舊存檔與損壞 lifeProfile 的載入（PROG-2-12774）
 *
 * 鎖住：
 * - 沒有 lifeProfile 欄位的舊存檔照常載入，其他欄位不變；沒有人生事件時不寫入欄位（版號不升）。
 * - 舊檔第一次有人生事件時自動建出 lifeProfile；再存再讀內容一致。
 * - lifeProfile 損壞（非物件、陣列、亂碼、型別錯、版本錯、字典戳記對不上…）時，整份存檔仍載入，其他欄位不變。
 *
 * Unity 對照：像 PlayerPrefs 裡多了一個壞掉的子鍵，遊戲不能因此整包讀不進來。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { LifeProfileSave } from '../assets/scripts/shared/LifeProfileStore';

type RawSave = Record<string, unknown>;
type OathSession = { _noteLifeOath(ids: string[]): void };

const SEED_BASE = 81;
const PAIR = ['guan-yu', 'liu-bei'];

function makeSession(seed: number, adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession(seed);
    session.setSaveService(new PlayerSaveService(adapter));
    return session;
}

/** 鍵名排序後的 JSON 字串（同內容不同鍵序視為相同） */
function canon(value: unknown): string {
    return JSON.stringify(value, (_key, v: unknown) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
        const sorted: RawSave = {};
        for (const k of Object.keys(v as RawSave).sort()) sorted[k] = (v as RawSave)[k];
        return sorted;
    });
}

/** 快照去掉 lifeProfile 後的字串，用來比「其他欄位不變」 */
function withoutLife(session: GameSession): string {
    const copy = JSON.parse(JSON.stringify(session.createSnapshot(new Date(0)))) as RawSave;
    delete copy.lifeProfile;
    return canon(copy);
}

async function rawOf(adapter: MemoryStorageAdapter): Promise<RawSave> {
    return JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY))) as RawSave;
}

/** 建一局新遊戲、存檔，回傳「其他欄位」的基準字串（存檔內不含 lifeProfile） */
async function writeBaseline(adapter: MemoryStorageAdapter, seed: number): Promise<string> {
    const session = makeSession(seed, adapter);
    session.startNewGame(seed);
    const reference = withoutLife(session);
    await session.save();
    const raw = await rawOf(adapter);
    delete raw.lifeProfile;
    await adapter.set(PLAYER_SAVE_KEY, raw);
    return reference;
}

export function createLifeProfileOldSaveSuite(): TestSuite {
    const suite = new TestSuite('LifeProfile 舊存檔與損壞檔載入（PROG-2-12774）');

    suite.test('沒有 lifeProfile 的舊存檔載入成功，其他欄位不變，沒有事件時不寫入欄位', async () => {
        const adapter = new MemoryStorageAdapter();
        const reference = await writeBaseline(adapter, SEED_BASE);
        const session = makeSession(SEED_BASE + 1, adapter);
        assert.isTrue(await session.load(), '舊存檔載入');
        assert.equals(reference, withoutLife(session), '其他欄位不變');
        assert.equals(null, session.lifeProfileOf('guan-yu'), '尚無紀錄');
        await session.save();
        assert.isTrue((await rawOf(adapter)).lifeProfile === undefined, '沒有事件就不寫入');
    });

    suite.test('舊存檔第一次有人生事件時自動建出 lifeProfile，再存再讀內容一致', async () => {
        const adapter = new MemoryStorageAdapter();
        await writeBaseline(adapter, SEED_BASE + 2);
        const first = makeSession(SEED_BASE + 3, adapter);
        assert.isTrue(await first.load(), '舊存檔載入');
        (first as unknown as OathSession)._noteLifeOath(PAIR);
        await first.save();
        const savedOnce = (await rawOf(adapter)).lifeProfile as LifeProfileSave | undefined;
        assert.isTrue(!!savedOnce?.p?.['guan-yu'], '自動建出 lifeProfile');

        const second = makeSession(SEED_BASE + 4, adapter);
        assert.isTrue(await second.load(), '讀回');
        assert.equals(JSON.stringify(first.lifeProfileOf('guan-yu')), JSON.stringify(second.lifeProfileOf('guan-yu')), '武將檔案一致');
        assert.equals(withoutLife(first), withoutLife(second), '其他欄位與寫入當下一致');

        await second.save();
        const savedTwice = (await rawOf(adapter)).lifeProfile as LifeProfileSave | undefined;
        assert.equals(JSON.stringify(savedOnce), JSON.stringify(savedTwice), '再存一次內容一致');
    });

    const broken: Array<[string, unknown]> = [
        ['非物件（字串）', 'oops'],
        ['陣列', [1, 2, 3]],
        ['null', null],
        ['p 是字串', { d: 'x', p: 'garbage' }],
        ['p 為 null', { p: null }],
        ['亂碼字串', { p: { 'guan-yu': '亂碼%%##@@' } }],
        ['值不是字串', { p: { 'guan-yu': 123, 'liu-bei': null } }],
        ['版本錯', { p: { 'guan-yu': '9|f|A1||||' } }],
        ['字典戳記對不上', { d: '99.zzz', p: { 'guan-yu': '1|f|A1||||' } }],
    ];

    for (const [label, bad] of broken) {
        suite.test(`lifeProfile 損壞（${label}）：整份存檔仍載入，其他欄位不變，之後可再存再讀`, async () => {
            const adapter = new MemoryStorageAdapter();
            const seed = SEED_BASE + 10 + broken.findIndex((b) => b[0] === label);
            const reference = await writeBaseline(adapter, seed);
            const raw = await rawOf(adapter);
            raw.lifeProfile = bad;
            await adapter.set(PLAYER_SAVE_KEY, raw);

            const session = makeSession(seed + 100, adapter);
            assert.isTrue(await session.load(), '整份存檔仍載入');
            assert.equals(reference, withoutLife(session), '其他欄位不變');
            const read = session.lifeProfileOf('guan-yu');
            assert.isTrue(read === null || typeof read === 'object', '讀取不拋例外');

            await session.save();
            const again = makeSession(seed + 200, adapter);
            assert.isTrue(await again.load(), '再存再讀仍可載入');
            assert.equals(reference, withoutLife(again), '再讀其他欄位不變');
        });
    }

    return suite;
}
