// @spec-source → PROG-2-10807；使用者 2026-11-17 裁決（短按虎符卡開兵種面板）
/**
 * UnitInfoDeployAutoClose.test.ts — 兵種詳情小面板部署後自動收合（PROG-2-10807）
 * 鎖住三件事：
 *   ① 部署成功（playerDeployed → BattleScene._onPlayerDeployed）會呼叫收合，面板沒開也不出錯；
 *   ② 收合只 hide()、重用節點，不重新 mount；
 *   ③ 短按同一張卡仍是開／關切換（11/17 裁決保留）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
const { UnitInfoComposite } = require('../assets/scripts/ui/components/UnitInfoComposite');

/** 取出方法本體文字（以大括號配對），供原始碼層級的接線檢查 */
function methodBody(text: string, signature: string): string {
    const at = text.indexOf(signature);
    if (at < 0) return '';
    let depth = 0;
    for (let i = at + signature.length - 1; i < text.length; i++) {
        if (text[i] === '{') depth++;
        else if (text[i] === '}') { depth--; if (depth === 0) return text.slice(at, i + 1); }
    }
    return text.slice(at);
}

export function createUnitInfoDeployAutoCloseSuite(): TestSuite {
    const suite = new TestSuite('UnitInfoDeployAutoClose');
    const src = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

    suite.test('BattleScenePanel.collapseUnitInfoAfterDeploy 只呼叫 unitInfoComposite.hide（面板沒開由 hide 自己略過）', () => {
        const body = methodBody(src('assets/scripts/ui/components/BattleScenePanel.ts'), 'public collapseUnitInfoAfterDeploy(): void {');
        assert.contains(body, 'this.unitInfoComposite?.hide();');
        assert.isFalse(body.includes('mount'));
        assert.isFalse(body.includes('show('));
    });

    suite.test('UnitInfoComposite.hide：可見時把 _visible 收成 false 並清掉顯示中的卡', () => {
        const exits: Array<() => void> = [];
        const self: any = {
            _visible: true,
            _shownKey: 'infantry|步兵',
            node: { active: true },
            playExitTransition(_node: any, _opts: any, done: () => void) { exits.push(done); },
        };
        UnitInfoComposite.prototype.hide.call(self);
        assert.isFalse(self._visible);
        assert.equals(null, self._shownKey);
        assert.equals(1, exits.length);
        exits[0]();
        assert.isFalse(self.node.active);
    });

    suite.test('UnitInfoComposite.hide：本來就沒開時不再播退場', () => {
        let exits = 0;
        const self: any = { _visible: false, node: { active: false }, playExitTransition() { exits++; } };
        UnitInfoComposite.prototype.hide.call(self);
        assert.equals(0, exits);
    });

    suite.test('短按同一張卡仍是開／關切換（11/17 裁決保留）：_onCardSelected 未被本次改動影響', () => {
        const body = methodBody(src('assets/scripts/ui/components/BattleScenePanel.ts'), 'private _onCardSelected(_index: number, data: TallyCardData): void {');
        assert.contains(body, 'if (this.unitInfoComposite.isShowing(data)) {');
        assert.contains(body, 'this.unitInfoComposite.hide();');
        assert.contains(body, 'void this.unitInfoComposite.show(data);');
        assert.isFalse(body.includes('collapseUnitInfoAfterDeploy'));
    });

    suite.test('BattleScene 部署成功handler會收合兵種詳情，且接在保底券判斷之前', () => {
        const text = src('assets/scripts/battle/views/BattleScene.ts');
        const start = text.indexOf('private _onPlayerDeployed(): void {');
        assert.isTrue(start >= 0);
        const body = text.slice(start, text.indexOf('private _onEndTurn', start));
        assert.contains(body, 'this.battleScenePanel?.collapseUnitInfoAfterDeploy?.()');
        assert.isTrue(body.indexOf('collapseUnitInfoAfterDeploy') < body.indexOf('guardTicketJustUsed'));
    });

    suite.test('介面與面板方法同名，避免接線時型別對不上', () => {
        const iface = src('assets/scripts/shared/interfaces/IBattleUIComponents.ts');
        assert.contains(iface, 'collapseUnitInfoAfterDeploy?(): void');
        const panel = src('assets/scripts/ui/components/BattleScenePanel.ts');
        assert.contains(panel, 'public collapseUnitInfoAfterDeploy(): void');
    });

    return suite;
}
