import { buildLineageRecordViewModel, type LineageRecordInput } from '../assets/scripts/core/systems/LineageRecordViewModel';
import { TestSuite, assert } from './TestRunner';

export function createLineageRecordViewModelSuite(): TestSuite {
const suite = new TestSuite('LineageRecordViewModel');

const mentorA = { name: '張遼', shimenName: '張氏武藝會' };
const mentorB = { name: '蔡琰', shimenName: '蔡門雅集' };

function baseInput(overrides: Partial<LineageRecordInput> = {}): LineageRecordInput {
    return {
        ritualDone: false,
        basePotential: 18,
        shimen: null,
        mentors: null,
        compat: null,
        factors: [],
        famedTalentName: null,
        familyArtName: null,
        incarnation: null,
        ...overrides,
    };
}

suite.test('儀式前顯示待傳承與基礎資質，並給拜師入口', () => {
    const vm = buildLineageRecordViewModel(baseInput());
    assert.equals(vm.pageState, 'pending');
    assert.equals(vm.rating.tier, null);
    assert.equals(vm.rating.text.key, 'lineage.rating.pending');
    assert.equals(vm.rating.text.params?.score, 18);
    assert.equals(vm.enrollAction?.key, 'lineage.action.enroll');
    assert.equals(vm.mentors.key, 'lineage.mentor.none');
    assert.equals(vm.compat.key, 'lineage.compat.none');
});

suite.test('儀式後顯示傳承評級 S/A/B/C 與分數，不再給拜師入口', () => {
    const vm = buildLineageRecordViewModel(
        baseInput({
            ritualDone: true,
            mentors: [mentorA, mentorB],
            compat: '◎',
            factors: [
                { id: 'f1', name: '武骨', stars: 5 },
                { id: 'f2', name: '才思', stars: 4 },
                { id: 'f3', name: '將略', stars: 4 },
            ],
            famedTalentName: '虎痴',
            familyArtName: '家傳槍法',
        }),
    );
    // 13 + 6（名將天賦）+ 4（家學奧義）= 23 → A
    assert.equals(vm.pageState, 'ready');
    assert.equals(vm.rating.tier, 'A');
    assert.equals(vm.rating.score, 23);
    assert.equals(vm.rating.text.key, 'lineage.rating.tier');
    assert.equals(vm.enrollAction, null);
    assert.equals(vm.mentors.key, 'lineage.mentor.pair');
    assert.equals(vm.mentors.params?.a, '張遼');
    assert.equals(vm.mentors.params?.b, '蔡琰');
    assert.equals(vm.compat.params?.symbol, '◎');
    assert.equals(vm.familyArt.key, 'lineage.familyArt.name');
    assert.equals(vm.famedTalent.params?.name, '虎痴');
});

suite.test('評級門檻：30 為 S，20 為 A，10 為 B，其餘為 C', () => {
    // 因子單格最多 5 星，以多格湊出總星數
    const rate = (total: number) => {
        const factors: { id: string; name: string; stars: number }[] = [];
        let left = total;
        while (left > 0) {
            const stars = Math.min(5, left);
            factors.push({ id: `f${factors.length}`, name: 'x', stars });
            left -= stars;
        }
        return buildLineageRecordViewModel(baseInput({ ritualDone: true, factors })).rating.tier;
    };
    assert.equals(rate(30), 'S');
    assert.equals(rate(20), 'A');
    assert.equals(rate(10), 'B');
    assert.equals(rate(9), 'C');
});

suite.test('師門名牌與門風 key 依風格產生', () => {
    const vm = buildLineageRecordViewModel(baseInput({ shimen: { name: '張氏武藝會', style: 'martial' } }));
    assert.equals(vm.shimen.name.key, 'lineage.shimen.name');
    assert.equals(vm.shimen.name.params?.name, '張氏武藝會');
    assert.equals(vm.shimen.style?.key, 'lineage.shimen.style.martial');
    const none = buildLineageRecordViewModel(baseInput());
    assert.equals(none.shimen.name.key, 'lineage.shimen.none');
    assert.equals(none.shimen.style, null);
});

suite.test('因子星數：迷霧階 1 隱藏數字，階 2 以上顯示；語彙依星數夾在 1～5', () => {
    const factors = [
        { id: 'a', name: '武骨', stars: 3 },
        { id: 'b', name: '才思', stars: 9 },
    ];
    const low = buildLineageRecordViewModel(baseInput({ factors, uiFogTier: 1 }));
    assert.equals(low.factors[0].praise.key, 'lineage.star.3');
    assert.equals(low.factors[0].starsText, null);
    assert.equals(low.factors[1].praise.key, 'lineage.star.5');

    const mid = buildLineageRecordViewModel(baseInput({ factors, uiFogTier: 2 }));
    assert.equals(mid.factors[0].starsText?.params?.n, 3);
    assert.equals(mid.factors[0].name, '武骨');
});

suite.test('再育體顯示世數，一般人物顯示未再育', () => {
    const reborn = buildLineageRecordViewModel(baseInput({ incarnation: 2 }));
    assert.equals(reborn.rebirth.key, 'lineage.rebirth.body');
    assert.equals(reborn.rebirth.params?.n, 2);
    const normal = buildLineageRecordViewModel(baseInput());
    assert.equals(normal.rebirth.key, 'lineage.rebirth.none');
});

suite.test('無家學或名將天賦時給「無」的 key', () => {
    const vm = buildLineageRecordViewModel(baseInput());
    assert.equals(vm.familyArt.key, 'lineage.familyArt.none');
    assert.equals(vm.famedTalent.key, 'lineage.famedTalent.none');
});

suite.test('輸出不含中文字面量，只有 key 與參數', () => {
    const vm = buildLineageRecordViewModel(
        baseInput({ ritualDone: true, shimen: { name: 'S', style: 'classic' }, mentors: [mentorA, mentorB], compat: '○', factors: [{ id: 'a', name: 'n', stars: 2 }] }),
    );
    const keys: string[] = [vm.title.key, vm.rating.text.key, vm.shimen.name.key, vm.mentors.key, vm.compat.key, vm.familyArt.key, vm.famedTalent.key, vm.rebirth.key];
    for (const k of keys) assert.equals(/^lineage\./.test(k), true);
});

return suite;
}
