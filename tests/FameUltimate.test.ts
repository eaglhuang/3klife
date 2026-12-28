/**
 * FameUltimate.test.ts — ?fameUltimate=1：五階奧義名聲改讀 generalFame，預設關。
 */
import { assert, TestSuite } from './TestRunner';
import { fameUltimateFlagged } from '../assets/scripts/core/systems/FameUltimateFlag';
import { ultimateFameFromGeneralFame, ultimateProgressOfGeneral } from '../assets/scripts/core/systems/UltimateProgress';
import { checkNextStage, ULTIMATE_STAGE_RULES } from '../assets/scripts/core/systems/BloodlineTransmissionUltimate';

export function createFameUltimateSuite(): TestSuite {
    const suite = new TestSuite('FameUltimate (五階奧義讀武將名聲，開關預設關)');
    const general = (wins: number, generalFame?: number) => ({ generalFame, battleRecord: { wins, losses: 0, milestones: ['KILL_100'] } });

    suite.test('開關只認預覽建置的 ?fameUltimate=1', () => {
        assert.isTrue(fameUltimateFlagged(true, '?a=1&fameUltimate=1'));
        assert.isFalse(fameUltimateFlagged(true, '?fameUltimate=0'));
        assert.isFalse(fameUltimateFlagged(true, ''));
        assert.isFalse(fameUltimateFlagged(false, '?fameUltimate=1'));
    });

    suite.test('關閉時照舊只看勝場', () => {
        assert.equals(4, ultimateProgressOfGeneral(general(4, 900), false).fame);
        assert.equals(4, ultimateProgressOfGeneral(general(4, 900)).fame);
    });

    suite.test('打開後讀名聲，事蹟不變', () => {
        const progress = ultimateProgressOfGeneral(general(4, 900), true);
        assert.equals(900, progress.fame);
        assert.equals(1, progress.incidents);
        assert.equals(0, progress.epicIncidents);
    });

    suite.test('不倒退：勝場較高或沒有名聲時取勝場', () => {
        assert.equals(120, ultimateProgressOfGeneral(general(120, 30), true).fame);
        assert.equals(120, ultimateProgressOfGeneral(general(120), true).fame);
        const before = checkNextStage({ stageCap: 5, stageCurrent: 1 }, ultimateProgressOfGeneral(general(120, 30), false));
        const after = checkNextStage({ stageCap: 5, stageCurrent: 1 }, ultimateProgressOfGeneral(general(120, 30), true));
        assert.equals(JSON.stringify(before), JSON.stringify(after));
    });

    suite.test('除數：預設 1，可調大，不合法當 1', () => {
        assert.equals(900, ultimateFameFromGeneralFame(900));
        assert.equals(300, ultimateFameFromGeneralFame(900, 3));
        assert.equals(900, ultimateFameFromGeneralFame(900, 0));
        assert.equals(900, ultimateFameFromGeneralFame(900, Number.NaN));
    });

    suite.test('門檻數字沒動', () => {
        assert.equals('0,100,300,700,1500', ULTIMATE_STAGE_RULES.map((r) => r.fame).join());
    });

    return suite;
}
