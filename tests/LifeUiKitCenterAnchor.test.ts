/**
 * 全螢幕面板的中心錨點（PM 12/18）：newUiNode 預設左下錨點，整棵子樹必須能一次設為中心，
 * 否則遮罩與面板偏到右上、離開鈕與買賣鈕被裁掉。
 */
import { Node, UITransform } from 'cc';
import { TestSuite, assert } from './TestRunner';
import { centerAnchorTree, newUiNode } from '../assets/scripts/ui/life/cocos/LifeUiKit';

export function createLifeUiKitCenterAnchorSuite(): TestSuite {
    const suite = new TestSuite('LifeUiKit 中心錨點');

    suite.test('newUiNode 預設左下錨點（問題根源，維持不變以免影響其他面板）', () => {
        const parent = new Node('P');
        const n = newUiNode('N', parent);
        const ui = n.getComponent(UITransform)!;
        assert.equals(0, ui.anchorX);
        assert.equals(0, ui.anchorY);
    });

    suite.test('centerAnchorTree 把根與所有子孫都設為中心錨點', () => {
        const root = newUiNode('Root', null);
        const panel = newUiNode('Panel', root);
        const btn = newUiNode('Btn', panel);
        const label = newUiNode('Text', btn);
        const returned = centerAnchorTree(root);
        assert.equals(root, returned);
        for (const n of [root, panel, btn, label]) {
            const ui = n.getComponent(UITransform)!;
            assert.equals(0.5, ui.anchorX, `${n.name} anchorX`);
            assert.equals(0.5, ui.anchorY, `${n.name} anchorY`);
        }
    });

    suite.test('沒有 UITransform 的子節點不會出錯', () => {
        const root = newUiNode('Root', null);
        root.addChild(new Node('Bare'));
        centerAnchorTree(root);
        assert.equals(0.5, root.getComponent(UITransform)!.anchorX);
    });

    return suite;
}
