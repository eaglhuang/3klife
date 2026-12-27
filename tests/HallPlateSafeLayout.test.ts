// @spec-source → 1227-c 橫拿實拍：底板被版面當成一格，字往右跑
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { guardPlateLayout, isPlateDecor, relayoutIgnoringPlates } from '../assets/scripts/ui/core/PlateSafeLayout';
import { readingViewHeight } from '../assets/scripts/ui/reading/ReadingPageModel';

interface Item { name: string; active: boolean; width: number; x: number }

/** 最小的橫向版面（照引擎：啟用中的子節點都占一格），x 是左緣 */
function horizontal(spacing: number, items: Item[]) {
    return {
        enabled: true,
        node: { children: items },
        updateLayout(force?: boolean): void {
            if (!this.enabled && !force) return; // 停用後引擎收不到髒標記
            let x = 0;
            for (const item of items) if (item.active) { item.x = x; x += item.width + spacing; }
        },
    };
}
const item = (name: string, width: number): Item => ({ name, width, active: true, x: 0 });
const run = (layout: ReturnType<typeof horizontal>): void => relayoutIgnoringPlates(layout as unknown as Parameters<typeof relayoutIgnoringPlates>[0]);
const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

export function createHallPlateSafeLayoutSuite(): TestSuite {
    const suite = new TestSuite('HallPlateSafeLayout（底板不占版面）');

    suite.test('實測三處：推進一季、名牌、資源列的字不被底板推走，排完版面停用、底板還在', () => {
        for (const [plate, width, spacing, broken, first, at] of [
            ['MaterialPlate', 174.8, 0, 174.8, 'span_5', 0], ['MaterialBoard', 100, 14, 150, 'div_5', 36], ['LobbyHallScreen_div_11_PlateRow', 1031, 0, 1494, 'div_8', 463],
        ] as const) {
            const lead = at ? [item('lead', at - spacing)] : [];
            const make = () => [item(plate, plate.endsWith('PlateRow') ? broken - at - spacing : width), ...lead.map((l) => ({ ...l })), item(first, 200)];
            const raw = horizontal(spacing, make());
            raw.updateLayout();
            assert.isTrue(Math.abs(raw.node.children[raw.node.children.length - 1].x - broken) < 0.01, `${first} 沒用共用函式時被推到 ${broken}`);
            const safe = horizontal(spacing, make());
            run(safe);
            assert.isTrue(Math.abs(safe.node.children[safe.node.children.length - 1].x - at) < 0.01, `${first} 應在 ${at}`);
            safe.node.children[safe.node.children.length - 1].x = -1;
            run(safe);
            assert.isTrue(Math.abs(safe.node.children[safe.node.children.length - 1].x - at) < 0.01, `${first} 停用後再排仍要生效`);
            assert.isFalse(safe.enabled);
            assert.isTrue(safe.node.children[0].active);
        }
    });

    suite.test('尺寸改變時的自製重排（UIPreviewLayoutBuilder）也不把底板算一格', () => {
        for (const name of ['MaterialPlate', 'MaterialBoard', 'LobbyHallScreen_div_11_PlateRow', 'x_baseSkin']) assert.isTrue(isPlateDecor(name), name);
        assert.isFalse(isPlateDecor('LobbyHallScreen_span_5'));
        assert.contains(read('assets/scripts/ui/core/UIPreviewLayoutBuilder.ts'), "child.name.startsWith('skinLayer_') || isPlateDecor(child.name)) return false;");
    });

    suite.test('元件自己守住：直接 updateLayout、重新啟用、底板重建都不占格', () => {
        // 照公開版引擎：_childrenDirty 時才用 _checkUsefulObj 重收啟用中的子節點
        const children = [item('MaterialPlate', 174.8), item('span_5', 80)];
        const layout = {
            enabled: true, _childrenDirty: false, _layoutDirty: false, _usefulLayoutObj: [] as { node: Item }[],
            node: { children },
            _checkUsefulObj(): void { this._usefulLayoutObj.length = 0; for (const node of this.node.children) if (node.active) this._usefulLayoutObj.push({ node }); },
            updateLayout(): void {
                if (this._childrenDirty) { this._checkUsefulObj(); this._childrenDirty = false; }
                let x = 0;
                for (const t of this._usefulLayoutObj) { t.node.x = x; x += t.node.width; }
            },
        };
        const guard = () => guardPlateLayout(layout as unknown as Parameters<typeof guardPlateLayout>[0]);
        assert.isTrue(guard());
        const wrapped = layout._checkUsefulObj;
        assert.isTrue(guard());
        assert.isTrue(wrapped === layout._checkUsefulObj, '同一版面只包一次');
        layout.updateLayout();
        assert.equals(0, children[1].x);
        children[0] = item('MaterialPlate', 174.8);
        layout.enabled = false; layout.enabled = true; layout._childrenDirty = true;
        children[1].x = -1;
        layout.updateLayout();
        assert.equals(0, children[1].x);
        run(layout as unknown as ReturnType<typeof horizontal>);
        assert.isTrue(layout.enabled, '守得住就不停用版面');
    });

    suite.test('凍結的頂列連續重排 5 次，資源列右緣不變', () => {
        const children = [item('MaterialPlate', 1031), item('div_4', 640), item('div_11', 1020)];
        children[2].x = 844;
        const layout = { ...horizontal(0, children), enabled: false, node: { children, __ucufLayoutFrozen: true } };
        const right = (): number => children[2].x + children[2].width;
        const before = right();
        for (let i = 0; i < 5; i++) run(layout as unknown as ReturnType<typeof horizontal>);
        assert.equals(before, right());
    });

    suite.test('日報欄位只露出整列，名稱不切半', () => {
        assert.equals(200, readingViewHeight([100, 100, 100], 250));
        assert.equals(250, readingViewHeight([100, 100], 250));
        assert.equals(80, readingViewHeight([100], 80));
        assert.contains(read('assets/scripts/ui/reading/ReadingPage.ts'), 'readingViewHeight(column.rows');
    });

    suite.test('沒有底板的版面照舊，不停用', () => {
        const plain = horizontal(0, [item('a', 10), item('b', 10)]);
        run(plain);
        assert.equals(10, plain.node.children[1].x);
        assert.isTrue(plain.enabled);
    });

    suite.test('大廳橫拿字級走共用函式；資源列底板掛上前父版面先停用；舊季度卡已移除', () => {
        const binder = read('assets/scripts/ui/core/LobbyHallScreenBinder.ts');
        assert.isFalse(binder.includes('.updateLayout()'));
        assert.contains(read('assets/scripts/ui/components/PlateRow.ts'), 'host.enabled = false;');
        assert.isFalse(read('assets/scripts/ui/scenes/LobbyScene.ts').includes('SeasonHudHost'));
        assert.isFalse(fs.existsSync(path.join(__dirname, '..', 'assets/resources/ui-spec/screens/lobby-season-hud-screen.json')));
    });

    return suite;
}
