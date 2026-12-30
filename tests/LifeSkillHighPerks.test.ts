/**
 * LifeSkillHighPerks.test.ts — 包 17 P17-05：高等級四類好處讀取介面（PROG-2-10600）
 * 驗收：未達等級不生效；四類好處皆可讀；戰場小加成標「待戰場專家確認」；Lv5 額外怪癖與可傳承倍率只讀取。
 */
import { TestSuite, assert } from './TestRunner';
import { resolveLifeSkillHighPerks, rollHighPerkQuirks, HIGH_PERK_BATTLE_NOTE } from '../assets/scripts/core/life/LifeSkillHighPerks';
import { DEFAULT_LIFE_SKILLS } from '../assets/scripts/core/life/LifeSkills';

export function createLifeSkillHighPerksSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillHighPerks (PROG-2-10600 / P17-05)');

    suite.test('未知技能回傳 null', () => {
        assert.equals(null, resolveLifeSkillHighPerks('no_such_skill', 5, 5), '未知技能應為 null');
    });

    suite.test('未達門檻（Lv3）四類好處皆不生效', () => {
        const p = resolveLifeSkillHighPerks('smithing', 3, 5);
        assert.isTrue(!!p, '鍛造應存在');
        assert.isFalse(p!.unlocked, 'Lv3 未達門檻');
        assert.equals(0, p!.personality.guaranteedQuirkSlots, 'Lv3 無必得怪癖');
        assert.equals(0, p!.personality.quirkPool.length, 'Lv3 怪癖池應為空');
        assert.equals(0, Object.keys(p!.domestic.values).length, 'Lv3 內政不生效');
        assert.equals(0, Object.keys(p!.battle.values).length, 'Lv3 戰場不生效');
        assert.isFalse(p!.inheritable.eligible, 'Lv3 不可傳承');
    });

    suite.test('Lv4 必得 1 個怪癖，額外機率為 0', () => {
        const p = resolveLifeSkillHighPerks('smithing', 4, 0)!;
        assert.isTrue(p.unlocked, 'Lv4 達門檻');
        assert.equals(1, p.personality.guaranteedQuirkSlots, 'Lv4 必得 1 個');
        assert.equals(0, p.personality.extraQuirkChance, 'Lv4 無額外機率');
        assert.equals(1, p.personality.quirkPool.length, '鍛造怪癖池 1 項');
    });

    suite.test('Lv5 額外怪癖機率為 0.25，可傳承倍率為 lv5FactorRateMul', () => {
        const p = resolveLifeSkillHighPerks('weaving', 5, 0)!;
        assert.equals(0.25, p.personality.extraQuirkChance, 'Lv5 額外怪癖 25%');
        assert.equals(DEFAULT_LIFE_SKILLS.lv5FactorRateMul, p.inheritable.rateMul, 'Lv5 倍率');
        assert.isTrue(p.inheritable.eligible, '織布有白因子，達門檻可傳承');
        assert.equals('life_weaving', p.inheritable.factorKey, '白因子 key');
    });

    suite.test('Lv4 可傳承倍率為 1', () => {
        const p = resolveLifeSkillHighPerks('weaving', 4, 0)!;
        assert.equals(1, p.inheritable.rateMul, 'Lv4 倍率 1');
    });

    suite.test('內政生產依星數換算（legacy 鍛造：gearWearCutPerStar 0.1／星）', () => {
        const p = resolveLifeSkillHighPerks('smithing', 4, 3)!;
        assert.equals(0.3, p.domestic.values.gearWearCutPerStar, '3★ 應為 0.3');
    });

    suite.test('戰場小加成依星數換算並標待戰場專家確認', () => {
        const p = resolveLifeSkillHighPerks('smithing', 4, 3)!;
        assert.equals(0.036, p.battle.values.duelBreakPerStar, '3★ 應為 0.036');
        assert.isTrue(p.battle.provisional, '戰場區標暫定');
        assert.equals(HIGH_PERK_BATTLE_NOTE, p.battle.note, '標記文字');
        assert.equals('life.perk.battleNote.pending', p.battle.note, '標記文字需為待戰場專家確認的 i18n key');
    });

    suite.test('星數上限為 5★，超過不再增加', () => {
        const five = resolveLifeSkillHighPerks('smithing', 4, 5)!;
        const nine = resolveLifeSkillHighPerks('smithing', 4, 9)!;
        assert.equals(five.domestic.values.gearWearCutPerStar, nine.domestic.values.gearWearCutPerStar, '9★ 與 5★ 相同');
        assert.equals(0.5, nine.domestic.values.gearWearCutPerStar, '5★ 上限 0.5');
    });

    suite.test('0 星時生活與戰場效果皆為空（達門檻但未持有白因子）', () => {
        const p = resolveLifeSkillHighPerks('smithing', 5, 0)!;
        assert.equals(0, Object.keys(p.domestic.values).length, '0 星無內政效果');
        assert.equals(0, Object.keys(p.battle.values).length, '0 星無戰場效果');
    });

    suite.test('非 legacy 技能：生活效果取自目錄、戰場效果暫空，怪癖池取自目錄', () => {
        const p = resolveLifeSkillHighPerks('weaving', 4, 3)!;
        assert.equals(1, Object.keys(p.domestic.values).length, '織布生活效果一項（目錄）');
        assert.equals(0, Object.keys(p.battle.values).length, '織布戰場效果暫空（待戰場專家）');
        assert.equals(1, p.personality.quirkPool.length, '織布怪癖池 1 項');
        assert.equals('weave_count', p.personality.quirkPool[0].id, '怪癖 id');
    });

    suite.test('等級被夾在 0～maxLevel 之間', () => {
        const p = resolveLifeSkillHighPerks('smithing', 99, 1)!;
        assert.equals(DEFAULT_LIFE_SKILLS.maxLevel, p.level, '等級上限');
    });


    suite.test('rollHighPerkQuirks：Lv4 只抽必得 1 個；Lv5 亂數 <0.25 多抽、>=0.25 不多抽', () => {
        const lv4 = resolveLifeSkillHighPerks('weaving', 4, 0)!;
        assert.equals(1, rollHighPerkQuirks(lv4, () => 0).length, 'Lv4 恰 1 個');
        const lv5 = resolveLifeSkillHighPerks('weaving', 5, 0)!;
        const pool = lv5.personality.quirkPool.length;
        const seq = (vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };
        // 第一個值抽必得，第二個值決定額外機率，第三個值抽額外
        const hit = rollHighPerkQuirks(lv5, seq([0, 0.24, 0]));
        assert.equals(Math.min(2, pool), hit.length, '亂數 0.24 < 0.25 應多抽一個（池夠大時）');
        const miss = rollHighPerkQuirks(lv5, seq([0, 0.25, 0]));
        assert.equals(1, miss.length, '亂數 0.25 不多抽');
    });

    suite.test('rollHighPerkQuirks：未達門檻不抽，額外怪癖不與必得重複', () => {
        const lv3 = resolveLifeSkillHighPerks('weaving', 3, 0)!;
        assert.equals(0, rollHighPerkQuirks(lv3, () => 0).length, 'Lv3 不抽');
        const lv5 = resolveLifeSkillHighPerks('weaving', 5, 0)!;
        const r = rollHighPerkQuirks(lv5, () => 0);
        assert.equals(new Set(r.map(q => q.id)).size, r.length, '不重複');
    });
    return suite;
}
