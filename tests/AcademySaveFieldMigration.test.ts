/**
 * AcademySaveFieldMigration 單元測試：PM 裁定 12/07 第 1 點（方案 A）新增的存檔欄位
 * academyPoints／academyFatigue 的遷移與往返測試。舊檔缺欄時回預設，不補發點數，壞值不拖垮整份存檔。
 */
import { assert, TestSuite } from './TestRunner';
import { readAcademyFatigue, settleSeasonFatigue, recordTurn, createFatigue } from '../assets/scripts/core/systems/nurture/AcademyFatigue';
import { createLedger, earnPoints, readAcademyPoints, spendPoints } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

export function createAcademySaveFieldMigrationSuite(): TestSuite {
    const suite = new TestSuite('AcademySaveFieldMigration');

    /** 模擬舊版快照：只有新欄位出現前的欄位，沒有 academyPoints／academyFatigue。 */
    function legacySnapshot(): Partial<AcademyStateSnapshot> {
        return { schemaVersion: 1, childId: 'gen_001', currentTurn: 12, energy: 80 };
    }

    suite.test('舊檔缺 academyPoints：讀回空帳本 0 點，不補起始點數', () => {
        const ledger = readAcademyPoints(legacySnapshot().academyPoints);
        assert.equals(0, ledger.balance, '餘額 0');
        assert.equals(0, ledger.earned, '累計獲得 0（不視為起始點）');
        assert.equals(0, ledger.spent, '花費 0');
    });

    suite.test('舊檔缺 academyFatigue：讀回 0 回合、未結算，與新局一致', () => {
        const fatigue = readAcademyFatigue(legacySnapshot().academyFatigue);
        assert.equals(createFatigue().consecutiveTraining, fatigue.consecutiveTraining, '連續訓練 0');
        assert.equals(undefined, fatigue.settledLevel, '未結算');
    });

    suite.test('往返：學識點與疲勞寫入快照、JSON 存取後讀回數值不變', () => {
        const earned = earnPoints(createLedger(20), 9);
        const spent = earned.ok ? spendPoints(earned.ledger, 5) : earned;
        const ledger = spent.ok ? spent.ledger : createLedger(0);
        const settled = settleSeasonFatigue(recordTurn(recordTurn(createFatigue(), 'TRAIN'), 'TRAIN')).state;
        const snap = { ...legacySnapshot(), academyPoints: ledger, academyFatigue: settled };
        const restored = JSON.parse(JSON.stringify(snap)) as Partial<AcademyStateSnapshot>;
        assert.equals(24, readAcademyPoints(restored.academyPoints).balance, '餘額 20+9−5 = 24');
        assert.equals(5, readAcademyPoints(restored.academyPoints).spent, '花費 5');
        assert.equals(2, readAcademyFatigue(restored.academyFatigue).consecutiveTraining, '連續訓練 2');
        assert.equals('NONE', readAcademyFatigue(restored.academyFatigue).settledLevel, '季末 2 回合判 NONE');
    });

    suite.test('壞值：學識點 balance 與 earned − spent 對不上，整份帳本回空（0 點）', () => {
        const bad = { balance: 99, earned: 20, spent: 2 };
        assert.equals(0, readAcademyPoints(bad).balance, '對不上視為壞檔，不補數字');
    });

    suite.test('壞值：疲勞欄位型別錯誤只回預設，不影響其他欄位', () => {
        const fatigue = readAcademyFatigue({ consecutiveTraining: 'many', settledLevel: 42 });
        assert.equals(0, fatigue.consecutiveTraining, '字串回 0');
        assert.equals(undefined, fatigue.settledLevel, '非字串等級丟棄');
    });

    return suite;
}
