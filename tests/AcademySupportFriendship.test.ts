/**
 * AcademySupportFriendship — 支援卡友情訓練與羈絆事件鏈接上訓練羈絆（PROG-2-12504）
 *
 * 1. 支援卡站得意課且羈絆達門檻 → 彩圈（友情訓練），加成高於未達門檻。
 * 2. 一起訓練讓羈絆跨過門檻 → unlockedRainbow 提示。
 * 3. 事件鏈讀得到課程站那一格（supportCards／mentors）的羈絆，bondGain 也加回那一格。
 * 4. 畫面模型顯示羈絆數值與「友情訓練」字樣。
 */
import { assert, TestSuite } from './TestRunner';
import { applyAcademyCourseBonds, stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { getAcademyCourseCards } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import {
    ACADEMY_SUPPORT_BOND_CONFIG,
    settleSupportBondStep,
    supportBondPointsOf,
    type AcademySupportBondConfig,
} from '../assets/scripts/core/systems/nurture/AcademySupportBondChain';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId, type AcademyStateSnapshot, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { stageModel } from '../assets/scripts/ui/core/AcademyStageView';

const ON: AcademySupportBondConfig = { ...ACADEMY_SUPPORT_BOND_CONFIG, enabled: true };

function withCard(seed: string, cardId: string, bond: number): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-f', childId: 'child-f', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 20, int: 20, pol: 20, cha: 20 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const supportCards = [{ cardId, name: '司馬徽', bond, focus: '智', rarity: 'SR', mult: 1, level: 1, limitBreak: 0 }];
    return { ...s, gimmickStatePayload: { ...s.gimmickStatePayload, supportCards } };
}

function seekOn(stat: AcademyStatKey, cardId: string, bond: number): AcademyStateSnapshot {
    for (let i = 0; i < 500; i++) {
        const s = withCard(`friend-${i}`, cardId, bond);
        if (stationAcademyCourses(s)[stat].mentors.some((m) => m.id === cardId)) return s;
    }
    throw new Error('找不到種子');
}

export function createAcademySupportFriendshipSuite(): TestSuite {
    const suite = new TestSuite('AcademySupportFriendship (支援卡友情訓練 PROG-2-12504)');

    suite.test('羈絆滿門檻站得意課：亮友情訓練，加成比未滿門檻高', () => {
        const hi = seekOn('int', 'SUP_SIMA_HUI', 90);
        const lo = seekOn('int', 'SUP_SIMA_HUI', 10);
        const stHi = stationAcademyCourses(hi).int;
        const stLo = stationAcademyCourses(lo).int;
        assert.isTrue(stHi.rainbowCount === 1, '友情訓練亮 1 次');
        assert.isTrue(stLo.rainbowCount === 0, '未達門檻不亮');
        const mHi = stHi.mentors.find((m) => m.id === 'SUP_SIMA_HUI')!;
        const mLo = stLo.mentors.find((m) => m.id === 'SUP_SIMA_HUI')!;
        assert.isTrue(mHi.bonusPct > mLo.bonusPct, `友情加成 ${mHi.bonusPct} > ${mLo.bonusPct}`);
    });

    suite.test('一起訓練跨過門檻：unlockedRainbow 為 true', () => {
        const s = seekOn('int', 'SUP_SIMA_HUI', 79);
        const m = stationAcademyCourses(s).int.mentors.find((x) => x.id === 'SUP_SIMA_HUI')!;
        const [applied] = applyAcademyCourseBonds(s, [m]);
        assert.isTrue(applied.after >= 80, '訓練後達 80');
        assert.isTrue(applied.unlockedRainbow, '跨門檻提示');
    });

    suite.test('事件鏈讀支援卡站課羈絆，bondGain 加回同一張卡', () => {
        const s = withCard('chain', 'SUP_SIMA_HUI', 25);
        const mentor = { cardId: 'SUP_SIMA_HUI', bondKey: 'unused-key' };
        assert.equals(25, supportBondPointsOf(s, mentor));
        const r = settleSupportBondStep(s, [mentor], ON);
        assert.equals(1, r.steps.length);
        assert.equals('BONDEVT_SIMA_HUI_1', r.steps[0].eventId);
        const cards = (r.snapshot.gimmickStatePayload as { supportCards: Array<{ bond: number }> }).supportCards;
        assert.equals(25 + r.steps[0].bondGain, cards[0].bond);
        assert.equals(25, (s.gimmickStatePayload as { supportCards: Array<{ bond: number }> }).supportCards[0].bond, '不改輸入');
        assert.isTrue(r.snapshot.schoolMentorBond?.['unused-key'] === undefined, '不另寫 schoolMentorBond');
    });

    suite.test('教官槽帶入的支援卡（mentors.generalId＝bondKey）也讀得到訓練羈絆', () => {
        const base = withCard('chain-m', 'X', 0);
        const s = { ...base, gimmickStatePayload: { ...base.gimmickStatePayload, supportCards: undefined, mentors: [{ generalId: 'G1', bond: 55 }] } };
        const mentor = { cardId: 'SUP_SIMA_HUI', bondKey: 'G1' };
        assert.equals(55, supportBondPointsOf(s, mentor));
        const r = settleSupportBondStep(s, [mentor], ON);
        const ms = (r.snapshot.gimmickStatePayload as { mentors: Array<{ bond: number }> }).mentors;
        assert.equals(55 + r.steps[0].bondGain, ms[0].bond);
        assert.isTrue(r.snapshot.gimmickStatePayload.supportCards === undefined, '不新增 supportCards 欄位');
    });

    suite.test('畫面模型：顯示羈絆數值與「友情訓練」', () => {
        const s = seekOn('int', 'SUP_SIMA_HUI', 90);
        const lookup = (k: string) => k;
        const model = stageModel({ snapshot: s, cards: getAcademyCourseCards(s), selected: null, mode: 'play' } as never, lookup as never);
        const course = model.courses.find((c) => c.stat === 'int')!;
        const m = course.mentors.find((x) => x.id === 'SUP_SIMA_HUI')!;
        assert.isTrue(m.support, '標成支援卡');
        assert.isTrue(m.bondText.indexOf('90') >= 0, `羈絆文字 ${m.bondText}`);
        assert.equals('友情訓練', course.rainbowText);
        assert.isTrue(ACADEMY_STAT_KEYS.length === model.courses.length, '五課都在');
    });

    return suite;
}
