/**
 * LifeGeneralRelation.test.ts — 武將關係分頁：資料整理與 2048 圖的空／滿、直橫屏版面（PM 12/17）
 */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import { generalRelationRows } from '../assets/scripts/ui/life/LifeGeneralRelation';
import { generalRelationScreen, type GeneralRelationView } from '../assets/scripts/ui/coreux/GeneralRelationLayout';
import type { DynamicRelation } from '../assets/scripts/core/systems/KinRelation';

const deps = {
    nameOf: (uid: string) => `名${uid}`,
    labelOf: (t: string) => `關係${t}`,
    format: (label: string, n: number) => `${label} · ${n}`,
};

function rel(a: string, b: string, type: string, intimacy: number): DynamicRelation {
    return { uidA: a, uidB: b, type, intimacy, createdSeason: 1, decayRate: 1 } as unknown as DynamicRelation;
}

function viewOf(n: number): GeneralRelationView {
    const rows = Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: `武將${i}`, relation: '義結金蘭 · 80' }));
    return { title: '趙雲', sub: `關係 ${n} 位`, rows, empty: '尚未結識任何武將', more: (k) => `還有 ${k} 位`, backLabel: '返回' };
}

export function createLifeGeneralRelationSuite(): TestSuite {
    const suite = new TestSuite('LifeGeneralRelation（武將關係分頁資料與版面）');
    suite.test('只取與自己有關的關係，對方 id 與名字、親密度正確', () => {
        const rows = generalRelationRows([rel('me', 'a', 'sworn', 80), rel('b', 'c', 'rival', 10), rel('b', 'me', 'friend', 33.4)], 'me', deps);
        assert.equals(rows.length, 2, '只留與我有關的兩筆');
        assert.equals(rows[0].id, 'a', '對方 a');
        assert.equals(rows[0].name, '名a', '名字');
        assert.equals(rows[1].id, 'b', '反向也認得對方');
        assert.equals(rows[1].relation, '關係friend · 33', '四捨五入的親密度');
    });
    suite.test('沒有關係時列為空', () => {
        assert.equals(generalRelationRows([], 'me', deps).length, 0, '空');
    });
    suite.test('空與滿狀態、直橫屏皆無出界、重疊、太小', () => {
        for (const n of [0, 1, 2, 4, 9]) {
            for (const s of UX_TEST_SIZES) {
                const { frame, items } = generalRelationScreen(s.w, s.h, viewOf(n), s.insets);
                const errors = checkUxScreen(s, frame, items);
                assert.equals(errors.length, 0, `n=${n} ${errors.slice(0, 2).join(' | ')}`);
            }
        }
    });
    suite.test('橫屏兩人以上排兩欄；直屏一欄', () => {
        const land = generalRelationScreen(1920, 1080, viewOf(4)).items.filter((d) => d.k === 'box' && d.style === 'row');
        const xs = new Set(land.map((d) => Math.round(d.x)));
        assert.equals(xs.size, 2, '橫屏兩欄');
        const port = generalRelationScreen(390, 844, viewOf(4)).items.filter((d) => d.k === 'box' && d.style === 'row');
        assert.equals(new Set(port.map((d) => Math.round(d.x))).size, 1, '直屏一欄');
    });
    return suite;
}
