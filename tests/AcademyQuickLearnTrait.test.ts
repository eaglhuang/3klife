/**
 * AcademyQuickLearnTrait 單元測試：速學 → 敏學特質的計點、升級、換季與存檔讀回。
 * 門檻數字取自 academy-quicklearn-config.json（PM 暫定 12/07），測試以設定值計算，調數值不需改測試。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_QUICKLEARN_RULES,
    quickLearnDiscountPct,
    createQuickLearnTrait,
    quickLearnTier,
    readQuickLearnTrait,
    recordSkillLearned,
    resetSeason,
} from '../assets/scripts/core/systems/nurture/AcademyQuickLearnTrait';
import type { AcademyQuickLearnTraitState } from '../assets/scripts/core/systems/nurture/AcademyQuickLearnTrait';

export function createAcademyQuickLearnTraitSuite(): TestSuite {
    const suite = new TestSuite('AcademyQuickLearnTrait');

    const QUALIFY = { hintLevel: ACADEMY_QUICKLEARN_RULES.requireHintLevelAtLeast };
    const { quickThreshold, sharpThreshold } = ACADEMY_QUICKLEARN_RULES;

    /** 以合格的提示級數連續學會 n 次。 */
    function learnN(state: AcademyQuickLearnTraitState, n: number): AcademyQuickLearnTraitState {
        let cur = state;
        for (let i = 0; i < n; i++) {
            cur = recordSkillLearned(cur, QUALIFY);
        }
        return cur;
    }

    suite.test('初始狀態：點數 0、等級 NONE', () => {
        const state = createQuickLearnTrait();
        assert.equals(0, state.points, '點數 0');
        assert.equals('NONE', quickLearnTier(state), '等級 NONE');
    });

    suite.test('門檻前：合格學會未達 quickThreshold 次仍為 NONE', () => {
        const state = learnN(createQuickLearnTrait(), quickThreshold - 1);
        assert.equals(quickThreshold - 1, state.points, '點數累計到門檻前一次');
        assert.equals('NONE', quickLearnTier(state), '未達門檻不給速學');
    });

    suite.test('門檻達到：第 quickThreshold 次合格學會獲得速學', () => {
        const state = learnN(createQuickLearnTrait(), quickThreshold);
        assert.equals('QUICK', quickLearnTier(state), '達速學門檻');
    });

    suite.test('敏學升級：達 sharpThreshold 次升為敏學，中途不跳級', () => {
        const quick = learnN(createQuickLearnTrait(), quickThreshold);
        assert.equals('QUICK', quickLearnTier(quick), '速學階段');
        const almost = learnN(createQuickLearnTrait(), sharpThreshold - 1);
        assert.equals('QUICK', quickLearnTier(almost), '敏學門檻前一次仍為速學');
        const sharp = recordSkillLearned(almost, QUALIFY);
        assert.equals('SHARP', quickLearnTier(sharp), '達敏學門檻升級');
    });

    suite.test('不合提示級數不計點：hintLevel 低於門檻，點數與等級不變', () => {
        const base = learnN(createQuickLearnTrait(), quickThreshold - 1);
        const after = recordSkillLearned(base, { hintLevel: ACADEMY_QUICKLEARN_RULES.requireHintLevelAtLeast - 1 });
        assert.equals(base.points, after.points, '不合條件不計點');
        assert.equals('NONE', quickLearnTier(after), '等級不因不合條件而升');
    });

    suite.test('非有限數字的提示級數丟錯（NaN、Infinity）', () => {
        assert.throws(() => recordSkillLearned(createQuickLearnTrait(), { hintLevel: NaN }), 'NaN 應丟錯');
        assert.throws(() => recordSkillLearned(createQuickLearnTrait(), { hintLevel: Infinity }), 'Infinity 應丟錯');
    });

    suite.test('不改傳入物件：recordSkillLearned 與 resetSeason 回傳新物件', () => {
        const before = learnN(createQuickLearnTrait(), quickThreshold);
        const snapshot = { points: before.points, tier: before.tier };
        const next = recordSkillLearned(before, QUALIFY);
        const reset = resetSeason(before);
        assert.isTrue(next !== before, 'recordSkillLearned 回新物件');
        assert.isTrue(reset !== before, 'resetSeason 回新物件');
        assert.equals(snapshot.points, before.points, '傳入點數未被改動');
        assert.equals(snapshot.tier, before.tier, '傳入等級未被改動');
    });

    suite.test('換季：點數歸零、已獲得的速學等級保留', () => {
        const quick = learnN(createQuickLearnTrait(), quickThreshold);
        const next = resetSeason(quick);
        assert.equals(0, next.points, '換季點數歸零');
        assert.equals('QUICK', quickLearnTier(next), '速學等級保留');
    });

    suite.test('換季後升級：等級保留後需重新累計到敏學門檻才升為敏學', () => {
        const sharp = learnN(createQuickLearnTrait(), sharpThreshold);
        const nextSeason = resetSeason(sharp);
        assert.equals('SHARP', quickLearnTier(nextSeason), '敏學保留');
        const afterOne = recordSkillLearned(nextSeason, QUALIFY);
        assert.equals(1, afterOne.points, '新季從 1 點開始計');
        assert.equals('SHARP', quickLearnTier(afterOne), '等級不降');
    });

    suite.test('讀檔缺值或非物件：回初始狀態，不丟錯', () => {
        const fromUndefined = readQuickLearnTrait(undefined);
        const fromNull = readQuickLearnTrait(null);
        const fromArray = readQuickLearnTrait([1, 2]);
        assert.equals(0, fromUndefined.points, 'undefined 點數 0');
        assert.equals('NONE', quickLearnTier(fromUndefined), 'undefined 等級 NONE');
        assert.equals(0, fromNull.points, 'null 點數 0');
        assert.equals('NONE', quickLearnTier(fromArray), '陣列等級 NONE');
    });

    suite.test('讀檔型別錯誤：點數非整數或為負、等級不認得，皆回初始狀態', () => {
        const strPoints = readQuickLearnTrait({ points: 'many', tier: 'QUICK' });
        const negPoints = readQuickLearnTrait({ points: -2, tier: 'NONE' });
        const fracPoints = readQuickLearnTrait({ points: 1.5, tier: 'NONE' });
        const badTier = readQuickLearnTrait({ points: 4, tier: 'LEGEND' });
        assert.equals(0, strPoints.points, '字串點數回 0');
        assert.equals(0, negPoints.points, '負數點數回 0');
        assert.equals(0, fracPoints.points, '小數點數回 0');
        assert.equals('NONE', quickLearnTier(badTier), '未知等級回 NONE');
        assert.equals(0, badTier.points, '等級壞值整體回初始，點數也歸 0');
    });

    suite.test('讀檔往返：合法存檔 JSON 存取後數值不變，且等級不低於點數推導', () => {
        const state = learnN(createQuickLearnTrait(), quickThreshold + 1);
        const restored = readQuickLearnTrait(JSON.parse(JSON.stringify(state)));
        assert.equals(state.points, restored.points, '點數往返一致');
        assert.equals('QUICK', quickLearnTier(restored), '等級往返一致');

        const inconsistent = readQuickLearnTrait({ points: sharpThreshold, tier: 'NONE' });
        assert.equals('SHARP', quickLearnTier(inconsistent), '點數已達敏學門檻時等級補正為 SHARP');
    });

    suite.test('敏學學費折扣：NONE 0、QUICK 低於 SHARP，壞值回 0', () => {
        assert.equals(0, quickLearnDiscountPct('NONE'), 'NONE 不打折');
        assert.equals(0, quickLearnDiscountPct(undefined), '缺值不打折');
        assert.isTrue(quickLearnDiscountPct('QUICK') > 0, '速學有折扣');
        assert.isTrue(quickLearnDiscountPct('SHARP') > quickLearnDiscountPct('QUICK'), '敏學折扣更高');
        assert.isTrue(quickLearnDiscountPct('SHARP') <= 100, '折扣不超過 100');
    });

    return suite;
}
