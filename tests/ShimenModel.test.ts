import {
    calcShimenScoreGain,
    dedupeShimenMentorOptions,
    enrollChildInShimen,
    evaluateShimenEstablishment,
    formatShimenNameplate,
    generateShimenName,
    HOUSE_MIN_MEMBERS_PROVISIONAL,
    SHIMEN_TIER_THRESHOLDS,
    type ShimenChildState,
    type ShimenMemberRef,
    type ShimenMentorCandidate,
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

    return suite;
}
