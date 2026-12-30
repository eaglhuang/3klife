/**
 * SaveNewFieldsRoundTrip1209 — 12/08～12/09 新欄位存檔往返與舊檔缺欄位載入（只測試，不改存檔格式）
 *
 * 涵蓋：
 * - worldStage（天下大勢：宣戰冷卻 kindLast、陣亡名 deadGenerals、季數）
 * - firstMeetGeneralIds（武將初見旗標）
 * - playerOriginId（開局出身）
 * - rivals（六國新勢力邦交 relation、結盟旗標，#3610）
 * - prison（俘虜被俘季數 capturedSeason 與所屬勢力 factionId，#3545）
 * - nurture（培育狀態，含血緣相關 roster 欄位 mentorIds／shimenId，#2910）
 * - dailyNews（日報：主公小事 seasonDeeds 含 trade 買賣計數、天下大勢 worldNews）
 *
 * 鎖住：
 * 1. 新欄位寫入後經 PlayerSaveService 存讀全等，GameSession 重建快照後仍全等。
 * 2. 舊檔缺這些欄位時讀回補預設值，既有資料不掉；舊俘虜條目缺選填欄位不補假值。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PLAYER_SAVE_KEY, PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { EMPTY_WORLD_STAGE_SAVE, WAR_DECLARATION_KEY } from '../assets/scripts/core/systems/WorldStageTypes';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

type RawSave = Record<string, unknown>;

/** 依鍵名排序後序列化：存檔層會正規化欄位順序（例如 dailyNews），比對語意而非鍵序。 */
function canonical(value: unknown): string {
    return JSON.stringify(value, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
        : v));
}

function roundTrip<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function mother(): GeneralConfig {
    return {
        id: 'gen_mother', name: '母', faction: 'shu', hp: 1000, age: 30, gender: '女',
        vitality: 42, maxVitality: 100,
        primaryClass: 'Scholar', subClass: 'Warrior', careerClass: 'Scholar',
    } as unknown as GeneralConfig;
}

function child(): GeneralConfig {
    return {
        id: 'gen_child', name: '子', faction: 'shu', hp: 800, age: 8, gender: '男',
        vitality: 50, maxVitality: 100,
        primaryClass: 'Warrior', subClass: 'Scholar', careerClass: 'Warrior',
        mentorIds: ['gen_mother'], shimenId: 'shimen_test', shimenName: '測試師門',
    } as unknown as GeneralConfig;
}

const WORLD_STAGE = {
    lastSeason: 14,
    kindLast: { [WAR_DECLARATION_KEY]: 12, harvest: 13 },
    entryLast: { 'entry-a': 11 },
    deadGenerals: { wei: ['許褚'], shu: ['黃忠'] },
};

const FIRST_MEET = ['gen_mother', 'gen_child'];

/** 六國：含 1 個被改過邦交與結盟旗標的新勢力（dongzhuo 為升格六諸侯之一） */
function sampleRivals(): RivalWorld {
    const world = createRivalWorld();
    return {
        nations: world.nations.map((n) => {
            if (n.id === 'dongzhuo') return { ...n, relation: -20 };
            if (n.id === 'sunjian') return { ...n, allied: true, relation: 35 };
            return n;
        }),
    };
}

/** 俘虜：一個待決、一個已入監（都帶被俘季數與勢力）。 */
function samplePrison(): Record<string, unknown> {
    return {
        pending: [{
            record: { targetUid: 'gen_enemy_a', targetName: '敵將甲', rarity: 'R', options: { persuadeRate: 40 }, decision: null },
            target: { id: 'gen_enemy_a', name: '敵將甲' },
            capturedSeason: 5,
            factionId: 'wei',
        }],
        prisoners: [{
            targetUid: 'gen_enemy_b', targetName: '敵將乙', imprisonedSeason: 6,
            yieldPerSeason: { intel: 2, resource: 3 }, capturedSeason: 4, factionId: 'wu',
        }],
        slots: 3, fame: 2, intel: 7, released: [], everCaptured: true,
    };
}

/** 培育狀態（只驗證經存檔層原樣保留；GameSession 未掛培育埠時不重建）。 */
const NURTURE = { sessions: [{ childId: 'gen_child', season: 3, progress: 2 }] };

/** 日報：主公小事本季計數（含雜貨鋪買賣 trade）與天下大勢段（游標與事件）。 */
const DAILY_NEWS = {
    lastGeneratedDay: '2026-12-09',
    lastLoginMs: Date.parse('2026-12-09T10:00:00+08:00'),
    news: [],
    seasonDeeds: { season: 'S-2026-4', counts: { gift: 2, prison: 0, practice: 1, trade: 3 } },
    worldNews: {
        season: 14, cursor: 1,
        events: [
            { id: 'ev-a', group: 'diplomacy', headlineKey: 'world.a', message: '甲', involvesPlayer: false },
            { id: 'ev-b', group: 'war', headlineKey: 'world.b', message: '乙', involvesPlayer: true },
        ],
    },
};

/** 填入 12/08～12/09 新欄位的存檔原始物件（以新遊戲快照為底）。 */
function buildNewFieldsRaw(): RawSave {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([mother(), child()]));
    const raw = roundTrip(session.createSnapshot()) as unknown as RawSave;
    raw.worldStage = roundTrip(WORLD_STAGE);
    raw.firstMeetGeneralIds = [...FIRST_MEET];
    raw.playerOriginId = 'origin_test';
    raw.rivals = roundTrip(sampleRivals());
    raw.prison = roundTrip(samplePrison());
    raw.nurture = roundTrip(NURTURE);
    raw.dailyNews = roundTrip(DAILY_NEWS);
    return raw;
}

function pick(raw: RawSave | PlayerSaveSnapshot, keys: readonly string[]): string {
    const out: Record<string, unknown> = {};
    for (const key of keys) out[key] = (raw as unknown as RawSave)[key];
    return canonical(out);
}

const NEW_KEYS = ['worldStage', 'firstMeetGeneralIds', 'playerOriginId', 'rivals', 'prison', 'nurture', 'dailyNews'] as const;

export function createSaveNewFieldsRoundTrip1209Suite(): TestSuite {
    const suite = new TestSuite('SaveNewFieldsRoundTrip1209 (12/08～12/09 新欄位存檔往返與舊檔載入)');

    suite.test('新欄位存讀往返：服務層讀回全等，GameSession 重建快照後仍全等', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const raw = buildNewFieldsRaw();

        await service.save(raw as unknown as PlayerSaveSnapshot);
        const loaded = await service.load();
        assert.isTrue(loaded !== null, '存檔讀回失敗');
        assert.equals(pick(loaded!, NEW_KEYS), pick(raw as unknown as PlayerSaveSnapshot, NEW_KEYS), '服務層讀回新欄位不全等');

        const restored = new GameSession();
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load(), 'GameSession 讀檔失敗');
        const rebuilt = restored.createSnapshot() as unknown as RawSave;

        assert.equals(JSON.stringify(rebuilt.worldStage), JSON.stringify(WORLD_STAGE), 'worldStage（宣戰冷卻／陣亡名）重建後不全等');
        assert.equals(JSON.stringify(rebuilt.firstMeetGeneralIds), JSON.stringify(FIRST_MEET), 'firstMeetGeneralIds 重建後不全等');
        assert.equals(rebuilt.playerOriginId, 'origin_test', 'playerOriginId 重建後不全等');
        assert.equals(JSON.stringify(rebuilt.rivals), JSON.stringify(raw.rivals), 'rivals（六國邦交）重建後不全等');
        assert.equals(JSON.stringify(rebuilt.prison), JSON.stringify(raw.prison), 'prison（俘虜）重建後不全等');
    });

    suite.test('俘虜選填欄位（capturedSeason／factionId）存讀保留，待決與入監兩處都在', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const raw = buildNewFieldsRaw();
        await service.save(raw as unknown as PlayerSaveSnapshot);
        const loaded = await service.load();
        const prison = loaded!.prison as unknown as { pending: Array<Record<string, unknown>>; prisoners: Array<Record<string, unknown>> };
        assert.equals(prison.pending[0].capturedSeason, 5, '待決俘虜 capturedSeason 遺失');
        assert.equals(prison.pending[0].factionId, 'wei', '待決俘虜 factionId 遺失');
        assert.equals(prison.prisoners[0].capturedSeason, 4, '入監俘虜 capturedSeason 遺失');
        assert.equals(prison.prisoners[0].factionId, 'wu', '入監俘虜 factionId 遺失');
    });

    suite.test('六國邦交與結盟旗標存讀保留，worldStage 宣戰冷卻鍵不丟', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const raw = buildNewFieldsRaw();
        await service.save(raw as unknown as PlayerSaveSnapshot);
        const loaded = await service.load();
        const rivals = loaded!.rivals as unknown as RivalWorld;
        const dong = rivals.nations.find((n) => n.id === 'dongzhuo');
        const sun = rivals.nations.find((n) => n.id === 'sunjian');
        assert.equals(dong?.relation, -20, '董卓軍邦交遺失');
        assert.equals(sun?.relation, 35, '孫堅軍邦交遺失');
        assert.isTrue(sun?.allied === true, '孫堅軍結盟旗標遺失');
        const stage = loaded!.worldStage as unknown as { kindLast: Record<string, number>; deadGenerals: Record<string, string[]> };
        assert.equals(stage.kindLast[WAR_DECLARATION_KEY], 12, '宣戰冷卻季數遺失');
        assert.equals(JSON.stringify(stage.deadGenerals), JSON.stringify(WORLD_STAGE.deadGenerals), '陣亡武將名遺失');
    });

    suite.test('血緣與培育：roster mentorIds／shimenId 與 nurture 存讀往返保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const raw = buildNewFieldsRaw();
        await service.save(raw as unknown as PlayerSaveSnapshot);
        const loaded = await service.load();
        const roster = loaded!.roster as unknown as Array<Record<string, unknown>>;
        const loadedChild = roster.find((g) => g.id === 'gen_child');
        assert.isTrue(loadedChild !== undefined, '子代遺失');
        assert.equals(JSON.stringify(loadedChild!.mentorIds), JSON.stringify(['gen_mother']), 'mentorIds 遺失');
        assert.equals(loadedChild!.shimenId, 'shimen_test', 'shimenId 遺失');
        assert.equals(JSON.stringify(loaded!.nurture), JSON.stringify(NURTURE), 'nurture 存讀不全等');
    });

    suite.test('舊檔（1.0.0，缺新欄位）載入：新欄位補預設值，既有資料不掉', async () => {
        const adapter = new MemoryStorageAdapter();
        const base = buildNewFieldsRaw();
        const legacy: RawSave = { ...base };
        for (const key of NEW_KEYS) delete legacy[key];
        legacy.saveVersion = '1.0.0';
        legacy.discoveryLevel = 7;
        await adapter.set(PLAYER_SAVE_KEY, legacy);

        const service = new PlayerSaveService(adapter);
        const loaded = await service.load();
        assert.isTrue(loaded !== null, '舊檔讀回失敗');
        assert.isTrue(loaded!.worldStage === undefined, 'worldStage 舊檔應為 undefined');
        assert.isTrue(loaded!.firstMeetGeneralIds === undefined, 'firstMeetGeneralIds 舊檔應為 undefined');
        assert.isTrue(loaded!.playerOriginId === undefined, 'playerOriginId 舊檔應為 undefined');
        assert.isTrue(loaded!.rivals === undefined, 'rivals 舊檔應為 undefined');
        assert.isTrue(loaded!.prison === undefined, 'prison 舊檔應為 undefined');
        assert.equals(loaded!.discoveryLevel, 7, 'discoveryLevel 遺失');
        assert.equals(loaded!.roster.length, 2, '名冊人數遺失');

        const restored = new GameSession();
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load(), 'GameSession 舊檔讀檔失敗');
        const rebuilt = restored.createSnapshot() as unknown as RawSave;
        assert.isTrue(rebuilt.worldStage === undefined, `worldStage 舊檔重建後應無（預設 ${JSON.stringify(EMPTY_WORLD_STAGE_SAVE)}）`);
        assert.isTrue(rebuilt.firstMeetGeneralIds === undefined, 'firstMeetGeneralIds 舊檔重建後應無');
        assert.isTrue(rebuilt.playerOriginId === undefined || rebuilt.playerOriginId === null, 'playerOriginId 舊檔重建後應無');
        assert.equals(restored.playerOriginId, null, 'playerOriginId 舊檔應為 null');
        assert.equals(restored.rivals.nations.map((n) => n.id).join(','), createRivalWorld().nations.map((n) => n.id).join(','), '舊檔六國預設名單不對');
    });

    suite.test('日報存讀往返：seasonDeeds（含 trade）與 worldNews 服務層與 GameSession 重建後都全等', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const raw = buildNewFieldsRaw();
        await service.save(raw as unknown as PlayerSaveSnapshot);
        const loaded = await service.load();
        assert.equals(canonical(loaded!.dailyNews), canonical(DAILY_NEWS), '服務層 dailyNews 不全等');
        const restored = new GameSession();
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load(), 'GameSession 讀檔失敗');
        const daily = restored.dailyNews;
        assert.equals(canonical(daily.seasonDeeds), canonical(DAILY_NEWS.seasonDeeds), 'seasonDeeds（主公小事計數）重建後不全等');
        assert.equals(daily.seasonDeeds?.counts.trade, 3, 'trade 買賣計數遺失');
        assert.equals(canonical(daily.worldNews), canonical(DAILY_NEWS.worldNews), 'worldNews（天下大勢）重建後不全等');
    });

    suite.test('舊俘虜條目（無 capturedSeason／factionId）載入：不補假值，舊欄位保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const base = buildNewFieldsRaw();
        const legacy: RawSave = { ...base, saveVersion: '1.0.0' };
        legacy.prison = {
            pending: [],
            prisoners: [{ targetUid: 'gen_enemy_old', targetName: '舊俘', imprisonedSeason: 2, yieldPerSeason: { intel: 1, resource: 1 } }],
            slots: 3, fame: 0, intel: 0, released: [],
        };
        await adapter.set(PLAYER_SAVE_KEY, legacy);
        const loaded = await new PlayerSaveService(adapter).load();
        const prisoner = (loaded!.prison as unknown as { prisoners: Array<Record<string, unknown>> }).prisoners[0];
        assert.equals(prisoner.targetUid, 'gen_enemy_old', '舊俘虜條目遺失');
        assert.isTrue(prisoner.capturedSeason === undefined, '舊俘虜不應補 capturedSeason');
        assert.isTrue(prisoner.factionId === undefined, '舊俘虜不應補 factionId');
    });

    return suite;
}
