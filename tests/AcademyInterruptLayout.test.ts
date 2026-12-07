/**
 * AcademyInterruptLayout.test.ts
 *
 * 學府期中考彈窗底下的 session 畫面透出修正：
 * 1. 布局第一個子節點為全螢幕遮罩 AcademyInterruptBackdrop（四邊 widget 皆為 0）
 * 2. 卡片 AcademyInterruptCard 使用 academy.interrupt.card.bg 槽
 * 3. 皮膚表含 backdrop／card 兩槽，皆為 color-rect，alpha 分別為 250 與 255
 * 4. 既有結業卡片槽 nurture.graduation.card.bg 不變（alpha 232），結業畫面不受影響
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const LAYOUT_PATH = path.resolve(__dirname, '../assets/resources/ui-spec/layouts/academy-interrupt-main.json');
const SKIN_PATH = path.resolve(__dirname, '../assets/resources/ui-spec/skins/nurture-graduation-default.json');

interface LayoutNode {
    name?: string;
    skinSlot?: string;
    widget?: { top?: number; bottom?: number; left?: number; right?: number };
    children?: LayoutNode[];
}

interface SkinSlot {
    kind?: string;
    color?: string;
    alpha?: number;
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function findNodeByName(node: LayoutNode, name: string): LayoutNode | null {
    if (node.name === name) return node;
    for (const child of node.children ?? []) {
        const hit = findNodeByName(child, name);
        if (hit) return hit;
    }
    return null;
}

export function createAcademyInterruptLayoutSuite(): TestSuite {
    const suite = new TestSuite('AcademyInterruptLayout (學府期中考彈窗透出修正)');

    suite.test('第一個子節點為全螢幕遮罩，四邊 widget 皆為 0', () => {
        const layout = readJson<{ root: LayoutNode }>(LAYOUT_PATH);
        const backdrop = layout.root.children?.[0];
        assert.equals('AcademyInterruptBackdrop', backdrop?.name ?? '', '第一個子節點名稱');
        assert.equals(0, backdrop?.widget?.top as number, 'top');
        assert.equals(0, backdrop?.widget?.bottom as number, 'bottom');
        assert.equals(0, backdrop?.widget?.left as number, 'left');
        assert.equals(0, backdrop?.widget?.right as number, 'right');
    });

    suite.test('卡片節點 AcademyInterruptCard 使用 academy.interrupt.card.bg 槽', () => {
        const layout = readJson<{ root: LayoutNode }>(LAYOUT_PATH);
        const card = findNodeByName(layout.root, 'AcademyInterruptCard');
        assert.isTrue(card !== null, '找不到 AcademyInterruptCard 節點');
        assert.equals('academy.interrupt.card.bg', card?.skinSlot ?? '', 'skinSlot');
    });

    suite.test('皮膚表含遮罩與卡片兩槽，皆為 color-rect，alpha 分別為 250 與 255', () => {
        const skin = readJson<{ slots: Record<string, SkinSlot> }>(SKIN_PATH);
        const backdrop = skin.slots['academy.interrupt.backdrop.bg'];
        const card = skin.slots['academy.interrupt.card.bg'];
        assert.isTrue(backdrop !== undefined, '缺少 academy.interrupt.backdrop.bg 槽');
        assert.isTrue(card !== undefined, '缺少 academy.interrupt.card.bg 槽');
        assert.equals('color-rect', backdrop?.kind ?? '', 'backdrop kind');
        assert.equals('color-rect', card?.kind ?? '', 'card kind');
        assert.equals(250, backdrop?.alpha as number, 'backdrop alpha');
        assert.equals(255, card?.alpha as number, 'card alpha');
    });

    suite.test('既有結業卡片槽 nurture.graduation.card.bg 仍存在且 alpha 為 232', () => {
        const skin = readJson<{ slots: Record<string, SkinSlot> }>(SKIN_PATH);
        const graduation = skin.slots['nurture.graduation.card.bg'];
        assert.isTrue(graduation !== undefined, '缺少 nurture.graduation.card.bg 槽');
        assert.equals(232, graduation?.alpha as number, 'graduation card alpha');
    });

    return suite;
}
