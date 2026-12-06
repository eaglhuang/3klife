/**
 * FirstDefeatFlagSave.test.ts — 新手首敗援兵旗標的存檔讀回（PROG-2-10408 補測）
 *
 * 鎖住：第一次觸發（story.trigger 寫入 first_defeat_reinforcement_used）→ 存進真實檔案 → 關掉重開讀檔，
 * 旗標仍為 true、再次將敗不觸發、劇本重送也被擋（不可重看）。
 * 存檔走真實檔案（JSON 檔，讀回時是全新的 adapter 與 GameSession），不是同一份記憶體物件。
 *
 * Unity 對照：像 PlayerPrefs 寫檔後重啟遊戲再讀的整合測試。
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { DataStorageAdapter, type StorageQueryFilter, type StorageStats } from '../assets/scripts/core/storage/DataStorageAdapter';
import {
    FIRST_DEFEAT_FLAG_KEY,
    FIRST_DEFEAT_STORY_ID,
    shouldTriggerFirstDefeatReinforcement,
    type FirstDefeatTriggerContext,
} from '../assets/scripts/core/systems/FirstDefeatReinforcement';
import { normalizeStoryConfig, type StoryConfigV1 } from '../assets/scripts/shared/story/StoryConfig';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';

/** 真實檔案後端：整份 kv 以 JSON 存在單一檔案；每次 set 即落檔，讀回一律從檔案來 */
class JsonFileStorageAdapter extends DataStorageAdapter {
    readonly adapterName = 'JsonFile (test)';

    constructor(private readonly file: string) {
        super();
    }

    private read(): Record<string, unknown> {
        if (!fs.existsSync(this.file)) return {};
        return JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, unknown>;
    }

    private write(data: Record<string, unknown>): void {
        fs.writeFileSync(this.file, JSON.stringify(data), 'utf8');
    }

    async init(): Promise<void> { /* 檔案按需建立 */ }

    async get<T>(key: string): Promise<T | null> {
        const data = this.read();
        return Object.prototype.hasOwnProperty.call(data, key) ? (data[key] as T) : null;
    }

    async set<T>(key: string, value: T): Promise<void> {
        const data = this.read();
        data[key] = value;
        this.write(data);
    }

    async delete(key: string): Promise<void> {
        const data = this.read();
        delete data[key];
        this.write(data);
    }

    async clear(): Promise<void> { this.write({}); }

    async query<T>(_storeName: string, _filters: StorageQueryFilter[], _limit?: number, _offset?: number): Promise<T[]> {
        return [];
    }

    async getStorageStats(): Promise<StorageStats> {
        return { usedBytes: -1, quotaBytes: -1, recordCount: Object.keys(this.read()).length };
    }

    async dispose(): Promise<void> { /* 無資源需釋放 */ }
}

/** 只放首敗援兵劇本；與正式 story-config.json 同一份設定經 normalize 後使用 */
function firstDefeatStories(): StoryConfigV1 {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'story-config.json'), 'utf8')) as { stories: unknown[] };
    return normalizeStoryConfig({ stories: raw.stories.filter((s) => (s as { id?: string }).id === FIRST_DEFEAT_STORY_ID) });
}

/** 開一個「遊戲程序」：每次都是全新的 GameSession 與 adapter，只共用同一個存檔檔案 */
function openGame(file: string) {
    const store = new PlayerSaveService(new JsonFileStorageAdapter(file));
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    const bundle = createLocalApi(store, { now: () => 9_000 });
    bundle.setStoryAuthority(session.storyAuthority());
    bundle.setStoryConfig(firstDefeatStories());
    return { session, api: bundle.api };
}

function lowHpCtx(flagUsed: boolean): FirstDefeatTriggerContext {
    return {
        result: 'enemy-win', retreated: false, cause: 'fortress', year: 1, flagUsed,
        isTutorial: false, isPreview: false, isDefense: false,
        playerGeneralHp: 50, playerGeneralMaxHp: 1000,
    };
}

export function createFirstDefeatFlagSaveSuite(): TestSuite {
    const suite = new TestSuite('FirstDefeatFlagSave (首敗援兵旗標存檔讀回 PROG-2-10408)');

    suite.test('第一次觸發後存檔→重載（真實檔案）：旗標仍為 true、再次將敗不觸發、劇本重送被擋', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-defeat-save-'));
        const file = path.join(dir, 'save.json');
        try {
            // 第一次戰敗：劇情框架寫入旗標，之後存檔
            const first = openGame(file);
            await first.session.load();
            const triggered = await first.api.cmd('story.trigger', { storyId: FIRST_DEFEAT_STORY_ID, refId: 'first-defeat' });
            assert.isFalse(isApiFail(triggered), '第一次應能觸發');
            assert.isTrue(first.session.storyAuthority().meta().flags[FIRST_DEFEAT_FLAG_KEY] === true, '觸發當下旗標為 true');
            await first.session.save();

            // 檔案內確實寫入旗標（讀的是磁碟上的檔，不是記憶體）
            const onDisk = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
            assert.isTrue(JSON.stringify(onDisk).indexOf(`"${FIRST_DEFEAT_FLAG_KEY}":true`) >= 0, '存檔檔案內應有 flags 旗標 true');

            // 重載：全新 session、全新 adapter，只從檔案讀
            const reloaded = openGame(file);
            await reloaded.session.load();
            assert.isTrue(reloaded.session.storyAuthority().meta().flags[FIRST_DEFEAT_FLAG_KEY] === true, '重載後旗標仍為 true');
            assert.isFalse(shouldTriggerFirstDefeatReinforcement(lowHpCtx(true)), '再次將敗不觸發');
            const again = await reloaded.api.cmd('story.trigger', { storyId: FIRST_DEFEAT_STORY_ID, refId: 'first-defeat-2' });
            assert.isTrue(isApiFail(again), '劇本不可重看，重載後再觸發應被擋');
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    suite.test('沒觸發過的存檔重載：旗標不存在，將敗仍會觸發（旗標只在觸發後寫入）', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-defeat-save-'));
        const file = path.join(dir, 'save.json');
        try {
            const first = openGame(file);
            await first.session.load();
            await first.session.save();
            const reloaded = openGame(file);
            await reloaded.session.load();
            assert.isFalse(reloaded.session.storyAuthority().meta().flags[FIRST_DEFEAT_FLAG_KEY] === true, '未觸發不應有旗標');
            assert.isTrue(shouldTriggerFirstDefeatReinforcement(lowHpCtx(false)), '未觸發過的存檔仍可觸發');
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    return suite;
}
