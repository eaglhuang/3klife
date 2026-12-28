/**
 * CityAcademyLesson — 城市經驗「上課」（academy_class）的紀錄點（?cityTribute=1）。
 * 一堂課（TRAIN 且回合前進）落盤後，AcademyFlowController 通知宿主，宿主呼叫 GameSession.recordAcademyLesson；
 * 同一堂（子嗣＋回合）重複通知只記一次（去重在 GameSession，記憶體）。旗標關閉不記、快照不含 cityDev。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import type { CityDevCounters } from '../assets/scripts/core/systems/CityDevelopment';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { academyLessonCompletedOf } from '../assets/scripts/ui/core/AcademyFlowController';
import { assert, TestSuite } from './TestRunner';

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); }
}

function gen(id: string): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 70, int: 70, lea: 70, pol: 70, cha: 70, luk: 40, generalRank: 3, battleRecord: { wins: 0, losses: 0, draws: 0, merit: 0, k: 0 } } as unknown as GeneralConfig;
}

async function wiredSessionWith(ids: string[]): Promise<GameSession> {
    FriendshipService.resetInstance();
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore(ids.map((id) => gen(id))));
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    await session.setLeadGeneral(ids[0]);
    return session;
}

/** 上課的紀錄數：cityDev 計次鍵 `${cityId}|general|${personId}|academy_class`，每記一次 +1 */
function lessonRecords(s: GameSession, personId: string): number {
    const used = (s as unknown as { _cityDevCounters: CityDevCounters })._cityDevCounters.used;
    return Object.keys(used).filter((k) => k.endsWith(`|general|${personId}|academy_class`)).reduce((n, k) => n + used[k], 0);
}

/** 只有 currentTurn／childId 有用到；其餘欄位以型別斷言略過 */
function snapOf(childId: string, currentTurn: number) {
    return { childId, currentTurn, graduated: false } as never;
}

export function createCityAcademyLessonSuite(): TestSuite {
    const suite = new TestSuite('CityAcademyLesson (城市經驗：上課)');

    suite.test('一堂課完成（自動上課的子嗣、非玩家主將）→ 記 +1 筆', async () => {
        await withFlag(true, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            assert.equals(0, lessonRecords(s, 'b'), '開始為 0');
            s.recordAcademyLesson('b', 3);
            assert.equals(1, lessonRecords(s, 'b'), '一堂課 +1 筆');
        });
    });

    suite.test('同一堂課重複通知 → 仍只 +1（去重在 GameSession 記憶體；玩家主將上課也走同一條）', async () => {
        await withFlag(true, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            s.recordAcademyLesson('lead', 5);
            s.recordAcademyLesson('lead', 5);
            assert.equals(1, lessonRecords(s, 'lead'), '同回合重複通知只記一次');
            s.recordAcademyLesson('lead', 6);
            assert.equals(2, lessonRecords(s, 'lead'), '下一回合是另一堂，照記');
        });
    });

    suite.test('旗標關閉 → 不記（0 筆），快照沒有 cityDev 欄位', async () => {
        await withFlag(false, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            s.recordAcademyLesson('lead', 1);
            s.recordAcademyLesson('b', 1);
            assert.equals(0, lessonRecords(s, 'lead') + lessonRecords(s, 'b'), '旗標關：0 筆');
            assert.equals(false, Object.prototype.hasOwnProperty.call(s.createSnapshot(new Date(0)), 'cityDev'), '沒有 cityDev 欄位');
        });
    });

    suite.test('沒有完成 → 0：非上課動作（REST）、上課但回合沒前進，都不算（controller 判斷的純函式）', () => {
        const before = snapOf('lead', 4);
        assert.equals(null, academyLessonCompletedOf(before, snapOf('lead', 5), { actionType: 'REST' }), '休息不是上課');
        assert.equals(null, academyLessonCompletedOf(before, snapOf('lead', 4), { actionType: 'TRAIN' }), '回合沒前進不算');
        const done = academyLessonCompletedOf(before, snapOf('lead', 5), { actionType: 'TRAIN' });
        assert.isTrue(done !== null && done.childId === 'lead' && done.completedTurn === 4, '上課且回合前進：子嗣＋完成後的已完成回合數');
    });

    return suite;
}
