import { TestSuite, assert } from './TestRunner';
import {
    buildLineageHouseViewModel, lineageHouseInputForGeneral,
} from '../assets/scripts/core/systems/LineageHouseModel';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import { ACADEMY_GRADUATION_TITLE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyGraduationTitle';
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

    suite.test('本人卡帶結業稱號時畫在 summary；沒有稱號時 summary 為空', () => {
        const vm = buildLineageHouseViewModel({ self: { id: 'self', name: '甲' } });
        const withTitle = buildHousePageLayout(vm, 0, 0, 'ui.academy.gradTitle.yingchuan.S');
        const self = withTitle.cards.find((c) => c.nodeName === 'Self');
        assert.equals('ui.academy.gradTitle.yingchuan.S', self?.summary?.key ?? '');
        assert.equals('lineage.house.role.self', self?.title?.key ?? '');
        const without = buildHousePageLayout(vm, 0, 0).cards.find((c) => c.nodeName === 'Self');
        assert.isTrue(without?.summary === null);
    });

    suite.test('每個學府結業稱號的 nameKey 在四語系都有譯文，en 不含中文', () => {
        const locales: Array<{ name: string; table: Record<string, string> }> = [
            { name: 'zh-TW', table: zhTW as Record<string, string> },
            { name: 'zh-CN', table: zhCN as Record<string, string> },
            { name: 'en', table: en as Record<string, string> },
            { name: 'ja', table: ja as Record<string, string> },
        ];
        for (const entry of ACADEMY_GRADUATION_TITLE_CONFIG.titles) {
            for (const locale of locales) {
                const text = locale.table[entry.nameKey];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${locale.name} 缺 ${entry.nameKey}`);
            }
            assert.isTrue(!/[一-鿿]/.test(en[entry.nameKey as keyof typeof en] as string), `en 含中文 ${entry.nameKey}`);
        }
    });

    suite.test('本人卡帶師恩行時畫在 gratitude；沒有師恩時為 null，其他卡都是 null', () => {
        const vm = buildLineageHouseViewModel({ self: { id: 'self', name: '甲' } });
        const gratitude = { key: 'ui.academy.gratitude.teacherLine', params: { name: '荀彧', bond: 85 } };
        const withLine = buildHousePageLayout(vm, 0, 0, null, gratitude);
        const self = withLine.cards.find((c) => c.nodeName === 'Self');
        assert.equals('ui.academy.gratitude.teacherLine', self?.gratitude?.key ?? '');
        assert.equals('85', String(self?.gratitude?.params?.bond ?? ''));
        assert.isTrue(withLine.cards.filter((c) => c.nodeName !== 'Self').every((c) => c.gratitude === null));
        const without = buildHousePageLayout(vm, 0, 0).cards.find((c) => c.nodeName === 'Self');
        assert.isTrue(without?.gratitude === null);
    });

    suite.test('師恩行鍵在四語系都有譯文，參數佔位符保留，en 不含中文', () => {
        const key = 'ui.academy.gratitude.teacherLine';
        const locales: Array<{ name: string; table: Record<string, string> }> = [
            { name: 'zh-TW', table: zhTW as Record<string, string> },
            { name: 'zh-CN', table: zhCN as Record<string, string> },
            { name: 'en', table: en as Record<string, string> },
            { name: 'ja', table: ja as Record<string, string> },
        ];
        for (const locale of locales) {
            const text = locale.table[key];
            assert.isTrue(typeof text === 'string' && text.length > 0, `${locale.name} 缺 ${key}`);
            assert.isTrue(text.includes('{name}') && text.includes('{bond}'), `${locale.name} 佔位符不全`);
        }
        assert.isTrue(!/[一-鿿]/.test(en[key as keyof typeof en] as string), 'en 含中文');
    });

    return suite;
}
