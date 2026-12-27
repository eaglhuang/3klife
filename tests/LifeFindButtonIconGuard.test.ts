/**
 * LifeFindButtonIconGuard — 白瓷「找人」鈕必須保留放大鏡圖示（Icon 子節點，MaterialPlate keep）。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const BTN_SRC = read('assets/scripts/ui/life/cocos/LifeFindButton.ts');
const SCENE_SRC = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');

export function createLifeFindButtonIconGuardSuite(): TestSuite {
    const suite = new TestSuite('LifeFindButtonIconGuard', 1);

    suite.test('找人鈕有獨立的放大鏡 Icon 子節點，並由 Icon 節點畫放大鏡', () => {
        assert.isTrue(BTN_SRC.indexOf("newUiNode('Icon', node)") >= 0, 'Icon 子節點存在');
        assert.isTrue(BTN_SRC.indexOf('drawFindIcon(iconG, box.w, box.h)') >= 0, 'Icon 節點有畫放大鏡');
    });

    suite.test('白瓷套上找人鈕時保留 Icon（keep），不會被隱藏', () => {
        const line = SCENE_SRC.split('\n').find((l) => l.indexOf('MaterialPlate.attach(this.findBtn.node') >= 0) ?? '';
        assert.isTrue(line.indexOf("keep: ['Icon'") >= 0, '找人鈕 attach 帶 keep Icon（可再多保留 CountDot）');
    });

    return suite;
}
