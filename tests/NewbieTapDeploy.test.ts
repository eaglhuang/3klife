/**
 * NewbieTapDeploy.test.ts — 新手首戰點綠格直接部署（PROG-2-11416）
 *
 * 純邏輯測試：短按、綠格、部署列、新手首戰、流程不忙碌才會部署。
 */
import { decideNewbieTapDeploy, type NewbieTapDeployInput } from '../assets/scripts/battle/shared/NewbieTapDeploy';
import { TestSuite, assert } from './TestRunner';

function base(overrides: Partial<NewbieTapDeployInput> = {}): NewbieTapDeployInput {
    return {
        enabled: true,
        press: { x: 100, y: 100 },
        release: { x: 102, y: 101 },
        slopPx: 14,
        flowBusy: false,
        onUi: () => false,
        cell: { lane: 2, depth: 0 },
        cellHint: 'open',
        ...overrides,
    };
}

export function createNewbieTapDeploySuite(): TestSuite {
    const suite = new TestSuite('NewbieTapDeploy (新手首戰點綠格部署 PROG-2-11416)');

    suite.test('新手首戰、短按綠色部署格 → deploy', () => {
        assert.equals('deploy', decideNewbieTapDeploy(base()));
    });

    suite.test('非新手首戰（已打贏第一場）→ ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ enabled: false })));
    });

    suite.test('流程忙碌（回合推進、單挑、放置武將、技能選目標）→ ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ flowBusy: true })));
    });

    suite.test('沒有按下位置（拖曳中途）→ ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ press: null })));
    });

    suite.test('位移超過點擊範圍視為拖曳 → ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ release: { x: 160, y: 100 } })));
    });

    suite.test('沒命中棋盤 → ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ cell: null })));
    });

    suite.test('非部署列（depth > 0）→ ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ cell: { lane: 2, depth: 1 } })));
    });

    suite.test('紅色（被占或被擋）格 → ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ cellHint: 'blocked' })));
        assert.equals('ignore', decideNewbieTapDeploy(base({ cellHint: null })));
    });

    suite.test('點在會擋輸入的 UI 上 → ignore', () => {
        assert.equals('ignore', decideNewbieTapDeploy(base({ onUi: () => true })));
    });

    suite.test('UI 檢查是惰性的：前面條件不過就不呼叫 onUi', () => {
        let called = false;
        decideNewbieTapDeploy(base({ cellHint: 'blocked', onUi: () => { called = true; return false; } }));
        assert.equals(false, called);
    });

    return suite;
}
