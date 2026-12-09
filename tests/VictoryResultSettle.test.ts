// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §13 卡 9、實作卡 PROG-2-11494
/**
 * VictoryResultSettle.test.ts — 勝利結算接進 ResultPopupComposite 的路由規則（純邏輯，不跑 cc）。
 * 驗證：勝利且有勝利資料 → 新版；勝利無資料、敗北、平手 → 舊版；
 * 並檢查 ResultPopupComposite 保留 claimOpen('result') 與舊版返回／再戰事件。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { resolveResultLayout } from '../assets/scripts/ui/components/VictoryResultPresenter';

const ROOT = join(__dirname, '..');
const POPUP_SRC = join(ROOT, 'assets', 'scripts', 'ui', 'components', 'ResultPopupComposite.ts');

export function createVictoryResultSettleSuite(): TestSuite {
    const suite = new TestSuite('VictoryResultSettle (勝利結算接進結算窗)');

    suite.test('路由：勝利且有勝利資料 → 新版獎勵置中', () => {
        assert.equals('victory', resolveResultLayout('victory', true));
    });

    suite.test('路由：勝利但沒有勝利資料 → 舊版（不留空白窗）', () => {
        assert.equals('classic', resolveResultLayout('victory', false));
    });

    suite.test('路由：敗北有資料也走舊版', () => {
        assert.equals('classic', resolveResultLayout('defeat', true));
        assert.equals('classic', resolveResultLayout('defeat', false));
    });

    suite.test('路由：平手有資料也走舊版', () => {
        assert.equals('classic', resolveResultLayout('stalemate', true));
    });

    suite.test('結算窗：保留 claimOpen(result) 與舊版返回／再戰事件', () => {
        assert.isTrue(existsSync(POPUP_SRC), 'ResultPopupComposite.ts 必須存在');
        const src = readFileSync(POPUP_SRC, 'utf8');
        assert.isTrue(src.includes("battleOverlayArbiter().claimOpen('result')"), '缺少 claimOpen(result)');
        assert.isTrue(src.includes("this.node.emit('back')"), '舊版返回事件被改動');
        assert.isTrue(src.includes("this.node.emit('replay')"), '舊版再戰事件被改動');
        assert.isTrue(src.includes('resolveResultLayout(result.resultType'), '勝利分支未接上路由');
    });

    return suite;
}
