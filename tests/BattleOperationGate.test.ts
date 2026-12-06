/**
 * BattleOperationGate.test.ts — 戰場操作流純邏輯（PROG-2-10878）
 *
 * 鎖住：
 *  1. 結束回合二次確認：有未行動單位或有部署名額→第一次出提示、第二次確認；
 *     已無可做的事直接結束；鈕鎖定直接結束；點提示取消；3 秒逾時（元件以 cancel 收起）。
 *  2. 待行動判定 hasPendingPlayerActions：存活未移動單位、部署名額（需有出征帳本）、死亡單位不算。
 *  3. 奧義光環半徑：尺寸無效（未排版）回傳 null（延後重算），有效才取半徑。
 *  4. 退出鈕位移冪等：重複套用結果不變，且遠離設定鈕。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { END_TURN_CONFIRM_TIMEOUT_SEC, EndTurnConfirmState, nudgeExitX, readyHaloRadius } from '../assets/scripts/ui/components/BattleOperationGate';
import { hasPendingPlayerActions } from '../assets/scripts/battle/controllers/PendingPlayerActions';

const ROOT = path.resolve(__dirname, '..');

export function createBattleOperationGateSuite(): TestSuite {
    const suite = new TestSuite('BattleOperationGate (結束回合二次確認／奧義光環／退出鈕位移 PROG-2-10878)');

    // ── 1. 結束回合二次確認 ─────────────────────────────

    suite.test('有待辦（需確認）：第一次按出提示、第二次按才結束', () => {
        const s = new EndTurnConfirmState();
        assert.equals('show-hint', s.onEndTurnPress({ locked: false, needsConfirm: true }));
        assert.isTrue(s.confirming);
        assert.equals('end-turn', s.onEndTurnPress({ locked: false, needsConfirm: true }));
        assert.isFalse(s.confirming);
    });

    suite.test('已無可做的事：第一次按就直接結束，不出提示', () => {
        const s = new EndTurnConfirmState();
        assert.equals('end-turn', s.onEndTurnPress({ locked: false, needsConfirm: false }));
        assert.isFalse(s.confirming);
    });

    suite.test('結束鈕鎖定：直接結束（不進入確認）', () => {
        const s = new EndTurnConfirmState();
        assert.equals('end-turn', s.onEndTurnPress({ locked: true, needsConfirm: true }));
        assert.isFalse(s.confirming);
    });

    suite.test('點提示取消：取消後再按又要重新出提示', () => {
        const s = new EndTurnConfirmState();
        s.onEndTurnPress({ locked: false, needsConfirm: true });
        s.cancel();
        assert.isFalse(s.confirming);
        assert.equals('show-hint', s.onEndTurnPress({ locked: false, needsConfirm: true }));
    });

    suite.test('3 秒逾時收起：逾時（cancel）後不再算確認中', () => {
        assert.equals(3, END_TURN_CONFIRM_TIMEOUT_SEC);
        const s = new EndTurnConfirmState();
        s.onEndTurnPress({ locked: false, needsConfirm: true });
        // 元件在 scheduleOnce(3s) 到期時呼叫 cancel
        s.cancel();
        assert.equals('show-hint', s.onEndTurnPress({ locked: false, needsConfirm: true }));
    });

    suite.test('確認中若鈕被鎖定，第二次按也直接結束並清除確認狀態', () => {
        const s = new EndTurnConfirmState();
        s.onEndTurnPress({ locked: false, needsConfirm: true });
        assert.equals('end-turn', s.onEndTurnPress({ locked: true, needsConfirm: true }));
        assert.isFalse(s.confirming);
    });

    // ── 2. 待行動判定 ──────────────────────────────────

    suite.test('有存活我方單位本回合未移動 → 有待辦', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [{ id: 'a', alive: true }, { id: 'b', alive: true }],
            hasMoved: id => id === 'a',
            hasSortie: false,
            canDeploy: false,
        });
        assert.isTrue(r);
    });

    suite.test('我方單位都已移動、無部署名額 → 無待辦（直接結束）', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [{ id: 'a', alive: true }],
            hasMoved: () => true,
            hasSortie: true,
            canDeploy: false,
        });
        assert.isFalse(r);
    });

    suite.test('死亡單位即使未移動也不算待辦', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [{ id: 'dead', alive: false }],
            hasMoved: () => false,
            hasSortie: false,
            canDeploy: false,
        });
        assert.isFalse(r);
    });

    suite.test('仍有部署名額且有出征帳本 → 有待辦', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [],
            hasMoved: () => false,
            hasSortie: true,
            canDeploy: true,
        });
        assert.isTrue(r);
    });

    suite.test('有部署名額但無出征帳本 → 不算待辦（無法派兵）', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [],
            hasMoved: () => false,
            hasSortie: false,
            canDeploy: true,
        });
        assert.isFalse(r);
    });

    // ── 3. 奧義光環半徑 ────────────────────────────────

    suite.test('按鈕未排版（contentSize 無效）→ null，延後重算而不是用預設 128', () => {
        assert.equals(null, readyHaloRadius(undefined));
        assert.equals(null, readyHaloRadius(null));
        assert.equals(null, readyHaloRadius({ width: 0, height: 0 }));
        assert.equals(null, readyHaloRadius({ width: 120, height: 0 }));
        assert.equals(null, readyHaloRadius({ width: -1, height: 120 }));
    });

    suite.test('按鈕已排版 → 短邊一半＋6', () => {
        assert.equals(66, readyHaloRadius({ width: 120, height: 140 }));
        assert.equals(96, readyHaloRadius({ width: 200, height: 180 }));
    });

    // ── 4. 退出鈕位移冪等 ──────────────────────────────

    suite.test('退出鈕位移：遠離設定鈕（退出在右側則往右推）', () => {
        const r = nudgeExitX(null, 500, 400, 28);
        assert.equals(528, r.x);
        const l = nudgeExitX(null, 300, 400, 28);
        assert.equals(272, l.x);
    });

    suite.test('退出鈕位移：重複套用結果不累加（冪等）', () => {
        const first = nudgeExitX(null, 500, 400, 28);
        // 模擬 _onAfterBuildReady 重入：節點位置已是上次結果，但 state 沿用基準
        const second = nudgeExitX(first.state, first.x, 400, 28);
        const third = nudgeExitX(second.state, second.x, 400, 28);
        assert.equals(528, second.x);
        assert.equals(528, third.x);
        assert.equals(500, third.state.baseX);
    });

    // ── 5. 接線（源碼層）：元件確實改用上述純函式，不再硬寫像素或預設半徑 ──

    suite.test('接線：HUD 退出鈕走 nudgeExitX，不再硬寫位移 28', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/BattleHUDComposite.ts'), 'utf8');
        assert.contains(src, 'nudgeExitX(');
        assert.isFalse(src.includes('dir * 28'));
    });

    suite.test('接線：奧義光環半徑走 readyHaloRadius，尺寸無效時不用預設 128', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/ActionCommandComposite.ts'), 'utf8');
        assert.contains(src, 'readyHaloRadius(');
        assert.isFalse(src.includes('?? 128'));
    });

    return suite;
}
