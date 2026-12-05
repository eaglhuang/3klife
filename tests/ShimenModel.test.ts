import {
    buildShimenRoster,
    calcShimenScoreGain,
    dedupeShimenMentorOptions,
    enrollChildInShimen,
    evaluateShimenEstablishment,
    formatShimenNameplate,
    generateShimenName,
    HOUSE_MIN_MEMBERS_PROVISIONAL,
    SHIMEN_TIER_THRESHOLDS,
    type ShimenChildState,
    type ShimenDefinition,
    type ShimenMemberRef,
    type ShimenMentorCandidate,
    type ShimenRosterGeneral,
    type ShimenRosterInput,
    type ShimenRosterKaimengRecord,
} from '../assets/scripts/core/systems/ShimenModel';
import { TestSuite, assert } from './TestRunner';

export function createShimenModelSuite(): TestSuite {
    const suite = new TestSuite('ShimenModel');

    suite.test('依 §7 門風自動命名師門', () => {
        assert.equals(generateShimenName('張', 'martial', 0), '張氏武藝會');
        assert.equals(generateShimenName('張', 'martial', 1), '張門演武堂');
        assert.equals(generateShimenName('蔡', 'classic', 0), '蔡氏才藝會');
        assert.equals(generateShimenName('蔡', 'classic', 1), '蔡門巧藝社');
        assert.equals(generateShimenName('諸葛', 'strategy', 0), '諸葛氏奇門會');
        assert.equals(generateShimenName('諸葛', 'strategy', 1), '諸葛門雅集');
        assert.equals(generateShimenName('劉', 'inclusive', 0), '劉氏同門會');
        assert.equals(generateShimenName('劉', 'inclusive', 1), '劉門義氣會');
    });

    suite.test('名牌顯示格式：趙小機（張氏武藝會）', () => {
        assert.equals(formatShimenNameplate('趙小機', '張氏武藝會'), '趙小機（張氏武藝會）');
        assert.equals(formatShimenNameplate('趙小機', null), '趙小機');
    });

    suite.test('開蒙禮拜師門不改姓氏，僅記錄傳承師與師門', () => {
        const child: ShimenChildState = {
            id: 'child_zhao_01',
            surname: '趙',
            givenName: '小機',
            mentorId: null,
            shimenId: null,
            shimenName: null,
        };
        const mentor: ShimenMentorCandidate = {
            mentorId: 'zhang_fei',
            surname: '張',
            isFemale: false,
            shimenId: 'shimen_zhang_martial',
            shimenName: '張氏武藝會',
            style: 'martial',
        };

        const enrolled = enrollChildInShimen(child, mentor);
        assert.equals(enrolled.surname, '趙', '拜師後仍保留自家姓氏');
        assert.equals(enrolled.mentorId, 'zhang_fei');
        assert.equals(enrolled.shimenId, 'shimen_zhang_martial');
        assert.equals(enrolled.shimenName, '張氏武藝會');
    });

    suite.test('§7 門檻與拜入女傳承師門下積分 ×1.2', () => {
        assert.equals(JSON.stringify([...SHIMEN_TIER_THRESHOLDS]), JSON.stringify([2000, 8000, 30000]));
        assert.equals(calcShimenScoreGain(100, false), 100);
        assert.equals(calcShimenScoreGain(100, true), 120);
    });

    const house = (id: string): ShimenMemberRef => ({ id, isHouseChild: true });
    const outsider = (id: string): ShimenMemberRef => ({ id, isHouseChild: false });

    suite.test('師門門檻 provisional 為 3（house.minMembers）', () => {
        assert.equals(HOUSE_MIN_MEMBERS_PROVISIONAL, 3);
    });

    suite.test('師門成立：人數達 3 且至少 1 位家籍孩子', () => {
        const res = evaluateShimenEstablishment([house('a'), outsider('b'), outsider('c')]);
        assert.isTrue(res.established);
        assert.equals(res.memberCount, 3);
        assert.equals(res.remainingMembers, 0);
        assert.isTrue(res.hasHouseChild);
    });

    suite.test('師門未成立：人數 2 位時顯示還差 1 人的進度資料', () => {
        const res = evaluateShimenEstablishment([house('a'), outsider('b')]);
        assert.isFalse(res.established);
        assert.equals(res.memberCount, 2);
        assert.equals(res.requiredMembers, 3);
        assert.equals(res.remainingMembers, 1);
    });

    suite.test('師門未成立：人數達標但沒有家籍孩子也不成立', () => {
        const res = evaluateShimenEstablishment([outsider('a'), outsider('b'), outsider('c')]);
        assert.isFalse(res.established);
        assert.equals(res.remainingMembers, 0);
        assert.isFalse(res.hasHouseChild);
    });

    suite.test('師門成員依 id 去重，同一人不重複計數', () => {
        const res = evaluateShimenEstablishment([house('a'), house('a'), outsider('b')]);
        assert.equals(res.memberCount, 2);
        assert.isFalse(res.established);
        assert.equals(res.remainingMembers, 1);
    });

    suite.test('師門空成員：還差全部人數、不成立', () => {
        const res = evaluateShimenEstablishment([]);
        assert.isFalse(res.established);
        assert.equals(res.memberCount, 0);
        assert.equals(res.remainingMembers, 3);
        assert.isFalse(res.hasHouseChild);
    });

    const mentorOf = (mentorId: string, shimenId: string): ShimenMentorCandidate => ({
        mentorId,
        surname: '張',
        isFemale: false,
        shimenId,
        shimenName: `${shimenId}名`,
        style: 'martial',
    });

    suite.test('拜師門選項：兩位傳承師同屬一師門只剩一個選項', () => {
        const opts = dedupeShimenMentorOptions([
            mentorOf('zhang_fei', 'shimen_zhang'),
            mentorOf('zhang_liao', 'shimen_zhang'),
        ]);
        assert.equals(opts.length, 1);
        assert.equals(opts[0].shimenId, 'shimen_zhang');
        assert.equals(opts[0].mentorId, 'zhang_fei', '保留輸入順序第一位作代表');
    });

    suite.test('拜師門選項：兩位傳承師不同師門則保留兩個選項', () => {
        const opts = dedupeShimenMentorOptions([
            mentorOf('zhang_fei', 'shimen_zhang'),
            mentorOf('cai_yan', 'shimen_cai'),
        ]);
        assert.equals(opts.length, 2);
        assert.equals(opts[0].shimenId, 'shimen_zhang');
        assert.equals(opts[1].shimenId, 'shimen_cai');
    });

    const general = (id: string, opts: Partial<ShimenRosterGeneral> = {}): ShimenRosterGeneral => ({
        id,
        name: id,
        surname: '趙',
        isFemale: false,
        isHouseChild: true,
        mentorShimenId: null,
        ...opts,
    });
    const zhangDef: ShimenDefinition = { id: 'shimen_zhang', style: 'martial', founderSurname: '張', nameVariant: 0 };
    const caiDef: ShimenDefinition = { id: 'shimen_cai', style: 'classic', founderSurname: '蔡', nameVariant: 1 };
    const kaimeng = (childId: string, chosenShimenId: string | null): ShimenRosterKaimengRecord => ({
        childId,
        chosenShimenId,
    });

    suite.test('名冊：正式拜入的孩子計入該師門，再育體不入師門', () => {
        const input: ShimenRosterInput = {
            generals: [
                general('zhang_fei', { surname: '張', isFemale: false, isHouseChild: false, mentorShimenId: 'shimen_zhang' }),
                general('c1'),
                general('c2', { surname: '李', isHouseChild: false }),
                general('c3'),
            ],
            shimenDefs: [zhangDef, caiDef],
            kaimengRecords: {
                c1: kaimeng('c1', 'shimen_zhang'),
                c2: kaimeng('c2', 'shimen_zhang'),
                c3: kaimeng('c3', null),
            },
            candidateMentorIds: [],
        };
        const res = buildShimenRoster(input);
        assert.equals(res.roster.length, 2);
        assert.equals(res.roster[0].shimenName, '張氏武藝會');
        assert.equals(JSON.stringify(res.roster[0].members.map(m => m.id)), JSON.stringify(['c1', 'c2']));
        assert.equals(res.roster[0].members[1].surname, '李', '拜入不改姓，名冊保留自家姓氏');
        assert.equals(res.roster[0].status.memberCount, 2);
        assert.isFalse(res.roster[0].status.established);
        assert.equals(res.roster[0].status.remainingMembers, 1);
        assert.equals(res.roster[1].members.length, 0, '再育體不入任何師門');
        assert.equals(JSON.stringify(res.skippedChildIds), JSON.stringify([]));
    });

    suite.test('名冊：人數達 3 且有家籍孩子才成立，師門名稱依變體生成', () => {
        const input: ShimenRosterInput = {
            generals: [general('c1'), general('c2', { isHouseChild: false }), general('c4', { isHouseChild: false })],
            shimenDefs: [zhangDef, caiDef],
            kaimengRecords: {
                c1: kaimeng('c1', 'shimen_zhang'),
                c2: kaimeng('c2', 'shimen_zhang'),
                c4: kaimeng('c4', 'shimen_zhang'),
            },
            candidateMentorIds: [],
        };
        const res = buildShimenRoster(input);
        assert.isTrue(res.roster[0].status.established);
        assert.equals(res.roster[0].status.remainingMembers, 0);
        assert.equals(res.roster[1].shimenName, '蔡門巧藝社');
        assert.isFalse(res.roster[1].status.established);
        assert.equals(res.roster[1].status.remainingMembers, HOUSE_MIN_MEMBERS_PROVISIONAL);
    });

    suite.test('名冊：未知武將或未定義師門的孩子列入 skippedChildIds，不計入成員', () => {
        const input: ShimenRosterInput = {
            generals: [general('c1')],
            shimenDefs: [zhangDef],
            kaimengRecords: {
                cx: kaimeng('cx', 'shimen_zhang'),
                c1: kaimeng('c1', 'shimen_unknown'),
            },
            candidateMentorIds: [],
        };
        const res = buildShimenRoster(input);
        assert.equals(JSON.stringify(res.skippedChildIds), JSON.stringify(['cx', 'c1']));
        assert.equals(res.roster[0].members.length, 0);
        assert.equals(res.roster[0].status.memberCount, 0);
    });

    suite.test('師父候選：兩位傳承師同屬一師門只留一位，保留第一位作代表', () => {
        const input: ShimenRosterInput = {
            generals: [
                general('zhang_fei', { mentorShimenId: 'shimen_zhang' }),
                general('zhang_liao', { mentorShimenId: 'shimen_zhang' }),
            ],
            shimenDefs: [zhangDef],
            kaimengRecords: {},
            candidateMentorIds: ['zhang_fei', 'zhang_liao'],
        };
        const res = buildShimenRoster(input);
        assert.equals(res.mentorOptions.length, 1);
        assert.equals(res.mentorOptions[0].mentorId, 'zhang_fei');
        assert.equals(res.mentorOptions[0].shimenName, '張氏武藝會');
        assert.equals(res.skippedMentorIds.length, 0);
    });

    suite.test('師父候選：找不到武將或無師門者列入 skippedMentorIds，不進候選', () => {
        const input: ShimenRosterInput = {
            generals: [
                general('cai_yan', { surname: '蔡', isFemale: true, mentorShimenId: 'shimen_cai' }),
                general('no_shimen', { mentorShimenId: null }),
            ],
            shimenDefs: [zhangDef, caiDef],
            kaimengRecords: {},
            candidateMentorIds: ['cai_yan', 'nobody', 'no_shimen'],
        };
        const res = buildShimenRoster(input);
        assert.equals(res.mentorOptions.length, 1);
        assert.equals(res.mentorOptions[0].mentorId, 'cai_yan');
        assert.isTrue(res.mentorOptions[0].isFemale);
        assert.equals(res.mentorOptions[0].shimenName, '蔡門巧藝社');
        assert.equals(JSON.stringify(res.skippedMentorIds), JSON.stringify(['nobody', 'no_shimen']));
    });

    suite.test('名冊組裝為純函式：不修改輸入，同輸入得同結果', () => {
        const input: ShimenRosterInput = {
            generals: [
                general('zhang_fei', { surname: '張', isHouseChild: false, mentorShimenId: 'shimen_zhang' }),
                general('c1'),
            ],
            shimenDefs: [zhangDef],
            kaimengRecords: { c1: kaimeng('c1', 'shimen_zhang') },
            candidateMentorIds: ['zhang_fei'],
        };
        const before = JSON.stringify(input);
        const first = JSON.stringify(buildShimenRoster(input));
        const second = JSON.stringify(buildShimenRoster(input));
        assert.equals(JSON.stringify(input), before, '輸入不被修改');
        assert.equals(first, second, '同輸入同結果');
    });

    return suite;
}
