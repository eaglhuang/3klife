import { buildLineageFamilyArtViewModel, FAMILY_ART_KEY_PREFIX, type LineageFamilyArtViewModel } from '../assets/scripts/core/systems/LineageFamilyArtViewModel';
import { recordBirthFamilyArt, activateFamilyArt } from '../assets/scripts/core/systems/LineageFamilyArtRecord';
import fragment from '../assets/resources/i18n-fragments/lineage-family-art.json';
import { TestSuite, assert } from './TestRunner';

export function createLineageFamilyArtViewModelSuite(): TestSuite {
const suite = new TestSuite('LineageFamilyArtViewModel');

/** 參數順序：先實際值、後期望值（比 assert.equals 易讀）。 */
const expectEq = <T,>(actual: T, expected: T, msg?: string): void => assert.equals(expected, actual, msg);

const names = { zhao_yun: '趙雲', zhuge: '諸葛亮', child_a: '趙統', child_b: '趙廣' };
const artNames = { art_spear: '龍膽槍法' };
const descendants = [
    { childId: 'child_a', name: '趙統' },
    { childId: 'child_b', name: '趙廣' },
];

/** 建一份存檔：child_a 已覺醒（父母皆持有），child_b 有紀錄但未生效。 */
function sliceWithRecords(): unknown {
    let slice = recordBirthFamilyArt(undefined, {
        childId: 'child_a',
        year: 205,
        grant: { artId: 'art_spear', tier: 1, fromParentIds: ['zhao_yun', 'zhuge'] },
    });
    slice = activateFamilyArt(slice, 'child_a');
    slice = recordBirthFamilyArt(slice, {
        childId: 'child_b',
        year: 210,
        grant: { artId: 'art_spear', tier: 1, fromParentIds: ['zhao_yun'] },
    });
    return slice;
}

function rowOf(vm: LineageFamilyArtViewModel, childId: string) {
    const row = vm.rows.find((r) => r.childId === childId);
    assert.isTrue(row !== undefined, `應有 ${childId} 的列`);
    return row!;
}

suite.test('無後代：顯示空狀態文字，沒有列', () => {
    const vm = buildLineageFamilyArtViewModel({ descendants: [], slice: undefined });
    expectEq(vm.rows.length, 0);
    expectEq(vm.emptyText?.key, `${FAMILY_ART_KEY_PREFIX}.empty`);
    expectEq(vm.title.key, `${FAMILY_ART_KEY_PREFIX}.title`);
});

suite.test('沒有任何紀錄（舊存檔或 slice 缺失）：每位後代都是尚未覺醒，不拋錯', () => {
    const vm = buildLineageFamilyArtViewModel({ descendants, slice: undefined, personNames: names });
    expectEq(vm.emptyText, null);
    expectEq(vm.rows.length, 2);
    for (const row of vm.rows) {
        expectEq(row.awakened, false);
        expectEq(row.status.key, `${FAMILY_ART_KEY_PREFIX}.pending`);
        expectEq(row.artName, null);
        expectEq(row.sources.length, 0);
        expectEq(row.awakenTurn.key, `${FAMILY_ART_KEY_PREFIX}.turn_none`);
    }
});

suite.test('已覺醒：顯示來源祖先名、奧義名與覺醒回合', () => {
    const vm = buildLineageFamilyArtViewModel({
        descendants,
        slice: sliceWithRecords(),
        personNames: names,
        artNames,
        awakenYearByChildId: { child_a: 206 },
    });
    const row = rowOf(vm, 'child_a');
    expectEq(row.awakened, true);
    expectEq(row.status.key, `${FAMILY_ART_KEY_PREFIX}.awakened`);
    expectEq(row.artName?.params?.name, '龍膽槍法');
    expectEq(row.sources.map((s) => s.name).join(','), '趙雲,諸葛亮');
    expectEq(row.sourceText.params?.names, '趙雲、諸葛亮');
    expectEq(row.awakenTurn.key, `${FAMILY_ART_KEY_PREFIX}.turn`);
    expectEq(row.awakenTurn.params?.year, 206);
});

suite.test('已覺醒但缺覺醒回合：標示未記錄，不拿出生年冒充', () => {
    const vm = buildLineageFamilyArtViewModel({ descendants, slice: sliceWithRecords(), personNames: names, artNames });
    const row = rowOf(vm, 'child_a');
    expectEq(row.awakened, true);
    expectEq(row.awakenTurn.key, `${FAMILY_ART_KEY_PREFIX}.turn_unrecorded`);
});

suite.test('有紀錄但尚未開蒙生效：仍是尚未覺醒，來源照列', () => {
    const vm = buildLineageFamilyArtViewModel({
        descendants,
        slice: sliceWithRecords(),
        personNames: names,
        artNames,
        awakenYearByChildId: { child_b: 211 },
    });
    const row = rowOf(vm, 'child_b');
    expectEq(row.awakened, false);
    expectEq(row.status.key, `${FAMILY_ART_KEY_PREFIX}.pending`);
    expectEq(row.sources.length, 1);
    expectEq(row.sourceText.params?.names, '趙雲');
    expectEq(row.awakenTurn.key, `${FAMILY_ART_KEY_PREFIX}.turn_none`);
});

suite.test('查不到人名或奧義名時退回 id／未知奧義，不丟錯', () => {
    const vm = buildLineageFamilyArtViewModel({ descendants, slice: sliceWithRecords() });
    const row = rowOf(vm, 'child_a');
    expectEq(row.sources.map((s) => s.name).join(','), 'zhao_yun,zhuge');
    expectEq(row.artName?.key, `${FAMILY_ART_KEY_PREFIX}.art_unknown`);
});

suite.test('每位後代的列只來自自己的紀錄（不會串到別人）', () => {
    const vm = buildLineageFamilyArtViewModel({ descendants, slice: sliceWithRecords(), personNames: names, artNames });
    expectEq(vm.rows.length, descendants.length);
    expectEq(rowOf(vm, 'child_a').awakened, true);
    expectEq(rowOf(vm, 'child_b').awakened, false);
});

suite.test('所有輸出的 i18n 鍵在四語系字串檔都有定義（新前綴 ui.lineage.family_art.*）', () => {
    const vm = buildLineageFamilyArtViewModel({
        descendants,
        slice: sliceWithRecords(),
        personNames: names,
        artNames,
        awakenYearByChildId: { child_a: 206 },
    });
    const empty = buildLineageFamilyArtViewModel({ descendants: [], slice: undefined });
    const keys = new Set<string>([vm.title.key, empty.emptyText!.key]);
    for (const row of [...vm.rows, ...buildLineageFamilyArtViewModel({ descendants, slice: undefined }).rows]) {
        keys.add(row.status.key);
        keys.add(row.sourceText.key);
        keys.add(row.awakenTurn.key);
        if (row.artName) keys.add(row.artName.key);
    }
    const locales = fragment as unknown as Record<string, Record<string, string>>;
    for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
        for (const key of keys) {
            assert.isTrue(key.startsWith(FAMILY_ART_KEY_PREFIX), `鍵前綴錯誤：${key}`);
            assert.isTrue(typeof locales[locale]?.[key] === 'string', `${locale} 缺少鍵：${key}`);
        }
    }
});

return suite;
}
