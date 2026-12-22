/**
 * LifeStreetSocialModel.test.ts — 正式大街人際選單／結親標記／需求走店的純判斷
 */
import { TestSuite, assert } from './TestRunner';
import {
    birthBubbleTarget, bondButtonIcon, isSocialBlocked, lifeIdOfGeneral, lowestNeedOf, needsSatisfiedAt,
    normalizeGeneralId, planNeedVenues, sameGeneralId, visibleBondBadge,
} from '../assets/scripts/ui/life/LifeStreetSocialModel';
import type { NeedVenueScene } from '../assets/scripts/ui/life/LifeStreetSocialModel';

const SCENES: NeedVenueScene[] = [
    { id: 'mkt_street', capacity: 30, openSlots: [1, 2, 3, 4, 5, 6, 7] },
    { id: 'mkt_inn', capacity: 1, openSlots: [3, 4, 5, 6, 7] },
    { id: 'mkt_bath', capacity: 12, openSlots: [4, 5, 6] },
    { id: 'mkt_grocery', capacity: 8, openSlots: [1, 2, 3, 4, 5] },
    { id: 'mkt_tavern', capacity: 12, openSlots: [3, 4, 5, 6] },
];

export function createLifeStreetSocialModelSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetSocialModel');

    suite.test('id：底線與連字號都能通', () => {
        assert.equals('liu-bei', normalizeGeneralId('liu_bei'));
        assert.equals('liu-bei', normalizeGeneralId('liu-bei'));
        assert.isTrue(sameGeneralId('liu_bei', 'liu-bei'));
        assert.isTrue(sameGeneralId('liu-bei', 'liu_bei'));
        assert.isFalse(sameGeneralId('liu_bei', 'liu_shan'));
        assert.isFalse(sameGeneralId('', ''));
        const present = ['zhang_fei', 'liu_bei'];
        assert.equals('liu_bei', lifeIdOfGeneral('liu-bei', present));
        assert.equals('liu_bei', lifeIdOfGeneral('liu_bei', present));
        assert.equals(undefined, lifeIdOfGeneral('guan-yu', present));
    });

    suite.test('旗標關閉：結親鈕、標記、生子泡泡都不出現', () => {
        assert.equals(undefined, bondButtonIcon(false, '♥'));
        assert.equals('♥', bondButtonIcon(true, '♥'));
        assert.equals(undefined, bondButtonIcon(true, undefined));
        assert.equals(undefined, visibleBondBadge(false, '☆'));
        assert.equals('☆', visibleBondBadge(true, '☆'));
        assert.equals(null, birthBubbleTarget(false, 'liu-bei', ['liu_bei']));
    });

    suite.test('生子泡泡：父方在街上冒頭上（連字號反查），不在街上改 toast', () => {
        const head = birthBubbleTarget(true, 'liu-bei', ['liu_bei', 'zhang_fei']);
        assert.equals('head', head!.kind);
        assert.equals('liu_bei', (head as { lifeId: string }).lifeId);
        assert.equals('toast', birthBubbleTarget(true, 'sun-quan', ['liu_bei'])!.kind);
    });

    suite.test('不可與其他面板／首訪／抓取疊在一起', () => {
        const free = { overlayOpen: false, firstVisitActive: false, grabbing: false, offStreet: false };
        assert.isFalse(isSocialBlocked(free));
        assert.isTrue(isSocialBlocked({ ...free, overlayOpen: true }));
        assert.isTrue(isSocialBlocked({ ...free, firstVisitActive: true }));
        assert.isTrue(isSocialBlocked({ ...free, grabbing: true }));
        assert.isTrue(isSocialBlocked({ ...free, offStreet: true }));
    });

    suite.test('需求：最低項與進店回升對應', () => {
        assert.equals(undefined, lowestNeedOf({ hunger: 80, sleep: 80, fun: 80, social: 80 }));
        assert.equals('sleep', lowestNeedOf({ hunger: 25, sleep: 10, fun: 80, social: 80 }));
        assert.equals('hunger,social', needsSatisfiedAt('mkt_tavern').join(','));
        assert.equals(0, needsSatisfiedAt('mkt_pawn').length);
    });

    suite.test('走店：玩家指令 > 低需求 > 原本選擇', () => {
        const actors = [
            { id: 'a', ordered: true, baseVenue: 'mkt_street', lowNeed: 'sleep' as const },
            { id: 'b', ordered: false, baseVenue: 'mkt_street', lowNeed: 'hunger' as const },
            { id: 'c', ordered: false, baseVenue: 'mkt_street' },
        ];
        const r = planNeedVenues(actors, SCENES, 4, () => 0);
        assert.equals(undefined, r['a']);
        assert.equals('mkt_grocery', r['b']);
        assert.equals(undefined, r['c']);
    });

    suite.test('走店：沒營業或客滿不去；已在對應店不動', () => {
        // 第 1 時段旅店、澡堂沒營業
        assert.equals(0, Object.keys(planNeedVenues([{ id: 'a', ordered: false, baseVenue: 'mkt_street', lowNeed: 'sleep' }], SCENES, 1, () => 0)).length);
        // 旅店只收 1 人：第二位睡意低的人改去澡堂
        const two = [
            { id: 'a', ordered: false, baseVenue: 'mkt_street', lowNeed: 'sleep' as const },
            { id: 'b', ordered: false, baseVenue: 'mkt_street', lowNeed: 'sleep' as const },
        ];
        const r = planNeedVenues(two, SCENES, 5, () => 0);
        assert.equals('mkt_bath', r['a'] === 'mkt_inn' ? r['b'] : r['a']);
        assert.isTrue(r['a'] === 'mkt_inn' || r['b'] === 'mkt_inn');
        // 已經在對應店
        assert.equals(0, Object.keys(planNeedVenues([{ id: 'a', ordered: false, baseVenue: 'mkt_inn', lowNeed: 'sleep' }], SCENES, 5, () => 0)).length);
        // 對應店不在可用場景內（只有街道）
        assert.equals(0, Object.keys(planNeedVenues(two, [SCENES[0]], 5, () => 0)).length);
    });

    return suite;
}
