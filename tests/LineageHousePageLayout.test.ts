import { TestSuite, assert } from './TestRunner';
import {
    buildLineageHouseViewModel, lineageHouseInputForGeneral,
} from '../assets/scripts/core/systems/LineageHouseModel';
import { buildHousePageLayout, HOUSE_CARD_NAMES } from '../assets/scripts/ui/components/lineage/LineageHousePageLayout';
import { lineageCellCenter, lineageCellSize } from '../assets/scripts/ui/components/lineage/LineageTreeCellLayout';

const ROSTER = [
    { id: 'self', name: '甲' },
    { id: 'wife', name: '乙', gender: 'female' },
    { id: 'kid', name: '丙', fatherId: 'self', motherId: 'wife' },
    { id: 'lordSpouse', name: '丁', gender: 'female' },
    { id: 'otherKid', name: '戊' },
];

export function createLineageHousePageLayoutSuite(): TestSuite {
    const suite = new TestSuite('LineageHousePageLayout');

    suite.test('家族登記表的配偶與別人的子女不算到本人頭上；配偶由子女的另一位父母推得', () => {
        const input = lineageHouseInputForGeneral('self', ROSTER, [
            { personId: 'lordSpouse', kind: 'spouse', parentIds: [] },
            { personId: 'otherKid', kind: 'adopted', parentIds: [] },
        ]);
        assert.equals('wife', (input?.spouses ?? []).map((p) => p?.id).join(','));
        assert.equals('kid', (input?.children ?? []).map((p) => p?.id).join(','));
    });

    suite.test('登記表 parentIds 指向本人的義子要列入', () => {
        const input = lineageHouseInputForGeneral('self', ROSTER, [{ personId: 'otherKid', kind: 'adopted', parentIds: ['self'] }]);
        const kids = (input?.children ?? []).map((p) => `${p?.id}:${p?.kind}`).sort().join(',');
        assert.equals('kid:biological,otherKid:godchild', kids);
    });

    suite.test('沒有任何資料時三排都給空狀態字，沒有換批鈕', () => {
        const layout = buildHousePageLayout(buildLineageHouseViewModel({ self: { id: 'self', name: '甲' } }), 0, 0);
        const empties = layout.cards.filter((c) => c.empty).map((c) => c.summary?.key).join(',');
        assert.equals('lineage.house.parentsUnknown,lineage.house.parentsUnknown,lineage.house.spouseEmpty,lineage.house.childEmpty', empties);
        assert.equals(0, layout.pagers.length);
    });

    suite.test('超過一排分批顯示，節點名固定重用，超出頁碼繞回', () => {
        const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `${i}`, kind: 'biological' as const }));
        const vm = buildLineageHouseViewModel({ self: { id: 'self', name: '甲' }, spouses: people(5), children: people(9) });
        const layout = buildHousePageLayout(vm, 1, 3);
        assert.isTrue(layout.cards.every((c) => HOUSE_CARD_NAMES.includes(c.nodeName)));
        assert.equals('3,4', layout.cards.filter((c) => c.nodeName.startsWith('Spouse_')).map((c) => c.name).join(','));
        assert.equals('0,1,2,3', layout.cards.filter((c) => c.nodeName.startsWith('Child_')).map((c) => c.name).join(','));
        assert.equals('spouse:1/2,child:0/3', layout.pagers.map((p) => `${p.row}:${p.page}/${p.pageCount}`).join(','));
    });

    suite.test('滿版時卡片與換批鈕兩兩不重疊、不出界', () => {
        const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `${i}`, kind: 'biological' as const }));
        const vm = buildLineageHouseViewModel({ self: { id: 'self', name: '甲' }, spouses: people(4), children: people(5) });
        const layout = buildHousePageLayout(vm, 0, 0);
        for (const [w, h] of [[1200, 929], [1620, 929], [624, 400]]) {
            const size = lineageCellSize(w, h);
            const boxes = [
                ...layout.cards.map((c) => ({ ...lineageCellCenter(c.xFrac, c.yFrac, w, h), w: size.width, h: size.height })),
                ...layout.pagers.map((p) => ({ ...lineageCellCenter(p.xFrac, p.yFrac, w, h), w: size.width * 1.4, h: h * 0.07 })),
            ];
            boxes.forEach((a, i) => {
                assert.isTrue(Math.abs(a.x) + a.w / 2 <= w / 2 + 1e-6 && Math.abs(a.y) + a.h / 2 <= h / 2 + 1e-6, `出界 ${i} ${w}x${h}`);
                boxes.slice(i + 1).forEach((b, j) => {
                    assert.isTrue(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2, `重疊 ${i}/${i + j + 1} ${w}x${h}`);
                });
            });
        }
    });

    return suite;
}
