// 看其他道場的館主頭像（1227-b）：名字查得到武將 id，頭像走共用讀取器
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

export function createDojoRowHeadSuite(): TestSuite {
    const suite = new TestSuite('DojoRowHead');
    const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

    suite.test('假資料裡的道場主只有司馬徽不在武將索引（他用寫名字的暫代像）', () => {
        const owners = [...read('assets/scripts/core/api/dojo/LocalFakeDojoTable.ts').matchAll(/ownerName: '([^']+)'/g)].map((m) => m[1]);
        const index = JSON.parse(read('assets/resources/data/generals-index.json')) as unknown;
        const rows = (Array.isArray(index) ? index : (index as { data: unknown[] }).data) as Array<{ name?: string }>;
        const names = new Set(rows.map((r) => r.name));
        assert.isTrue(owners.length > 0);
        assert.equals('司馬徽', owners.filter((name) => !names.has(name)).join());
    });

    suite.test('道場列頭像走共用讀取器，不自己組圖路徑', () => {
        const view = read('assets/scripts/ui/components/lineage/LineagePagesView.ts');
        assert.isTrue(view.includes('generalIdByName(ownerName)') && view.includes('addComponent(GeneralArtView)'));
        assert.isFalse(view.includes('qHeadPath('));
    });

    return suite;
}
