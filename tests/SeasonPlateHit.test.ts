import * as fs from 'fs';
import * as path from 'path';
import { TestSuite } from './TestRunner';
import { seasonPlateHitSize } from '../assets/scripts/ui/core/SeasonPlateHit';

const root = path.resolve(__dirname, '..');
type Spec = { name?: string; width?: number; height?: number; widget?: { top?: number }; children?: Spec[] };

function find(node: Spec, name: string): Spec | null {
    if (node.name === name) return node;
    for (const child of node.children ?? []) { const hit = find(child, name); if (hit) return hit; }
    return null;
}

export function createSeasonPlateHitSuite(): TestSuite {
    const suite = new TestSuite('季節牌點擊區');
    for (const [file, cssPerUnit] of [['lobby-hall-screen.layout', 375 / 1080], ['lobby-hall-screen.layout.portrait', 375 / 1080]] as const) {
        suite.test(`${file}：至少 44×44 css，且不壓到下面的資源列`, () => {
            const spec = JSON.parse(fs.readFileSync(path.join(root, `assets/resources/ui-spec/layouts/${file}.json`), 'utf8'));
            const tree = (spec.root ?? spec) as Spec;
            const bar = find(tree, 'LobbyHallScreen_div_3')!;
            const plate = find(tree, 'LobbyHallScreen_div_8')!;
            const size = seasonPlateHitSize(plate.width!, plate.height!);
            if (size.width * cssPerUnit < 44 || size.height * cssPerUnit < 44) throw new Error(`太小：${size.width}×${size.height}`);
            const row = find(tree, 'LobbyHallScreen_div_11')!;
            // 橫屏三塊水平排開，只會往上下長；直屏資源列在第二行
            if (row.widget?.top !== undefined) {
                const bottom = (plate.widget?.top ?? 0) + plate.height! / 2 + size.height / 2;
                if (bottom > row.widget.top) throw new Error(`點擊區底 ${bottom} 壓到資源列 ${row.widget.top}`);
            } else if (size.width > plate.width!) {
                throw new Error(`點擊區變寬（${size.width} > ${plate.width}），會蓋到左右`);
            }
            const above = (bar.widget?.top ?? 0) + (plate.widget?.top ?? (bar.height! - plate.height!) / 2) + plate.height! / 2 - size.height / 2;
            if (above < -4) throw new Error(`點擊區超出畫面上緣 ${above}`);
        });
    }
    return suite;
}
