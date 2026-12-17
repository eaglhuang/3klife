/**
 * QaSkipBattle.test.ts — QA 略過戰鬥網址開關：只有 ?qa=skipbattle 才生效，其餘一律關。
 */
import { assert, TestSuite } from './TestRunner';
import { isQaSkipBattleRequested, QA_SKIP_BATTLE_RESULT } from '../assets/scripts/battle/runtime/QaSkipBattle';

export function createQaSkipBattleSuite(): TestSuite {
    const suite = new TestSuite('QaSkipBattle (QA 略過戰鬥網址開關)');

    suite.test('?qa=skipbattle 生效', () => {
        assert.equals(true, isQaSkipBattleRequested('?qa=skipbattle'));
        assert.equals(true, isQaSkipBattleRequested('?orient=auto&qa=skipbattle'));
    });

    suite.test('沒帶、值不對、大小寫不同，一律關（預設關）', () => {
        assert.equals(false, isQaSkipBattleRequested(''));
        assert.equals(false, isQaSkipBattleRequested(null));
        assert.equals(false, isQaSkipBattleRequested(undefined));
        assert.equals(false, isQaSkipBattleRequested('?qa='));
        assert.equals(false, isQaSkipBattleRequested('?qa=1'));
        assert.equals(false, isQaSkipBattleRequested('?qa=SkipBattle'));
        assert.equals(false, isQaSkipBattleRequested('?skipbattle=1'));
    });

    suite.test('略過結果固定為勝，cause 沿用既有 auto', () => {
        assert.equals('player-win', QA_SKIP_BATTLE_RESULT.result);
        assert.equals('auto', QA_SKIP_BATTLE_RESULT.cause);
    });

    return suite;
}
