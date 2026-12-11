/**
 * Renown.test.ts — 名聲（0～100）純邏輯單元測試：夾值、存讀檔正規化、加減來源、答應率加減值。
 */
import { assert, TestSuite } from './TestRunner';
import {
    applyRenownChange,
    clampRenown,
    normalizeRenownSave,
    renownDeltaFor,
    renownReasonKey,
    renownTermFor,
    renownTuning,
} from '../assets/scripts/core/systems/diplomacy/Renown';

export function createRenownSuite(): TestSuite {
    const suite = new TestSuite('Renown');

    suite.test('JSON 範圍 0～100，毀約 −30、攻打盟友 −40', () => {
        const t = renownTuning();
        assert.equals(0, t.min);
        assert.equals(100, t.max);
        assert.equals(-30, renownDeltaFor('betrayAlliance'));
        assert.equals(-40, renownDeltaFor('attackAlly'));
    });

    suite.test('clampRenown：超出範圍夾到 0 或 100，小數四捨五入，非數字用起始值', () => {
        assert.equals(0, clampRenown(-5));
        assert.equals(100, clampRenown(250));
        assert.equals(51, clampRenown(50.6));
        assert.equals(50, clampRenown(NaN));
        assert.equals(50, clampRenown(undefined));
    });

    suite.test('normalizeRenownSave：字串數字可讀回，壞值與缺欄位用起始值', () => {
        assert.equals(72, normalizeRenownSave('72'));
        assert.equals(100, normalizeRenownSave('999'));
        assert.equals(50, normalizeRenownSave('abc'));
        assert.equals(50, normalizeRenownSave(null));
        assert.equals(0, normalizeRenownSave(-100));
    });

    suite.test('applyRenownChange：加減後仍夾在 0～100', () => {
        assert.equals(20, applyRenownChange(50, -30));
        assert.equals(10, applyRenownChange(50, -40));
        assert.equals(0, applyRenownChange(20, -40));
        assert.equals(100, applyRenownChange(95, 30));
        assert.equals(50, applyRenownChange(50, NaN));
    });

    suite.test('美女大會名次：1 名 +8、2 名 +5、3 名 +3、其他 0', () => {
        assert.equals(8, renownDeltaFor('beautyContestRank', 1));
        assert.equals(5, renownDeltaFor('beautyContestRank', 2));
        assert.equals(3, renownDeltaFor('beautyContestRank', 3));
        assert.equals(0, renownDeltaFor('beautyContestRank', 4));
        assert.equals(0, renownDeltaFor('beautyContestRank'));
    });

    suite.test('打勝仗 +2；來源都有 RENOWN. 前綴的文字 key', () => {
        assert.equals(2, renownDeltaFor('battleWin'));
        assert.equals('RENOWN.reason.betrayAlliance', renownReasonKey('betrayAlliance'));
        assert.equals('RENOWN.reason.beautyContestRank', renownReasonKey('beautyContestRank'));
    });

    suite.test('renownTermFor：依階梯回傳答應率加減，邊界值取該階', () => {
        assert.equals(-0.15, renownTermFor(0));
        assert.equals(-0.15, renownTermFor(29));
        assert.equals(-0.05, renownTermFor(30));
        assert.equals(0, renownTermFor(50));
        assert.equals(0.05, renownTermFor(70));
        assert.equals(0.10, renownTermFor(100));
    });

    suite.test('renownTermFor：輸入超界先夾範圍再查表', () => {
        assert.equals(-0.15, renownTermFor(-20));
        assert.equals(0.10, renownTermFor(500));
    });

    return suite;
}
