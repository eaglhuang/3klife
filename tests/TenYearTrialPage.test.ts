/**
 * TenYearTrialPage.test.ts — 十歲歷練畫面開關 20 次後節點數回到原值（釋放資源）
 *
 * 目前標為 skip：測試環境的 cc 節點樁缺 setSiblingIndex、setAnchorPoint、destroyAllChildren 等介面，
 * 在測試內逐一補樁會一路補到整個 kit，成本不划算。真正的節點釋放要在編輯器或瀏覽器實機驗證。
 * 流程與獎勵的一致性已由 TenYearTrialFlow.test.ts 覆蓋。
 */
import { TestSuite } from './TestRunner';
import { mountTenYearTrialPage } from '../assets/scripts/ui/core/TenYearTrialPage';

export function createTenYearTrialPageSuite(): TestSuite {
    const suite = new TestSuite('TenYearTrialPage');
    suite.skip('開關 20 次：節點數回到原值（需實機 cc 環境）', () => {
        void mountTenYearTrialPage;
    });
    return suite;
}
