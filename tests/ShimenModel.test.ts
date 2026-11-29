import {
    calcShimenScoreGain,
    enrollChildInShimen,
    formatShimenNameplate,
    generateShimenName,
    SHIMEN_TIER_THRESHOLDS,
    type ShimenChildState,
    type ShimenMentorCandidate,
} from '../assets/scripts/core/systems/ShimenModel';
import { TestSuite, assert } from './TestRunner';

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

suite.run();
