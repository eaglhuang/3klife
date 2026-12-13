/**
 * PrisonVisitGift.test.ts — 監獄探望送禮：性格倍率、好感累加、季上限、好感加成招降率、四語台詞
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createPrisonState, type PrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';
import {
    PRISON_ACTIONS,
    affectionDeltaOf,
    personalityTypeOf,
    recruitRateOf,
    visitBlockReason,
    visitsThisSeasonOf,
} from '../assets/scripts/core/systems/PrisonActions';
import { PrisonCellController } from '../assets/scripts/ui/core/PrisonCellController';

const GEN = {
    id: 'cap-1', name: '俘將', str: 50, lea: 50, int: 50, pol: 50, cha: 50, loyalty: 0,
    personality: { type: 'Brave' },
} as unknown as GeneralConfig;

function makeSession(): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0);
    return session;
}

function seed(session: GameSession, prison: PrisonState<GeneralConfig>): void {
    (session as unknown as Record<string, unknown>)._prison = prison;
}

function prisonerWith(extra: Record<string, unknown> = {}) {
    return {
        targetUid: 'cap-1',
        targetName: '俘將',
        imprisonedSeason: 4,
        capturedSeason: 4,
        factionId: 'wei',
        yieldPerSeason: { intel: 3, resource: 40 },
        general: { ...GEN },
        loyalty: 0,
        ...extra,
    };
}

/** controller 用的 session 介面：prison／gameTime 每次都讀最新值 */
function controllerFor(session: GameSession): PrisonCellController {
    return new PrisonCellController({
        session: {
            get prison() { return session.prison; },
            get gameTime() { return session.gameTime; },
            recordPrisonVisit: (uid, gift) => session.recordPrisonVisit(uid, gift),
        },
    });
}

export function createPrisonVisitGiftSuite(): TestSuite {
    const suite = new TestSuite('PrisonVisitGift (監獄探望送禮)');

    suite.test('送禮好感：基礎值 × 性格倍率，四捨五入；沒送禮為 0', () => {
        // Brave：酒 1.5 倍 → 6×1.5 = 9
        assert.equals(9, affectionDeltaOf('Brave', 'wine'));
        // Loyal：衣 1.5 倍 → 5×1.5 = 7.5 → 8
        assert.equals(8, affectionDeltaOf('Loyal', 'clothes'));
        // Wise：酒 0.8 倍 → 6×0.8 = 4.8 → 5
        assert.equals(5, affectionDeltaOf('Wise', 'wine'));
        // 沒有性格代號：倍率當 1
        assert.equals(5, affectionDeltaOf(undefined, 'book'));
        // 沒送禮
        assert.equals(0, affectionDeltaOf('Brave', undefined));
    });

    suite.test('性格代號從武將快照取；缺值回 undefined', () => {
        assert.equals('Brave', personalityTypeOf({ personality: { type: 'Brave' } }));
        assert.equals(undefined, personalityTypeOf({}));
        assert.equals(undefined, personalityTypeOf(undefined));
    });

    suite.test('好感加成：好感越高招降率越高；沒有好感欄位等同 0', () => {
        const low = recruitRateOf({ visits: 0, loyalty: 0, affection: 0 });
        const high = recruitRateOf({ visits: 0, loyalty: 0, affection: 50 });
        // 50 好感 × 0.2 = +10
        assert.equals(low + 10, high);
        assert.equals(recruitRateOf({ visits: 0, loyalty: 0 }), low);
    });

    suite.test('季上限：同一季探望到上限就擋，換季歸零', () => {
        const cap = PRISON_ACTIONS.visit.seasonCap;
        const entry = { visitSeason: 4, visitsThisSeason: cap };
        assert.equals('SEASON_CAP', visitBlockReason(entry, 4));
        // 換季後次數歸零
        assert.equals(null, visitBlockReason(entry, 5));
        assert.equals(0, visitsThisSeasonOf(entry, 5));
        // 還沒到上限
        assert.equals(null, visitBlockReason({ visitSeason: 4, visitsThisSeason: cap - 1 }, 4));
        // 舊存檔沒有季欄位：不擋
        assert.equals(null, visitBlockReason({}, 4));
    });

    suite.test('GameSession 送禮：加好感、累加次數、本季次數；超過上限不加', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith()] as never });
        const season = session.gameTime.totalSeasonsElapsed;

        const first = await session.recordPrisonVisit('cap-1', 'wine');
        assert.isTrue(first !== null && first.ok === true);
        assert.equals(9, first?.affectionDelta ?? -1);
        assert.equals('Brave', first?.personality ?? '');

        const second = await session.recordPrisonVisit('cap-1', 'book');
        // Brave：書 0.8 倍 → 5×0.8 = 4，好感累加到 13
        assert.equals(4, second?.affectionDelta ?? -1);
        assert.equals(13, session.prison.prisoners[0].affection ?? -1);
        assert.equals(2, session.prison.prisoners[0].visitsThisSeason ?? -1);
        assert.equals(season, session.prison.prisoners[0].visitSeason ?? -1);

        const third = await session.recordPrisonVisit('cap-1', 'clothes');
        assert.isTrue(third !== null && third.ok === false && third.blockedBy === 'SEASON_CAP');
        assert.equals(13, session.prison.prisoners[0].affection ?? -1);
        assert.equals(2, session.prison.prisoners[0].visitsThisSeason ?? -1);
    });

    suite.test('GameSession 不送禮探望：計次數但好感不動', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith()] as never });
        const res = await session.recordPrisonVisit('cap-1');
        assert.equals(0, res?.affectionDelta ?? -1);
        assert.equals(0, session.prison.prisoners[0].affection ?? 0);
        assert.equals(1, session.prison.prisoners[0].visits ?? -1);
    });

    suite.test('GameSession 找不到俘虜回 null', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith()] as never });
        assert.equals(null, await session.recordPrisonVisit('nobody', 'wine'));
    });

    suite.test('舊存檔（無好感、無季欄位）照常探望與招降率計算', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith({ general: undefined, loyalty: undefined })] as never });
        const res = await session.recordPrisonVisit('cap-1', 'wine');
        assert.isTrue(res !== null && res.ok === true);
        // 沒有武將快照就沒有性格，好感倍率當 1：酒 6
        assert.equals(6, res?.affectionDelta ?? -1);
        assert.isFalse(Number.isNaN(recruitRateOf({})));
    });

    suite.test('控制器送禮：通知含台詞與好感增加；上限時只留通知', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith()] as never });
        const ctrl = controllerFor(session);
        const notice = await ctrl.visitWithGift('cap-1', 'wine');
        assert.isTrue(notice.includes('好感 +9'));
        assert.isTrue(notice.includes('痛快'));
        await ctrl.visitWithGift('cap-1', 'book');
        const capped = await ctrl.visitWithGift('cap-1', 'clothes');
        assert.isTrue(capped.includes('這季'));
        assert.equals(13, session.prison.prisoners[0].affection ?? -1);
    });

    suite.test('控制器普通探望：本季上限到了回 null 並留下通知', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith({ visitSeason: 0, visitsThisSeason: 2 })] as never });
        const ctrl = controllerFor(session);
        const line = ctrl.visit();
        assert.equals(null, line);
        assert.isTrue(ctrl.getView().texts.prisonNotice.includes('這季'));
    });

    suite.test('送禮按鈕：有俘虜且未達上限才可按；畫面鍵名齊全', () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith({ visitSeason: session.gameTime.totalSeasonsElapsed, visitsThisSeason: 2 })] as never });
        const view = controllerFor(session).getView();
        assert.equals(false, view.enabled.btnPrisonGift_wine0);
        assert.equals('酒', view.texts.prisonGiftLabel_wine0);
        assert.equals('書', view.texts.prisonGiftLabel_book0);
        assert.equals('衣', view.texts.prisonGiftLabel_clothes0);
    });

    return suite;
}
