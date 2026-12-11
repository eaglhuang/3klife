import { buildLineageRecordViewModel, type LineageRecordInput } from '../assets/scripts/core/systems/LineageRecordViewModel';
import { buildLineageTreePageViewModel, lineageTreeInputFromGeneral, type LineageTreePersonInput } from '../assets/scripts/core/systems/LineageTreePageModel';
import {
    buildLineageHouseViewModel,
    lineageHouseInputFromRoster,
    type LineageHouseFamilyMember,
    type LineageHouseRosterEntry,
} from '../assets/scripts/core/systems/LineageHouseModel';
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

suite.test('傳承頁：無傳承資料（舊存檔）仍給 7 格，本人以外皆空，並給說明字', () => {
    const vm = buildLineageTreePageViewModel({ self: { id: 'g1', name: '趙雲' } });
    assert.equals(vm.cells.length, 7);
    assert.equals(vm.cells[0].empty, false);
    assert.equals(vm.cells[1].summary.key, 'lineage.tree.empty');
    assert.equals(vm.cells[3].summary.key, 'lineage.tree.predecessorUnknown');
    assert.equals(vm.pickHint?.key, 'lineage.tree.pickHint');
    assert.equals(vm.unlockHint?.key, 'lineage.tree.unlockHint');
});

suite.test('傳承頁：完全沒有輸入（null）也不報錯', () => {
    const vm = buildLineageTreePageViewModel(null);
    assert.equals(vm.cells.length, 7);
    assert.equals(vm.cells.every((c) => c.empty), true);
});

suite.test('傳承頁：兩位傳承師與各自前輩皆齊時，無說明字，前輩掛對應師序', () => {
    const pre = (id: string) => ({ id, name: id, gender: 'female', taughtCount: 5 });
    const vm = buildLineageTreePageViewModel({
        self: { id: 'child', name: '趙小機', gender: 'male' },
        mentors: [
            { id: 'm1', name: '張遼', gender: 'male', taughtCount: 1, familyArtName: '武藝奧義', predecessors: [pre('p1'), pre('p2')] },
            { id: 'm2', name: '蔡琰', gender: 'female', taughtCount: 15, isSpousePair: true, predecessors: [pre('p3'), null] },
        ],
    });
    assert.equals(vm.pickHint, null);
    assert.equals(vm.cells[1].title?.key, 'lineage.tree.title.shifu');
    assert.equals(vm.cells[1].summary.key, 'lineage.familyArt.name');
    assert.equals(vm.cells[2].title?.key, 'lineage.tree.title.grandmaster');
    assert.equals(vm.cells[2].summary.key, 'lineage.tree.spousePair');
    assert.equals(vm.cells[2].gender, 'female');
    assert.equals(vm.cells[3].mentorSlot, 1);
    assert.equals(vm.cells[5].mentorSlot, 2);
    assert.equals(vm.cells[6].summary.key, 'lineage.tree.predecessorUnknown');
    assert.equals(vm.cells[0].title, null);
});

suite.test('傳承頁：只拜一位時另一格仍為尚未拜師；缺性別預設男；稱號次數缺值不報錯', () => {
    const vm = buildLineageTreePageViewModel({
        self: { id: 'child', name: '孫小', gender: undefined },
        mentors: [{ id: 'm1', name: '周瑜', taughtCount: undefined }, null],
    });
    assert.equals(vm.cells[0].gender, 'male');
    assert.equals(vm.cells[1].empty, false);
    assert.equals(vm.cells[1].title, null);
    assert.equals(vm.cells[2].summary.key, 'lineage.tree.empty');
    assert.equals(vm.pickHint?.key, 'lineage.tree.pickHint');
    assert.equals(vm.unlockHint, null);
});

suite.test('傳承頁配對（PROG-2-10687）：開蒙紀錄的一男一女配對填入傳承師格，前輩仍為未知', () => {
    const people: Record<string, LineageTreePersonInput> = {
        guanyu: { id: 'guanyu', name: '關羽', gender: 'male', taughtCount: 1 },
        diaochan: { id: 'diaochan', name: '貂蟬', gender: 'female', taughtCount: 0 },
    };
    const input = lineageTreeInputFromGeneral({ id: 'child_a', name: '趙小機', gender: 'male' }, {
        kaimengRecord: { childId: 'child_a', mentorAId: 'guanyu', mentorBId: 'diaochan' },
        lookupPerson: (id) => people[id],
    });
    const vm = buildLineageTreePageViewModel(input);
    assert.equals(vm.pickHint, null);
    assert.equals(vm.cells[1].name, '關羽');
    assert.equals(vm.cells[2].name, '貂蟬');
    assert.equals(vm.cells[2].gender, 'female');
    assert.equals(vm.cells[3].summary.key, 'lineage.tree.predecessorUnknown');
});

suite.test('傳承頁配對：只查到一位時另一格維持空格與說明字', () => {
    const vm = buildLineageTreePageViewModel(lineageTreeInputFromGeneral({ id: 'child_c', name: '趙小順' }, {
        kaimengRecord: { childId: 'child_c', mentorAId: 'guanyu', mentorBId: 'gone' },
        lookupPerson: (id) => (id === 'guanyu' ? { id, name: '關羽', gender: 'male' } : null),
    }));
    assert.equals(vm.cells[1].empty, false);
    assert.equals(vm.cells[2].empty, true);
    assert.equals(vm.pickHint?.key, 'lineage.tree.pickHint');
});

suite.test('傳承頁配對：無配對、舊紀錄缺欄位、查不到人或未傳 options 時仍只有本人（舊存檔不報錯）', () => {
    const general = { id: 'child_b', name: '趙小寶', gender: 'male' };
    const lookup = (): LineageTreePersonInput => ({ id: 'x', name: 'x' });
    const noRecord = buildLineageTreePageViewModel(lineageTreeInputFromGeneral(general, { kaimengRecord: null, lookupPerson: lookup }));
    assert.equals(noRecord.cells[1].empty, true);
    assert.equals(noRecord.pickHint?.key, 'lineage.tree.pickHint');
    const oldRecord = buildLineageTreePageViewModel(lineageTreeInputFromGeneral(general, { kaimengRecord: { childId: 'child_b' }, lookupPerson: lookup }));
    assert.equals(oldRecord.cells[2].empty, true);
    const unknown = buildLineageTreePageViewModel(lineageTreeInputFromGeneral(general, {
        kaimengRecord: { childId: 'child_b', mentorAId: 'gone', mentorBId: 'gone2' },
        lookupPerson: () => null,
    }));
    assert.equals(unknown.cells[1].empty, true);
    assert.equals(unknown.cells[2].empty, true);
    assert.equals(lineageTreeInputFromGeneral(general).mentors, undefined);
});

suite.test('世家頁：無資料（舊存檔）仍給完整結構，父母未知、配偶與子嗣為空狀態', () => {
    const vm = buildLineageHouseViewModel({ self: { id: 'g1', name: '趙雲', gender: 'male' } });
    assert.equals(vm.title.key, 'lineage.house.title');
    assert.equals(vm.parents[0], null);
    assert.equals(vm.parentsEmpty?.key, 'lineage.house.parentsUnknown');
    assert.equals(vm.spouses.length, 0);
    assert.equals(vm.spousesEmpty?.key, 'lineage.house.spouseEmpty');
    assert.equals(vm.childrenEmpty?.key, 'lineage.house.childEmpty');
});

suite.test('世家頁：null 輸入不報錯；缺性別預設男', () => {
    const vm = buildLineageHouseViewModel(null);
    assert.equals(vm.self.gender, 'male');
    assert.equals(vm.children.length, 0);
});

suite.test('世家頁：多配偶、子女依來源分類（親生／義子／家臣子）並保留順序', () => {
    const vm = buildLineageHouseViewModel({
        self: { id: 'g1', name: '趙雲' },
        parents: [{ id: 'f', name: '父', gender: 'male' }, { id: 'm', name: '母', gender: 'female' }],
        spouses: [{ id: 's1', name: '甲', gender: 'female' }, null, { id: 's2', name: '乙', gender: 'female' }],
        children: [
            { id: 'c1', name: '子一', gender: 'male', kind: 'biological' },
            { id: 'c2', name: '義子', gender: 'male', kind: 'godchild' },
            { id: 'c3', name: '家臣之子', gender: 'female', kind: 'retainer' },
            null,
        ],
    });
    assert.equals(vm.parentsEmpty, null);
    assert.equals(vm.parents[1]?.gender, 'female');
    assert.equals(vm.spouses.length, 2);
    assert.equals(vm.spousesEmpty, null);
    assert.equals(vm.children.map((c) => c.kind).join(','), 'biological,godchild,retainer');
    assert.equals(vm.children[2].kindLabel.key, 'lineage.house.kind.retainer');
    assert.equals(vm.childrenEmpty, null);
});

suite.test('世家頁輸入：由名冊父母欄位與家族登記表組出父母、配偶、子女（三種來源）', () => {
    const roster: LineageHouseRosterEntry[] = [
        { id: 'self', name: '趙雲', gender: 'male', fatherId: 'dad', motherId: 'mom' },
        { id: 'dad', name: '趙父', gender: 'male' },
        { id: 'mom', name: '趙母', gender: 'female' },
        { id: 'w1', name: '甲', gender: 'female' },
        { id: 'w2', name: '乙', gender: 'female' },
        { id: 'bio', name: '親子', gender: 'male', fatherId: 'self', motherId: 'w1' },
        { id: 'god', name: '義子', gender: 'male' },
        { id: 'ret', name: '家臣之子', gender: 'female' },
        { id: 'unreg', name: '未登記子', gender: 'male', fatherId: 'self' },
    ];
    const family: LineageHouseFamilyMember[] = [
        { personId: 'w1', kind: 'spouse' },
        { personId: 'w2', kind: 'spouse' },
        { personId: 'bio', kind: 'biological' },
        { personId: 'god', kind: 'adopted' },
        { personId: 'ret', kind: 'retainerChild' },
    ];
    const input = lineageHouseInputFromRoster('self', roster, family);
    assert.equals(input?.self.name, '趙雲');
    assert.equals(input?.parents?.[0]?.id, 'dad');
    assert.equals(input?.parents?.[1]?.gender, 'female');
    const vm = buildLineageHouseViewModel(input);
    assert.equals(vm.spouses.map((s) => s.id).join(','), 'w1,w2');
    assert.equals(vm.children.map((c) => c.id).join(','), 'bio,god,ret,unreg');
    assert.equals(vm.children.map((c) => c.kind).join(','), 'biological,godchild,retainer,biological');
});

suite.test('世家頁輸入：父母不在名冊視為未知；本人不在名冊回傳 null；不重複計入子女', () => {
    const roster: LineageHouseRosterEntry[] = [
        { id: 'self', name: '趙雲', fatherId: 'gone', motherId: 'self' },
        { id: 'kid', name: '子', fatherId: 'self' },
    ];
    const family: LineageHouseFamilyMember[] = [
        { personId: 'kid', kind: 'biological' },
        { personId: 'kid', kind: 'biological' },
        { personId: 'self', kind: 'spouse' },
    ];
    const input = lineageHouseInputFromRoster('self', roster, family);
    const vm = buildLineageHouseViewModel(input);
    assert.equals(vm.parentsEmpty?.key, 'lineage.house.parentsUnknown');
    assert.equals(vm.spouses.length, 0);
    assert.equals(vm.children.length, 1);
    assert.equals(lineageHouseInputFromRoster('nobody', roster, family), null);
});

suite.test('道場頁不含世家姓欄位（12/05 PM 裁定撤回 houseSurnames）', () => {
    const roster: LineageHouseRosterEntry[] = [{ id: 'self', name: '趙雲', gender: 'male' }];
    const vm = buildLineageHouseViewModel(lineageHouseInputFromRoster('self', roster, []));
    assert.equals(undefined, (vm as unknown as Record<string, unknown>).surname);
});

return suite;
}
