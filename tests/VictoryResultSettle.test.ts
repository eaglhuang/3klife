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
import { buildVictoryBattleResult } from '../assets/scripts/core/systems/BattleVictoryFacts';

const ROOT = join(__dirname, '..');
const POPUP_SRC = join(ROOT, 'assets', 'scripts', 'ui', 'components', 'ResultPopupComposite.ts');
const BRIDGE_SRC = join(ROOT, 'assets', 'scripts', 'battle', 'views', 'BattleUIBridge.ts');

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

    suite.test('戰場橋接：只有勝利（非撤退、非極速決戰）才組勝利資料，其餘回 null 走舊版', () => {
        const src = readFileSync(BRIDGE_SRC, 'utf8');
        assert.isTrue(src.includes("if (data.result !== 'player-win' || data.retreated === true || data.cause === 'auto') return null;"), '勝利資格守門條件被改動');
        assert.isTrue(src.includes('c.resultPopup?.setVictoryView?.(this._buildVictoryView(data, isFirstBattle));'), '結算前未呼叫 setVictoryView');
        assert.isTrue(src.includes("'[BattleUIBridge] 戰後結算寫回失敗，仍顯示結果彈窗'"), '寫回隔離被改動');
    });

    suite.test('組裝：主將存活、回合比、斬將數照實帶入', () => {
        const r = buildVictoryBattleResult({ outcome: 'win', commanderId: 'g1', commanderAlive: true, turn: 6, turnLimit: 10, enemyCommandersSlain: 1 });
        assert.equals(1, r.participants.length);
        assert.equals('commander', r.participants[0].role);
        assert.equals(0.6, r.roundsUsedRatio as number);
        assert.equals(0, r.generalsFallen as number);
        assert.equals(1, r.enemyCommandersSlain as number);
        assert.isTrue(r.lostTroopsRate === undefined, '無戰損來源時不可猜');
    });

    suite.test('組裝：缺回合上限或主將倒下時，第 3 星條件不可得（不猜）', () => {
        const noLimit = buildVictoryBattleResult({ outcome: 'win', commanderId: 'g1', commanderAlive: true, turn: 3, enemyCommandersSlain: 0 });
        assert.isTrue(noLimit.roundsUsedRatio === undefined, '無上限時回合比必須缺值');
        const dead = buildVictoryBattleResult({ outcome: 'win', commanderId: 'g1', commanderAlive: false, turn: 3, turnLimit: 10, enemyCommandersSlain: 0 });
        assert.equals(1, dead.generalsFallen as number);
        assert.isFalse(dead.commanderAlive as boolean);
    });

    suite.test('組裝：戰損率夾在 0～1，沒有主將則無出戰武將', () => {
        const r = buildVictoryBattleResult({ outcome: 'win', commanderAlive: true, turn: 1, turnLimit: 10, enemyCommandersSlain: 0, lostTroopsRate: 1.7 });
        assert.equals(1, r.lostTroopsRate as number);
        assert.equals(0, r.participants.length);
    });

    return suite;
}
