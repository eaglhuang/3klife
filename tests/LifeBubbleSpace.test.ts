/** LifeBubbleSpace：泡泡中心換座標，父節點（武將 view.root）沒有 UITransform 也不丟錯 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { bubbleLocalCenter } from '../assets/scripts/ui/life/cocos/LifeBubbleSpace';

export function createLifeBubbleSpaceSuite(): TestSuite {
    const suite = new TestSuite('LifeBubbleSpace (泡泡座標換算)');

    suite.test('父節點沒有 UITransform（view.root）時不丟錯，仍給出泡泡在選單座標的位置', () => {
        const space = new Node('LifeProtoScene');
        const ut = space.addComponent(UITransform) as any;
        ut.convertToNodeSpaceAR = (w: { x: number; y: number }) => ({ x: w.x - 100, y: w.y + 5 });

        const root = new Node('view.root'); // 故意不加 UITransform
        const box = new Node('LifeHeadBubble');
        box.parent = root;
        (box as any).worldPosition = { x: 300, y: 40 };

        assert.isTrue(root.getComponent(UITransform) === null, '前提：父節點沒有 UITransform');
        const at = bubbleLocalCenter(box, space);
        assert.equals(200, at.x);
        assert.equals(45, at.y);
    });

    return suite;
}
