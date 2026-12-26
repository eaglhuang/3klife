/**
 * BalanceFifthRound — 名將平衡第五輪定案（暫定）數值與開關（預設關）
 */
import { assert, TestSuite } from './TestRunner';
import {
    BALANCE_FIFTH_ROUND, balanceAiCompensationCap, balanceHardCap, isAiHeirSlot, parseBalanceFifthRound,
} from '../assets/scripts/core/systems/BalanceFifthRound';

export function createBalanceFifthRoundSuite(): TestSuite {
    const suite = new TestSuite('BalanceFifthRound (名將平衡第五輪暫定，開關預設關)');

    suite.test('資料檔值與規格一致：硬頂 1.165、每 3 人 1 名繼承者、起跑 0、強卡 ×1.25、補償上限 1.14、傳承卡係數 0.035、升星 0.006', () => {
        assert.equals(1.165, BALANCE_FIFTH_ROUND.hardCap);
        assert.equals(3, BALANCE_FIFTH_ROUND.aiHeirPerNth);
        assert.equals(0, BALANCE_FIFTH_ROUND.startBonus);
        assert.equals(1.25, BALANCE_FIFTH_ROUND.strongCardAccel);
        assert.equals(1.14, BALANCE_FIFTH_ROUND.aiCompensationCap);
        assert.equals(0.035, BALANCE_FIFTH_ROUND.lineageCard.coefficient);
        assert.equals(0.006, BALANCE_FIFTH_ROUND.lineageCard.starBonusPerStar);
    });

    suite.test('開關預設關：不套用硬頂、補償上限，也沒有繼承者', () => {
        assert.isFalse(BALANCE_FIFTH_ROUND.enabled);
        assert.equals(null, balanceHardCap());
        assert.equals(null, balanceAiCompensationCap());
        assert.isFalse(isAiHeirSlot(3));
    });

    suite.test('開啟後：套用硬頂與補償上限；繼承者每第 3 人一名', () => {
        const on = { ...BALANCE_FIFTH_ROUND, enabled: true };
        assert.equals(1.165, balanceHardCap(on) as number);
        assert.equals(1.14, balanceAiCompensationCap(on) as number);
        assert.isTrue(isAiHeirSlot(3, on));
        assert.isTrue(isAiHeirSlot(6, on));
        assert.isFalse(isAiHeirSlot(4, on));
        assert.isFalse(isAiHeirSlot(0, on));
    });

    suite.test('解析：缺欄位或型別錯誤直接丟錯，不回退預設', () => {
        assert.throws(() => parseBalanceFifthRound({ enabled: false }));
        assert.throws(() => parseBalanceFifthRound({ ...BALANCE_FIFTH_ROUND, enabled: 'yes' }));
        assert.throws(() => parseBalanceFifthRound({ ...BALANCE_FIFTH_ROUND, hardCap: 0.5 }));
        assert.throws(() => parseBalanceFifthRound({ ...BALANCE_FIFTH_ROUND, aiHeirPerNth: 2.5 }));
    });

    return suite;
}
