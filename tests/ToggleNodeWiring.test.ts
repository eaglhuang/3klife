/**
 * ToggleNodeWiring.test.ts — 勾選切換節點（toggle）接線守護（PROG-2-0494）
 *
 * UIPreviewBuilder 的 toggle 分支與 NodeFactory 的 buildToggle 必須一致。
 * （任務詳情的「AI 委任」勾選已移除，只留「委任」鈕。）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.resolve(__dirname, '..');

function read(relative: string): string {
    return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

export function createToggleNodeWiringSuite(): TestSuite {
    const suite = new TestSuite('ToggleNodeWiring (勾選切換節點接線 PROG-2-0494)');

    suite.test('UIPreviewBuilder 有 toggle 分支並呼叫 buildToggle', () => {
        const source = read('assets/scripts/ui/core/UIPreviewBuilder.ts');
        assert.isTrue(source.includes("case 'toggle':"), 'UIPreviewBuilder 沒有 toggle 分支');
        assert.isTrue(source.includes('buildToggle(node, spec)'), 'toggle 分支沒有呼叫 buildToggle');
    });

    suite.test('UIPreviewNodeFactory 的 buildToggle 掛 Toggle 元件並共用按鈕外觀流程', () => {
        const source = read('assets/scripts/ui/core/UIPreviewNodeFactory.ts');
        assert.isTrue(source.includes('node.addComponent(Toggle)'), 'buildToggle 沒有掛 Toggle');
        assert.isTrue(source.includes('await this._buildButtonVisuals(node, spec, toggle);'), 'buildToggle 沒有共用按鈕外觀流程');
    });

    return suite;
}
