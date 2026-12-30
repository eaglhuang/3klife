/**
 * LineageAcademyWire.test.ts — 學府結業資料接進道場抽因子（PROG-2-11507 接線，headless）
 *
 * 有學府結業資料：師恩加成疊到進池機率、3 星以上藍／紅結業因子併入候選池。
 * 沒有學府結業資料（舊存檔）：輸出與亂數消耗與原本完全相同。
 */
import { TestSuite, assert } from './TestRunner';
import { inheritFactors, AncestorFactorSource } from '../assets/scripts/core/systems/FactorInheritance';
import { buildLineageAcademyInput } from '../assets/scripts/core/systems/LineageAcademyBridge';

function sequence(values: number[]): () => number {
    const queue = [...values];
    return () => (queue.length > 0 ? queue.shift()! : 0.99);
}

/** 二代來源（池機率 0.5）含一個藍因子 */
function secondGenSource(): AncestorFactorSource {
    return {
        uid: 'anc-1',
        generation: 2,
        factorIds: ['f_blue'],
        genes: [{ id: 'f_blue', type: 'blue', displayName: '藍', isLocked: false } as never],
    };
}

const SETTLE = {
    mentor: { state: { level: 2, bonusPct: 4 } },
    general: {
        id: 'grad-1',
        academyGraduationFactors: [
            { color: 'blue', key: 'f_academy_blue', stars: 4 },
            { color: 'red', key: 'f_academy_red', stars: 3 },
            { color: 'blue', key: 'f_low', stars: 2 },
            { color: 'green', key: 'f_green', stars: 5 },
        ],
    },
};

export function createLineageAcademyWireSuite(): TestSuite {
    const suite = new TestSuite('LineageAcademyWire (學府結業接進道場抽因子)');

    suite.test('沒有學府資料：結果與不傳時完全相同（舊存檔不變）', () => {
        const base = inheritFactors([secondGenSource()], { random: sequence([0.3, 0.0]) });
        const withEmpty = inheritFactors([secondGenSource()], { random: sequence([0.3, 0.0]), academyInput: buildLineageAcademyInput(undefined) });
        const withNull = inheritFactors([secondGenSource()], { random: sequence([0.3, 0.0]), academyInput: null });
        assert.equals(JSON.stringify(base), JSON.stringify(withEmpty));
        assert.equals(JSON.stringify(base), JSON.stringify(withNull));
    });

    suite.test('沒有學府資料：亂數 0.52 在二代進池 0.5 之外，抽不到', () => {
        const r = inheritFactors([secondGenSource()], { random: sequence([0.52, 0.0]) });
        assert.equals(0, r.length);
    });

    suite.test('師恩 +0.04：同一個亂數 0.52 變成抽得到（0.5 + 0.04 = 0.54）', () => {
        const input = buildLineageAcademyInput({ mentor: { state: { level: 2, bonusPct: 4 } } });
        const r = inheritFactors([secondGenSource()], { random: sequence([0.52, 0.0]), academyInput: input });
        assert.equals(1, r.length);
        assert.equals('f_blue', r[0].id);
    });

    suite.test('師恩加成封頂 0.06：亂數 0.57 仍抽不到', () => {
        const input = buildLineageAcademyInput({ mentor: { state: { level: 9, bonusPct: 50 } } });
        const r = inheritFactors([secondGenSource()], { random: sequence([0.57, 0.0]), academyInput: input });
        assert.equals(0, r.length);
    });

    suite.test('結業 3 星以上藍／紅因子併入候選池，2 星與綠色不進', () => {
        const input = buildLineageAcademyInput(SETTLE);
        const r = inheritFactors([], { random: sequence([]), academyInput: input });
        const ids = r.map((f) => f.id).sort();
        assert.equals(JSON.stringify(['f_academy_blue', 'f_academy_red']), JSON.stringify(ids));
        const blue = r.find((f) => f.id === 'f_academy_blue')!;
        assert.equals(4, blue.level);
        assert.equals('blue', blue.color);
        assert.equals('grad-1', blue.sourceUids[0]);
    });

    suite.test('結業因子與祖先同名時取較高星，來源合併', () => {
        const src = secondGenSource();
        const input = buildLineageAcademyInput({
            general: { id: 'grad-1', academyGraduationFactors: [{ color: 'blue', key: 'f_blue', stars: 5 }] },
        });
        const r = inheritFactors([src], { random: sequence([0.1, 0.0]), academyInput: input });
        assert.equals(1, r.length);
        assert.equals(5, r[0].level);
        assert.equals(2, r[0].sourceUids.length);
    });

    suite.test('結業因子被 enabledColors 關掉的顏色不進池，且不超過 maxFactors', () => {
        const input = buildLineageAcademyInput(SETTLE);
        const onlyRed = inheritFactors([], { random: sequence([]), academyInput: input, enabledColors: ['red'] });
        assert.equals(1, onlyRed.length);
        assert.equals('f_academy_red', onlyRed[0].id);
        const capped = inheritFactors([], { random: sequence([]), academyInput: input, maxFactors: 1 });
        assert.equals(1, capped.length);
        assert.equals('f_academy_blue', capped[0].id);
    });

    return suite;
}
