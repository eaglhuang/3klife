/** 手機戰場提示一次只出一則（UIUX 12/26 審查） */
import { assert, TestSuite } from './TestRunner';
import {
    battleHintTurn, currentBattleHint, setBattleGuideCardWaiting, setBattlePhoneOverlayOpen, setBattleToastShowing, watchBattleHintTurn,
} from '../assets/scripts/ui/core/BattlePhoneFrame';

export function createBattleHintTurnSuite(): TestSuite {
    const suite = new TestSuite('BattleHintTurn');

    suite.test('順序：選單 > 提示條 > 教學卡 > 尚未部署', () => {
        assert.equals('none', battleHintTurn(true, true, true));
        assert.equals('toast', battleHintTurn(false, true, true));
        assert.equals('card', battleHintTurn(false, false, true));
        assert.equals('deploy', battleHintTurn(false, false, false));
    });

    suite.test('前一則收掉就輪到下一則，狀態沒變不重複通知', () => {
        const seen: string[] = [];
        const stop = watchBattleHintTurn(() => seen.push(currentBattleHint()));
        setBattleGuideCardWaiting(true);
        setBattleToastShowing(true);
        setBattleToastShowing(true);
        setBattlePhoneOverlayOpen(true);
        setBattleToastShowing(false);
        setBattlePhoneOverlayOpen(false);
        setBattleGuideCardWaiting(false);
        stop();
        setBattleToastShowing(true);
        setBattleToastShowing(false);
        assert.equals('card,toast,none,none,card,deploy', seen.join(','));
    });

    return suite;
}
