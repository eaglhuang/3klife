// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605)
/**
 * VictorySectionInset — upright victory board: every section keeps its content inside the gilt frame.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { planPortraitSections, VICTORY_PORTRAIT_ROWS as ROWS, VICTORY_SECTION_INSET as INSET } from '../assets/scripts/ui/components/VictoryResultSections';
import portrait from '../assets/resources/ui-spec/layouts/result-popup-victory.portrait.json';

interface Node { name?: string; width?: number | string; height?: number | string; layout?: Record<string, unknown>; children?: unknown[] }

function find(node: Node, name: string): Node {
    const walk = (at: Node): Node | null => {
        if (at.name === name) return at;
        for (const child of at.children ?? []) {
            const hit = walk(child as Node);
            if (hit) return hit;
        }
        return null;
    };
    const hit = walk(node);
    if (!hit) throw new Error(`missing ${name}`);
    return hit;
}

const root: Node = portrait.root;
/** Panel width in design units: 1080 minus the card margins and padding. */
const PANEL_W = 1080 - 24 * 2 - 16 * 2;

/** Victory board height for a phone, as the composite sizes it (design width 1080). */
function mainAndButtons(phone: { w: number; h: number }): { mainH: number; buttonRowH: number } {
    const card = 1080 * phone.h / phone.w - 24 * 2 - 8 * 2;
    return { mainH: card * 0.655, buttonRowH: card * 0.21 };
}

export function createVictorySectionInsetSuite(): TestSuite {
    const suite = new TestSuite('VictorySectionInset');

    suite.test('the three sections share one inset', () => {
        for (const name of ['ExpPanel', 'LootPanel', 'PrestigePanel']) {
            const layout = find(root, name).layout ?? {};
            const x = name === 'ExpPanel' ? INSET.expX : INSET.x;
            assert.equals(x, layout.paddingLeft);
            assert.equals(x, layout.paddingRight);
            assert.equals(INSET.top, layout.paddingTop);
        }
    });

    suite.test('exp and loot grids fit between the side insets', () => {
        for (const name of ['ExpRow', 'LootRow']) {
            const grid = find(root, name).layout ?? {};
            const columns = Number(grid.constraintNum);
            const used = columns * Number(grid.cellWidth) + (columns - 1) * Number(grid.spacingX);
            assert.isTrue(used <= PANEL_W - (name === 'ExpRow' ? INSET.expX : INSET.x) * 2);
        }
        const cell = find(root, 'ExpCell0');
        const content = Number(find(cell, 'ExpAvatarRing0').width) + 2 + Number(find(cell, 'ExpTextCol0').width);
        assert.isTrue(content <= Number(cell.width));
        for (const name of ['LootName0', 'LootQty0']) {
            assert.isTrue(Number(find(root, name).width) + 6 <= Number(find(root, 'LootSlot0').width));
        }
    });

    suite.test('every section is as tall as its content plus the inset, and the column adds up', () => {
        const contents = [
            { expCells: 1, lootSlots: 1, lootEmpty: false, prestigeLines: 1 },
            { expCells: 4, lootSlots: 8, lootEmpty: false, prestigeLines: 5 },
            { expCells: 0, lootSlots: 0, lootEmpty: true, prestigeLines: 0 },
        ];
        for (const phone of [{ w: 375, h: 812 }, { w: 390, h: 844 }]) {
            for (const content of contents) {
                const size = mainAndButtons(phone);
                const plan = planPortraitSections({ ...size, spacing: 10, ...content });
                const edge = INSET.top + INSET.bottom;
                if (content.expCells > 0) assert.isTrue(plan.expH >= edge + ROWS.title + plan.expRowH);
                assert.isTrue(plan.lootH >= edge + ROWS.title + plan.lootRowH);
                if (content.prestigeLines > 0) assert.isTrue(plan.prestigeH >= edge + ROWS.title + content.prestigeLines * ROWS.prestigeLine);
                const used = plan.poseH + plan.centerH + plan.prestigeH + 10 * (plan.prestigeH > 0 ? 2 : 1);
                assert.isTrue(used <= plan.mainH + 0.5);
                assert.isTrue(plan.poseH >= ROWS.poseMin);
                assert.isTrue(plan.buttonRowH >= ROWS.buttonRowMin);
            }
        }
    });

    suite.test('one general gets a large portrait with the level plate below it, many generals stay compact', () => {
        const size = mainAndButtons({ w: 375, h: 812 });
        const one = planPortraitSections({ ...size, spacing: 10, expCells: 1, lootSlots: 2, lootEmpty: false, prestigeLines: 1 });
        assert.isTrue(one.expBig);
        assert.equals(ROWS.expCellBig, one.expRowH);
        const four = planPortraitSections({ ...size, spacing: 10, expCells: 4, lootSlots: 8, lootEmpty: false, prestigeLines: 5 });
        assert.isFalse(four.expBig);
        // ring 150 raised by half the plate drop, MVP tag above and plate below stay inside the cell
        assert.isTrue(24 + 75 + 12 <= ROWS.expCellBig / 2);
        assert.isTrue(24 - 75 - (48 - 46) - 46 >= -ROWS.expCellBig / 2);
    });

    suite.test('experience portraits are drawn into their own slot, not the hero slot', () => {
        const source = readFileSync(join(__dirname, '..', 'assets/scripts/ui/components/VictoryResultComposite.ts'), 'utf8');
        assert.isTrue(source.includes("const hero = imageId === 'heroAvatar';"));
        assert.isTrue(source.includes('if (!hero) { this._fillExpAvatar(sprite, frame, name); return; }'));
        assert.isTrue(source.includes('label.string = name.slice(0, 1);'));
    });

    return suite;
}
