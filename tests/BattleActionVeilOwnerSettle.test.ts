// @spec-source → issue 5456（行動演出藏操作介面：還原後由擁有者依自身狀態重算 active）
/**
 * BattleActionVeilOwnerSettle.test.ts — 行動中擁有者把面板關掉（或沒關），還原後結果要對。
 * 每塊一個測試：
 *   ① UnitInfoPanel：行動中關掉 → 還原後仍關；沒關的仍開。
 *   ② TigerTallyDetailPanel：同上；手機直向（_portrait 開著）時本節點不顯示。
 *   ③ BattlePhoneOverlay：依 BattlePhoneHud._panel（none／log 不顯示其餘面板）重算。
 * 用原型方法 + 假 self（同 UnitInfoDeployAutoClose.test.ts 的作法），不 import ui/components 的型別。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
const { UnitInfoComposite } = require('../assets/scripts/ui/components/UnitInfoComposite');
const { TigerTallyDetailComposite } = require('../assets/scripts/ui/components/TigerTallyDetailComposite');
const { BattlePhoneHud } = require('../assets/scripts/ui/components/BattlePhoneHud');

export function createBattleActionVeilOwnerSettleSuite(): TestSuite {
    const suite = new TestSuite('BattleActionVeilOwnerSettle');
    const src = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

    suite.test('UnitInfoPanel：行動中關掉，還原後仍關；沒關的仍開', () => {
        // 還原（BattleActiveVeil.show）會把 active 寫回行動前的 true；擁有者此時 _visible=false
        const closed: any = { _visible: false, node: { active: true } };
        UnitInfoComposite.prototype.settleAfterVeil.call(closed);
        assert.isFalse(closed.node.active, '行動中關掉的面板不可因還原而重現');

        const open: any = { _visible: true, node: { active: false } };
        UnitInfoComposite.prototype.settleAfterVeil.call(open);
        assert.isTrue(open.node.active, '沒關的面板還原後要開著');

        const bridge = src('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.contains(bridge, "'UnitInfoPanel', 'UnitInfoComposite'");
    });

    suite.test('TigerTallyDetailPanel：行動中關掉，還原後仍關；沒關的仍開；直向面板開著時本節點不顯示', () => {
        const closed: any = { _visible: false, _portrait: null, node: { active: true } };
        TigerTallyDetailComposite.prototype.settleAfterVeil.call(closed);
        assert.isFalse(closed.node.active, '行動中關掉的虎符詳情不可因還原而重現');

        const open: any = { _visible: true, _portrait: null, node: { active: false } };
        TigerTallyDetailComposite.prototype.settleAfterVeil.call(open);
        assert.isTrue(open.node.active, '沒關的虎符詳情還原後要開著');

        const portrait: any = { _visible: true, _portrait: { close() {} }, node: { active: true } };
        TigerTallyDetailComposite.prototype.settleAfterVeil.call(portrait);
        assert.isFalse(portrait.node.active, '直向面板開著時，本節點仍應收著');

        const bridge = src('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.contains(bridge, "'TigerTallyDetailPanel', 'TigerTallyDetailComposite'");
    });

    suite.test('BattlePhoneOverlay：依 _panel 重算；none／log 不顯示覆蓋層，其餘面板顯示', () => {
        const none: any = { _panel: 'none', _overlay: { isValid: true, active: true } };
        BattlePhoneHud.prototype.settleAfterVeil.call(none);
        assert.isFalse(none._overlay.active, '沒有面板開著時覆蓋層不可因還原而重現');

        const log: any = { _panel: 'log', _overlay: { isValid: true, active: true } };
        BattlePhoneHud.prototype.settleAfterVeil.call(log);
        assert.isFalse(log._overlay.active, '戰報不走覆蓋層');

        const menu: any = { _panel: 'menu', _overlay: { isValid: true, active: false } };
        BattlePhoneHud.prototype.settleAfterVeil.call(menu);
        assert.isTrue(menu._overlay.active, '選單開著時還原後覆蓋層要開著');

        const dropped: any = { _panel: 'menu', _overlay: { isValid: false, active: false } };
        BattlePhoneHud.prototype.settleAfterVeil.call(dropped);
        assert.isFalse(dropped._overlay.active, '已銷毀的覆蓋層不碰');

        const bridge = src('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.contains(bridge, "canvas.getComponent('BattlePhoneHud')");
    });

    return suite;
}
