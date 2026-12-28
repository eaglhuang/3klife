/** SandtableFlag.test.ts — 沙盤插旗效果、插旗頁與教學（PROG-2-10095，?sandtableV2=1）。 */
import * as fs from 'fs';
import * as path from 'path';
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { installSandtableEffects, parseSandtableEffects, sandtableBonus, sandtableEffectTable, sandtableEntryState, sandtableYearLocked } from '../assets/scripts/core/systems/SandtableEffects';
import { sandtableTerritories } from '../assets/scripts/core/systems/SandtableTerritories';
import { openSandtableFlagPage, openSandtableGuide, sandtableEffectText, sandtableV2Enabled } from '../assets/scripts/ui/coreux/SandtableFlagPage';

const table = parseSandtableEffects(JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/sandtable-territories.json'), 'utf8')));
const find = (root: Node, name: string): Node | null => {
    if (root.name === name) return root;
    for (const c of root.children) { const hit = find(c, name); if (hit) return hit; }
    return null;
};
const tap = (root: Node, id: string): void => {
    const button = find(root, `UiButton:${id}`);
    assert.isTrue(button !== null, `找不到 ${id}`);
    button!.emit(Node.EventType.TOUCH_START);
    button!.emit(Node.EventType.TOUCH_END);
};

export function createSandtableFlagSuite(): TestSuite {
    const suite = new TestSuite('SandtableFlag (沙盤插旗好處 PROG-2-10095)');

    suite.test('開關只在預覽版；13 州都有好處；第 2 年才開', () => {
        assert.isTrue(sandtableV2Enabled(true, '?sandtableV2=1'));
        assert.isFalse(sandtableV2Enabled(false, '?sandtableV2=1'));
        assert.equals(13, sandtableTerritories().filter((x) => table.effects[x.id]).length);
        assert.isTrue(sandtableYearLocked(3, table));
        assert.isFalse(sandtableYearLocked(4, table));
        assert.isFalse(sandtableYearLocked(0, null));
    });

    suite.test('入口狀態：第 1 年鎖著不亮點；開張後有旗才亮', () => {
        assert.isTrue(sandtableEntryState(0, 3, null) === null);
        assert.equals('true,false', Object.values(sandtableEntryState(3, 3, table)!).join());
        assert.equals('false,true', Object.values(sandtableEntryState(4, 1, table)!).join());
        assert.equals('false,false', Object.values(sandtableEntryState(4, 0, table)!).join());
    });

    suite.test('好處相加、套上限、杯賽只在命中時算；沒安裝就沒效果', () => {
        const all = sandtableTerritories().map((x) => x.id);
        const full = sandtableBonus(all, table, '赤壁盃');
        assert.equals(100, full.grain_per_season);
        assert.equals(15, full.recruit_pct);
        assert.equals(8, full.fame_per_season);
        assert.equals(6, full.tournament_power_pct);
        assert.equals(0, sandtableBonus(['jing'], table, '官渡盃').tournament_power_pct);
        assert.equals(3, sandtableBonus(['jing'], table, '長坂盃').tournament_power_pct);
        installSandtableEffects(null);
        assert.equals(0, sandtableBonus(all).grain_per_season);
        assert.isTrue(sandtableEffectTable() === null);
        assert.isTrue(sandtableEffectText('jing', table).includes('每季多收 20 軍糧'));
    });

    suite.test('插旗頁：插一面就改成已生效，旗子用完其餘不能按', () => withNodes(() => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const host = new Node('Host');
            host.addComponent(UITransform).setContentSize(w, h);
            const markers: string[] = ['yu', 'yan'];
            const toasts: string[] = [];
            openSandtableFlagPage(host, {
                territories: sandtableTerritories(), table, stage: 'S1', markers: () => markers,
                nameOf: (id) => id, onPlace: (id) => { markers.push(id); return true; }, onToast: (m) => toasts.push(m),
            });
            const popup = host.children[0];
            tap(popup, 'sandflag.row.jing');
            assert.equals('yu,yan,jing', markers.join());
            assert.equals(1, toasts.length);
            tap(popup, 'sandflag.row.yi');
            assert.equals(3, markers.length);
            popup.destroy();
        }
    }));

    suite.test('教學按「知道了」後接著開插旗頁', () => withNodes(() => {
        const host = new Node('Host');
        host.addComponent(UITransform).setContentSize(390, 844);
        let done = 0;
        openSandtableGuide(host, () => { done++; });
        tap(host.children[0], 'sandflag.guide.ok');
        assert.equals(1, done);
    }));

    return suite;
}
