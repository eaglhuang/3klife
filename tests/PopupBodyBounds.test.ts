/**
 * PopupBodyBounds.test.ts — 彈窗內容不可超出 popup.contentSize()（uiPlace 是中心定位）。
 * 涵蓋 dc-34 點名面板、dc-38 民心警告、dc-40 盟友來書兩窗；直式與橫式手機各一組。
 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { openSortieNamePick } from '../assets/scripts/ui/components/SortieNamePickPanel';
import { openMoraleWarning } from '../assets/scripts/ui/coreux/MoraleWarning';
import { openAllyCall, resetAllyCall } from '../assets/scripts/ui/coreux/AllyCallPopup';

const SIZES: readonly (readonly [number, number])[] = [[390, 844], [844, 390]];

const find = (root: Node, name: string): Node | null => {
    if (root.name === name) return root;
    for (const c of root.children) { const hit = find(c, name); if (hit) return hit; }
    return null;
};

/** 內容區底下每個有大小的節點，整個方框都要在內容區裡；回傳量到幾個 */
function checkInside(popupRoot: Node, label: string): number {
    const content = find(popupRoot, 'Content')!;
    const box = content.getComponent(UITransform)!;
    let measured = 0;
    const walk = (node: Node, ox: number, oy: number): void => {
        for (const c of node.children) {
            const x = ox + (c.position?.x ?? 0);
            const y = oy + (c.position?.y ?? 0);
            const t = c.getComponent(UITransform);
            if (c.active !== false && t && t.width > 0 && t.height > 0) {
                measured++;
                const inside = Math.abs(x) + t.width / 2 <= box.width / 2 + 0.5 && Math.abs(y) + t.height / 2 <= box.height / 2 + 0.5;
                assert.isTrue(inside, `${label} ${c.name} 超出內容區（中心 ${Math.round(x)},${Math.round(y)} 大小 ${Math.round(t.width)}x${Math.round(t.height)}／內容 ${Math.round(box.width)}x${Math.round(box.height)}）`);
            }
            // UiButton 裡面的東西跟著按鈕本身走，量到按鈕即可
            if (!c.name.startsWith('UiButton:')) walk(c, x, y);
        }
    };
    walk(content, 0, 0);
    return measured;
}

function host(w: number, h: number): Node {
    const node = new Node('Host');
    node.addComponent(UITransform).setContentSize(w, h);
    return node;
}
const tap = (node: Node): void => { node.emit(Node.EventType.TOUCH_START); node.emit(Node.EventType.TOUCH_END); };

export function createPopupBodyBoundsSuite(): TestSuite {
    const suite = new TestSuite('PopupBodyBounds 彈窗內文不出框');

    suite.test('出征點名面板（含翻頁）', () => withNodes(() => {
        const list = Array.from({ length: 41 }, (_, i) => ({ id: i ? `g${i}` : null, name: i ? `武將${i}` : '' }));
        for (const [w, h] of SIZES) {
            const panel = openSortieNamePick(host(w, h), {
                title: { literal: '換參謀官' }, slot: 1, actions: { candidatesOf: () => list, onChoose: () => undefined } as never,
                currentId: () => null, notice: () => '這位現在不能出戰', onChosen: () => undefined, onClose: () => undefined,
            });
            assert.isTrue(checkInside(panel.node, `點名面板 ${w}x${h}`) > 2);
            panel.close();
        }
    }));

    suite.test('民心警告', () => withNodes(() => {
        for (const [w, h] of SIZES) {
            const parent = host(w, h);
            openMoraleWarning(parent, { level: 'warn', morale: 45, streak: 2, seasonsLeft: 1, threshold: 60, demo: true });
            const popup = parent.children[parent.children.length - 1];
            assert.isTrue(checkInside(popup, `民心警告 ${w}x${h}`) >= 1);
            popup.destroy();
        }
    }));

    suite.test('盟友來書與結果窗；出兵、調停帶到現成頁面', () => withNodes(() => {
        for (const [w, h] of SIZES) {
            for (const [choice, expected] of [['march', 'campaign:wu'], ['mediate', 'diplomacy:wu'], ['refuse', '']] as const) {
                resetAllyCall();
                const parent = host(w, h);
                const went: string[] = [];
                openAllyCall(parent, { allyId: 'shu', enemyId: 'wu', allyRelation: 20, enemyRelation: 20, sample: true }, (id) => id, undefined, (page, id) => went.push(`${page}:${id}`));
                const ask = parent.children[parent.children.length - 1];
                assert.isTrue(checkInside(ask, `盟友來書 ${w}x${h}`) >= 1);
                tap(find(ask, `UiButton:ally_call.${choice}`)!);
                const result = parent.children[parent.children.length - 1];
                assert.isTrue(checkInside(result, `結果窗 ${w}x${h}`) >= 1);
                tap(find(result, choice === 'refuse' ? 'UiButton:ally_call.ok' : 'UiButton:ally_call.go')!);
                assert.equals(expected, went.join());
            }
        }
        resetAllyCall();
    }));

    return suite;
}
