// @spec-source → docs/reports/first-10min-1228b.md ①②④⑧
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { onboardingCardStep } from '../assets/scripts/ui/core/OnboardingFlowController';
import { onboardingActionIdAt } from '../assets/scripts/ui/core/OnboardingTargetResolver';
import { SEASON_DIGEST_TOASTS } from '../assets/scripts/ui/components/mind/SeasonDigestView';

const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

export function createFirstTenMinutesFixSuite(): TestSuite {
    const suite = new TestSuite('FirstTenMinutesFix（前 10 分鐘走查修正）');

    suite.test('① 一般模式引導卡與紅框指向出征；第一年模式不叫玩家出征', () => {
        assert.equals('growth', onboardingActionIdAt(onboardingCardStep(false)));
        assert.equals('legacy', onboardingActionIdAt(onboardingCardStep(true)));
        assert.contains(read('assets/scripts/ui/scenes/LobbyScene.ts'), 'onboardingActionIdAt(onboardingCardStep(services().session.isReworkSave()))');
        assert.contains(read('assets/scripts/ui/core/LobbyOpeningPanels.ts'), 'isReworkSave?.() === true');
    });

    suite.test('② 放錯格：提示走翻譯並彈回；能放的規則沒動', () => {
        const src = read('assets/scripts/ui/components/DeployComposite.ts');
        const at = src.indexOf("battleTr('battle.toast.deploy_back_row_only', '只能放在底線')");
        assert.isTrue(at > 0 && src.slice(at, at + 160).includes('this._bounceGhostBack();'));
        const flow = read('assets/scripts/battle/views/TurnFlowManager.ts');
        assert.contains(flow, 'if (cell.depth === 0) {');
        assert.contains(flow, 'c.deployRuntime?.cancelDrag?.();');
    });

    suite.test('④ 推進一季的提示不寫方位，改讓那顆鈕發亮', () => {
        const src = read('assets/scripts/ui/scenes/lobby/LobbySeasonPanels.ts');
        assert.contains(src, "'lobby-hall-screen.back'");
        assert.contains(src, 'pointAtAdvanceButton(ctx);');
        assert.isFalse(src.includes("panelT('todayThree.hint.season')"));
    });

    suite.test('⑧ 收信提示講戰報；有任務結算才提任務回報', () => {
        assert.isFalse(SEASON_DIGEST_TOASTS.report.fallback.includes('任務'));
        assert.contains(SEASON_DIGEST_TOASTS.withMission.fallback, '任務回報');
        assert.contains(read('assets/scripts/ui/scenes/lobby/LobbySeasonPopups.ts'), 'missionReport?.settled ? SEASON_DIGEST_TOASTS.withMission : SEASON_DIGEST_TOASTS.report');
    });

    suite.test('四個新翻譯鍵都有申請', () => {
        const keys = (JSON.parse(read('i18n-requests/first-10min-fix-1228b.json')).requests as { key: string }[]).map((r) => r.key);
        for (const k of ['battle.toast.deploy_back_row_only', 'todayThree.hint.season_here', SEASON_DIGEST_TOASTS.report.key, SEASON_DIGEST_TOASTS.withMission.key]) assert.isTrue(keys.indexOf(k) >= 0, k);
    });

    return suite;
}
