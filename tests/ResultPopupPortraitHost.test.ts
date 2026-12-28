// @spec-source → 直屏戰果頁掛在 Canvas/Popup（場景裡預設停用）底下，開頁前要先把宿主打開
import { Node, UITransform } from 'cc';
import { TestSuite, assert } from './TestRunner';
import { withNodes } from './UiKit.test';

export function createResultPopupPortraitHostSuite(): TestSuite {
    const suite = new TestSuite('ResultPopupPortraitHost (直屏戰果頁看得到、返回後收掉)');

    suite.test('直屏：宿主預設停用，打完仗要打開；按收起後宿主也停用', () => withNodes(async () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const orientation = require('../assets/scripts/ui/core/OrientationManager') as { peekOrientation: () => string };
        const original = orientation.peekOrientation;
        // 畫面元件替身少了幾個成員，只在本條補上
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const cc = require('cc') as { Widget: { prototype: { updateAlignment?: () => void } }; Button: { Transition?: unknown; EventType?: unknown } };
        const oldAlign = cc.Widget.prototype.updateAlignment;
        const oldTransition = cc.Button.Transition;
        const oldEvent = cc.Button.EventType;
        cc.Widget.prototype.updateAlignment = () => undefined;
        const nodeProto = Node.prototype as unknown as { getSiblingIndex?: () => number };
        const oldSibling = nodeProto.getSiblingIndex;
        nodeProto.getSiblingIndex = () => 0;
        cc.Button.Transition = oldTransition ?? { NONE: 0, COLOR: 1, SPRITE: 2, SCALE: 3 };
        cc.Button.EventType = oldEvent ?? { CLICK: 'click' };
        orientation.peekOrientation = () => 'portrait';
        try {
            const canvas = new Node('Canvas'); canvas.addComponent(UITransform).setContentSize(720, 1280);
            // 用 require 載入：頂層 import 會把整串畫面檔拉進型別檢查
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const mod = require('../assets/scripts/ui/components/ResultPopupComposite') as {
                ResultPopupComposite: new () => { showResult(result: string): Promise<void>; hide(): void };
            };
            const popup = new mod.ResultPopupComposite();
            const host = new Node('Popup'); host.parent = canvas; host.active = false;
            const internals = popup as unknown as Record<string, unknown>;
            internals['node'] = host;
            internals['_initialized'] = true;
            internals['preloadAvatar'] = () => {};

            await popup.showResult('player-win');
            const page = host.getChildByName('BattleResultPage');
            assert.isTrue(!!page && page.active, '直屏戰果頁沒建立或沒開');
            assert.isTrue(host.active, '宿主仍停用，整頁看不到');

            popup.hide();
            assert.isFalse(host.active, '收起後宿主應停用，否則擋住下一場');
        } finally {
            orientation.peekOrientation = original;
            cc.Widget.prototype.updateAlignment = oldAlign;
            cc.Button.Transition = oldTransition;
            cc.Button.EventType = oldEvent;
            nodeProto.getSiblingIndex = oldSibling;
        }
    }));

    return suite;
}
