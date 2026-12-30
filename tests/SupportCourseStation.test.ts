/**
 * SupportCourseStation — 師門支援卡進學府站課（G10 B2，PROG-2-11386）
 *
 * 只測純邏輯：站位名單、基值（卡的 trainBoost 實際值）、同堂羈絆、6 席、一堂上限、舊存檔相容、好感回寫、設定檔。
 * 編成畫面與入學寫入屬 B2 的畫面端，不在這裡測。
 *
 * Unity 對照：EditMode Test 直接跑純 C# 計算器，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_SUPPORT_RULES, supportEffectValue, supportTrainPct } from '../assets/scripts/shared/support/SupportRules';
import {
    ACADEMY_MENTOR_TRAINING,
    academyCourseRoster,
    applyAcademyCourseBonds,
    normalizeAcademyMentorTrainingConfig,
    stationAcademyCourses,
} from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    ACADEMY_STAT_KEYS,
    AcademyControlMode,
    AcademyId,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    YINGCHUAN_GIMMICK,
    YINGCHUAN_MENTOR_CATALOG,
    assignYingchuanMentors,
} from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const G = YINGCHUAN_GIMMICK;
const GUO = 'guo-jia';
const CONFIG_PATH = path.resolve(__dirname, '../assets/resources/data/academy-mentor-training-config.json');

interface SupportSlotInput {
    cardId: string;
    name?: string;
    bond?: number;
    focus?: string;
    rarity?: 'R' | 'SR' | 'SSR';
    mult?: number;
    level?: number;
    limitBreak?: number;
}

function baseState(seed: string): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-xun', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, G);
}

/** 只帶支援卡（沒有教官）的快照 */
function withSupports(seed: string, cards: SupportSlotInput[]): AcademyStateSnapshot {
    const s = baseState(seed);
    const supportCards = cards.map((c) => ({
        name: c.cardId, bond: 0, focus: '武', rarity: 'R', mult: 1, level: 1, limitBreak: 0, ...c,
    }));
    return { ...s, gimmickStatePayload: { ...s.gimmickStatePayload, supportCards } };
}

/** 帶郭嘉（教官）的快照，可再加支援卡 */
function withTeacher(seed: string, cards: SupportSlotInput[] = []): AcademyStateSnapshot {
    const base = baseState(seed);
    const def = YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === GUO)!;
    const s = assignYingchuanMentors(base, [{ ...def, initialBond: 0 }]);
    if (cards.length === 0) return s;
    const supportCards = cards.map((c) => ({ name: c.cardId, bond: 0, focus: '武', rarity: 'R', mult: 1, level: 1, limitBreak: 0, ...c }));
    return { ...s, gimmickStatePayload: { ...s.gimmickStatePayload, supportCards } };
}

/** 找一個種子，使指定卡本回合站在指定課 */
function seedPlacing(stat: AcademyStatKey, cardId: string, make: (seed: string) => AcademyStateSnapshot): AcademyStateSnapshot {
    for (let i = 0; i < 500; i++) {
        const s = make(`support-seek-${i}`);
        if (stationAcademyCourses(s)[stat].mentors.some((m) => m.id === cardId)) return s;
    }
    throw new Error(`找不到 ${cardId} 站在 ${stat} 的種子`);
}

function supportOn(s: AcademyStateSnapshot, cardId: string) {
    for (const stat of ACADEMY_STAT_KEYS) {
        const m = stationAcademyCourses(s)[stat].mentors.find((x) => x.id === cardId);
        if (m) return { stat, mentor: m };
    }
    return null;
}

export function createSupportCourseStationSuite(): TestSuite {
    const suite = new TestSuite('SupportCourseStation (師門支援卡站課 B2 PROG-2-11386)');

    suite.test('舊存檔相容：沒有 supportCards 與 supportCards 為空，站課結果逐項相同', () => {
        const legacy = withTeacher('legacy-compat');
        const empty = { ...legacy, gimmickStatePayload: { ...legacy.gimmickStatePayload, supportCards: [] } };
        assert.equals(JSON.stringify(stationAcademyCourses(legacy)), JSON.stringify(stationAcademyCourses(empty)));
        assert.equals(JSON.stringify(academyCourseRoster(legacy)), JSON.stringify(academyCourseRoster(empty)));
        for (const m of academyCourseRoster(legacy)) assert.equals(false, m.source === 'support');
    });

    suite.test('支援卡站在得意課：基值為卡的 trainBoost 實際值（R Lv1 ＝ 15×1×0.4 ＝ 6）', () => {
        const cfg = { rarity: 'R' as const, mult: 1 };
        const expected = Math.floor(supportTrainPct(cfg, 1, DEFAULT_SUPPORT_RULES));
        assert.equals(6, expected, '公式基準值');
        const s = seedPlacing('str', 'SUP_WU', (seed) => withSupports(seed, [{ cardId: 'SUP_WU', focus: '武' }]));
        const hit = supportOn(s, 'SUP_WU')!;
        assert.equals('str', hit.stat);
        assert.equals(true, hit.mentor.isSpecialty);
        assert.equals(expected, hit.mentor.bonusPct, '得意課基值');
        assert.equals(expected, stationAcademyCourses(s)[hit.stat].bonusPct, '單人站課總加成＝基值');
    });

    suite.test('支援卡站在非得意課：基值只算一半（offSpecialtyPct 50）', () => {
        const base = supportTrainPct({ rarity: 'R', mult: 1 }, 1, DEFAULT_SUPPORT_RULES);
        const s = seedPlacing('int', 'SUP_WU', (seed) => withSupports(seed, [{ cardId: 'SUP_WU', focus: '武' }]));
        const hit = supportOn(s, 'SUP_WU')!;
        assert.equals(false, hit.mentor.isSpecialty);
        assert.equals(Math.floor(base * 50 / 100), hit.mentor.bonusPct);
    });

    suite.test('同堂羈絆：支援卡 ＝ floor(7 ×（1 ＋ 卡 bondGain%）)，不乘教官的 specialtyBondMultiplier', () => {
        const bondPct = supportEffectValue(DEFAULT_SUPPORT_RULES, 'bondGain', { rarity: 'R', mult: 1 }, 1);
        const expected = Math.floor(7 * (1 + bondPct / 100));
        const s = seedPlacing('str', 'SUP_WU', (seed) => withSupports(seed, [{ cardId: 'SUP_WU', focus: '武' }]));
        assert.equals(expected, supportOn(s, 'SUP_WU')!.mentor.bondGain);
    });

    suite.test('6 席：超過 6 張只取前 6 張；第 7、8 張不上場', () => {
        const cards: SupportSlotInput[] = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'].map((cardId) => ({ cardId, focus: '武' }));
        const s = withSupports('seats', cards);
        const supports = academyCourseRoster(s).filter((m) => m.source === 'support');
        assert.equals(6, supports.length);
        assert.equals('S6', supports[5].cardId);
        assert.equals(-1, supports.findIndex((m) => m.cardId === 'S7'));
    });

    suite.test('教官與支援卡並存：支援卡另占席位，教官人數不變', () => {
        const s = withTeacher('mixed', [{ cardId: 'SUP_A', focus: '智' }, { cardId: 'SUP_B', focus: '政' }]);
        const roster = academyCourseRoster(s);
        assert.equals(1, roster.filter((m) => m.source !== 'support' && !m.resident).length);
        assert.equals(2, roster.filter((m) => m.source === 'support').length);
        const sup = roster.find((m) => m.cardId === 'SUP_A')!;
        assert.equals('int', sup.specialty, 'focus 智 → int');
    });

    suite.test('一堂同堂上限 5：9 位（3 教官＋6 支援卡）同場，任一課都不超過 5 人', () => {
        const cards: SupportSlotInput[] = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map((cardId) => ({ cardId, focus: '武' }));
        const perCourseMax = ACADEMY_MENTOR_TRAINING.support.perCourseMax;
        assert.equals(5, perCourseMax);
        for (let i = 0; i < 40; i++) {
            const stations = stationAcademyCourses(withTeacher(`cap-${i}`, cards));
            for (const stat of ACADEMY_STAT_KEYS) assert.equals(true, stations[stat].mentors.length <= perCourseMax, `第 ${i} 種子 ${stat} 不超過上限`);
        }
    });

    suite.test('友情訓練（PROG-2-12504）：好感 90 站得意課亮彩圈；好感 10 不亮', () => {
        assert.isTrue(ACADEMY_MENTOR_TRAINING.support.friendshipEnabled, '設定檔開啟 friendshipEnabled');
        const hi = seedPlacing('str', 'SUP_WU', (seed) => withSupports(seed, [{ cardId: 'SUP_WU', focus: '武', bond: 90 }]));
        const hitHi = supportOn(hi, 'SUP_WU')!;
        assert.equals(true, hitHi.mentor.rainbow);
        assert.equals(1, stationAcademyCourses(hi)[hitHi.stat].rainbowCount);
        const lo = seedPlacing('str', 'SUP_WU', (seed) => withSupports(seed, [{ cardId: 'SUP_WU', focus: '武', bond: 10 }]));
        assert.equals(false, supportOn(lo, 'SUP_WU')!.mentor.rainbow);
    });

    suite.test('訓練後好感回寫到 supportCards 對應的那一張', () => {
        const s = seedPlacing('str', 'SUP_WU', (seed) => withSupports(seed, [{ cardId: 'SUP_WU', focus: '武', bond: 10 }, { cardId: 'SUP_X', focus: '智', bond: 3 }]));
        const hit = supportOn(s, 'SUP_WU')!;
        const applied = applyAcademyCourseBonds(s, [hit.mentor]);
        const expectedAfter = Math.min(100, 10 + hit.mentor.bondGain);
        assert.equals(expectedAfter, applied[0].after);
        const payload = s.gimmickStatePayload as { supportCards: Array<{ cardId: string; bond: number }> };
        assert.equals(expectedAfter, payload.supportCards.find((c) => c.cardId === 'SUP_WU')!.bond);
        assert.equals(3, payload.supportCards.find((c) => c.cardId === 'SUP_X')!.bond, '其他卡不動');
    });

    suite.test('設定檔：support 區塊通過 fail-fast；缺區塊或得意課名不對丟錯', () => {
        const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Record<string, unknown>;
        const cfg = normalizeAcademyMentorTrainingConfig(raw);
        assert.equals(7, cfg.support.sameClassBond);
        assert.equals(6, cfg.support.seats);
        assert.equals(5, cfg.support.perCourseMax);
        assert.equals('str', cfg.support.specialtyByFocus['武']);
        assert.equals('cha', cfg.support.specialtyByFocus['藝']);
        const noSupport = { ...raw } as Record<string, unknown>;
        delete noSupport.support;
        assert.throws(() => normalizeAcademyMentorTrainingConfig(noSupport));
        const badStat = { ...raw, support: { ...(raw.support as object), specialtyByFocus: { 武: 'war' } } };
        assert.throws(() => normalizeAcademyMentorTrainingConfig(badStat));
    });

    return suite;
}
