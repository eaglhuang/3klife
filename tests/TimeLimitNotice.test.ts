/**
 * TimeLimitNotice.test.ts — 最後五回合提示「時間到就算輸」（使用者 2026-12-26 裁定）
 */
import { assert, TestSuite } from './TestRunner';
import { timeLimitNoticeOf } from '../assets/scripts/core/systems/TimeLimitNotice';
import { guideCardBottomPx, setNeedDeployHintGuideBottom, setNeedDeployHintTimeLimitBottom } from '../assets/scripts/ui/components/NeedDeployHintComposite';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

export function createTimeLimitNoticeSuite(): TestSuite {
    const suite = new TestSuite('TimeLimitNotice (時限快到提示)');

    suite.test('一般關卡：第 26 回合起提示，只有剩 5 回合與最後一回合自動展開', () => {
        assert.equals(null, timeLimitNoticeOf(25, 30, 'enemy-win'));
        assert.equals(JSON.stringify([5, 4, 3, 2, 1]), JSON.stringify([26, 27, 28, 29, 30].map((t) => timeLimitNoticeOf(t, 30, 'enemy-win')?.left)));
        assert.equals(JSON.stringify([26, 30]), JSON.stringify([26, 27, 28, 29, 30].filter((t) => timeLimitNoticeOf(t, 30, 'enemy-win')?.expand)));
        assert.isTrue(timeLimitNoticeOf(30, 30, 'enemy-win')?.last === true);
        assert.equals(null, timeLimitNoticeOf(31, 30, 'enemy-win'));
    });

    suite.test('撐到就贏與比戰果的關卡不套這套字', () => {
        for (let t = 1; t <= 12; t += 1) {
            assert.equals(null, timeLimitNoticeOf(t, 12, 'player-win'));
            assert.equals(null, timeLimitNoticeOf(t, 12, 'by-damage'));
        }
    });

    suite.test('平常就寫上限：時間到會輸的關卡顯示 30；教學戰不顯示', () => {
        const battle = services().battle;
        battle.beginBattle();
        assert.equals(30, battle.getDisplayTurnLimit());
        battle.configureTurnLimit(10, 'player-win');
        assert.equals(null, battle.getDisplayTurnLimit());
        battle.beginBattle();
    });

    suite.test('提示條讓到教學卡與展開框兩者較低的那一個下面，收起後歸位', () => {
        setNeedDeployHintGuideBottom(null);
        setNeedDeployHintTimeLimitBottom(160);
        assert.equals(160, guideCardBottomPx());
        setNeedDeployHintGuideBottom(200);
        assert.equals(200, guideCardBottomPx());
        setNeedDeployHintGuideBottom(null);
        assert.equals(160, guideCardBottomPx());
        setNeedDeployHintTimeLimitBottom(null);
        assert.equals(null, guideCardBottomPx());
    });

    return suite;
}
