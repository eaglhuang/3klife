/**
 * SavePausedHint.test.ts - 存檔暫停時各場景常駐一行提示：讀檔成功即消失、不擋點擊、避開安全區。
 */
import { Node, UITransform, Label, Button, BlockInputEvents } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const NAME = 'SavePausedHint';

/** 用 require 載入：cc 測試替身的型別沒有畫面元件的全部欄位 */
function hintModule(): { syncSavePausedHint(canvas: Node | null, blocked: boolean, text: () => string, size: { width: number; height: number; top: number }): void } {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../assets/scripts/ui/components/SavePausedHint');
}

/** 全域替身節點沒有父子與位置方法：本檔的節點自己補上 */
function withTree(node: Node): Node {
    const tree = node as unknown as Record<string, unknown> & { children: unknown[] };
    tree.addChild = (child: Node): void => { tree.children.push(withTree(child)); };
    tree.setPosition = (x: number, y: number): void => { tree.position = { x, y }; };
    tree.setSiblingIndex = (index: number): void => { const list = (tree.owner as { children: unknown[] }).children; list.splice(list.indexOf(node), 1); list.splice(index, 0, node); };
    return node;
}

function canvas(): Node {
    const node = withTree(new Node('Canvas'));
    node.addComponent(UITransform);
    return node;
}

const SIZE = { width: 390, height: 844, top: 47 };

export function createSavePausedHintSuite(): TestSuite {
    const suite = new TestSuite('SavePausedHint');

    suite.test('the service reports blocked until a load succeeds', async () => {
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        assert.isFalse(service.saveBlocked);
        await service.reportSessionLoad(false);
        assert.isTrue(service.saveBlocked);
        await service.reportSessionLoad(true);
        assert.isFalse(service.saveBlocked);
    });

    suite.test('one hint per scene, gone once saving works again', () => {
        const { syncSavePausedHint } = hintModule();
        for (const scene of [canvas(), canvas()]) {
            syncSavePausedHint(scene, true, () => '暫停', SIZE);
            syncSavePausedHint(scene, true, () => '暫停', SIZE);
            assert.equals(1, scene.children.filter((c) => c.name === NAME).length);
            syncSavePausedHint(scene, false, () => '暫停', SIZE);
            const left = scene.getChildByName(NAME);
            assert.isTrue(!left || !left.isValid || !left.active);
        }
        syncSavePausedHint(null, true, () => '暫停', SIZE);
    });

    suite.test('it takes no clicks and stays inside the safe top edge', () => {
        const scene = canvas();
        hintModule().syncSavePausedHint(scene, true, () => '暫停', SIZE);
        const node = scene.getChildByName(NAME) as Node;
        assert.isTrue(!node.getComponent(Button) && !node.getComponent(BlockInputEvents));
        assert.equals('暫停', (node.getComponent(Label) as Label).string);
        const height = 26;
        assert.equals(SIZE.height / 2 - SIZE.top - height / 2, node.position.y);
    });

    return suite;
}
