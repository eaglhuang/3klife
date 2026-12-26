/**
 * BattlePopupMaterial.test.ts — 彈窗換材質：節點對得到版面、套底板不會關掉沒字的子節點、「更多」整頁字色與底板。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PRISONER_PLATES, QUICK_SORTIE_PLATES, SCOUT_PLATES, type PopupPlate } from '../assets/scripts/ui/core/BattlePopupMaterialPlan';
import { materialForScreenHost } from '../assets/scripts/ui/core/MaterialPlateLogic';
import { moreMenuScreen } from '../assets/scripts/ui/coreux/MoreMenuLayout';
import { moreMenuPlates, porcelainMoreMenu } from '../assets/scripts/ui/coreux/MoreMenuSkin';
import type { MoreMenuView } from '../assets/scripts/ui/coreux/MoreMenuModel';
import { moreMenuText } from '../assets/scripts/ui/coreux/MoreMenuText';

interface LayoutNode { type: string; name: string; id?: string; children?: LayoutNode[] }

function layoutRoot(file: string): LayoutNode {
    const raw: { root: LayoutNode } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/ui-spec/layouts', `${file}.json`), 'utf8'));
    return raw.root;
}

function findWithParent(node: LayoutNode, id: string): [LayoutNode, LayoutNode | null] | null {
    if (node.id === id) return [node, null];
    for (const child of node.children ?? []) {
        const hit = findWithParent(child, id);
        if (hit) return [hit[0], hit[1] ?? node];
    }
    return null;
}

const hasLabel = (node: LayoutNode): boolean => node.type === 'label' || (node.children ?? []).some(hasLabel);

export function createBattlePopupMaterialSuite(): TestSuite {
    const suite = new TestSuite('BattlePopupMaterial（彈窗材質）');
    const cases: [string, readonly PopupPlate[]][] = [
        ['quick-sortie-main', QUICK_SORTIE_PLATES], ['scout-panel-main', SCOUT_PLATES], ['prisoner-disposal-main', PRISONER_PLATES],
    ];

    for (const [file, plates] of cases) {
        for (const name of [file, `${file}.portrait`]) {
            suite.test(`${name}：節點都找得到，套底板不會關掉沒字的子節點`, () => {
                const root = layoutRoot(name);
                for (const plate of plates) {
                    const hit = findWithParent(root, plate.id);
                    assert.isTrue(!!hit, `找不到 ${plate.id}`);
                    const target = plate.parent ? hit![1]! : hit![0];
                    const lost = (target.children ?? []).filter((c) => !hasLabel(c) && !plate.keep?.includes(c.name));
                    assert.equals('', lost.map((c) => c.name).join(','), `${plate.id} 會被關掉`);
                }
            });
        }
    }

    suite.test('三個戰鬥彈窗宿主用金鈦', () => {
        for (const host of ['QuickSortieHost', 'ScoutPanelHost', 'PrisonerPopupHost']) assert.equals('titan', materialForScreenHost(host));
    });

    suite.test('「更多」：位置不變、字改深色、標題分組與按鈕都有白瓷底', () => {
        const view: MoreMenuView = { resources: '銀兩 1', groups: [{ title: '內政', items: [{ id: 'domestic', title: '內政', sub: '有事要處理', dot: true, locked: false }] }, { title: '其他', items: [{ id: 'settings', title: '設定', sub: '', dot: false, locked: true }] }] };
        for (const [w, h] of [[1920, 1080], [1080, 1920]]) {
            const screen = moreMenuScreen(w, h, view, moreMenuText());
            const items = porcelainMoreMenu(screen.frame, screen.items);
            screen.items.forEach((item, i) => assert.equals(`${item.x},${item.y},${item.w},${item.h}`, `${items[i].x},${items[i].y},${items[i].w},${items[i].h}`));
            assert.equals(screen.items.length + 1, items.length, '補一個返回箭頭');
            const plates = moreMenuPlates(items);
            assert.equals(1, plates.filter((p) => p.kind === 'plate').length);
            assert.equals(2, plates.filter((p) => p.kind === 'panel').length);
            assert.equals(3, plates.filter((p) => p.kind === 'sub').length);
            assert.equals(1, plates.filter((p) => p.disabled).length);
            assert.equals(1, items.filter((i) => i.k === 'text' && !i.tint).length, '只有紅色新標籤的字不改');
        }
    });

    return suite;
}
