import { ACADEMY_MIDTERM_HINT_CONFIG, addHintLevel, pickLearnedHintOffer } from '../assets/scripts/core/systems/nurture/AcademyMidtermHint';
import { TestSuite, assert } from './TestRunner';

/**
 * 學府期中達標／結業技能提示（12/15 總 PM 裁決：期中達標 1 個、未達標不給、結業 2 個、來源本屆已學戰法、封頂 3、預設開）。
 * 驗證：奧義排除、去重、低級優先、封頂、不改傳入物件、設定檔值、決定性挑選。
 */
export function createAcademyMidtermHintSuite(): TestSuite {
    const suite = new TestSuite('AcademyMidtermHint');

    suite.test('設定檔值符合 12/15 裁決', () => {
        assert.equals(true, ACADEMY_MIDTERM_HINT_CONFIG.enabled, '預設開');
        assert.equals(1, ACADEMY_MIDTERM_HINT_CONFIG.midtermMetHints, '期中達標 1 個');
        assert.equals(2, ACADEMY_MIDTERM_HINT_CONFIG.graduationHints, '結業 2 個');
        assert.equals(3, ACADEMY_MIDTERM_HINT_CONFIG.maxHintLevel, '封頂 3');
    });

    suite.test('沒有已學戰法時回 null', () => {
        assert.equals(null, pickLearnedHintOffer([], {}, [], () => 0), '空已學');
    });

    suite.test('奧義與空字串、重複 id 不會被挑中', () => {
        const id = pickLearnedHintOffer(['SECRET_1', '', 'TACA_01', 'TACA_01'], {}, ['SECRET_1'], () => 0);
        assert.equals('TACA_01', id, '只剩一般戰法');
        assert.equals(null, pickLearnedHintOffer(['SECRET_1'], {}, ['SECRET_1'], () => 0), '全是奧義');
    });

    suite.test('已達封頂的戰法不再被挑，級數較低者優先', () => {
        const counts = { TACA_01: 3, TACA_02: 1 };
        assert.equals('TACA_02', pickLearnedHintOffer(['TACA_01', 'TACA_02', 'TACA_03'], counts, [], () => 0), '低級優先，TACA_03 級數 0 最低');
        assert.equals(null, pickLearnedHintOffer(['TACA_01'], counts, [], () => 0, 3), '唯一戰法已封頂');
    });

    suite.test('pick 超出範圍時被夾回合法索引，回傳值為本屆已學戰法之一', () => {
        const learned = ['TACA_01', 'TACA_02'];
        const id = pickLearnedHintOffer(learned, {}, [], () => 99);
        assert.equals(true, id === 'TACA_01' || id === 'TACA_02', '落在已學清單內');
    });

    suite.test('addHintLevel 加一級、封頂、不改傳入物件', () => {
        const before = { TACA_01: 2 };
        const after = addHintLevel(before, 'TACA_01');
        assert.equals(3, after.TACA_01, '2 加到 3');
        assert.equals(3, addHintLevel(after, 'TACA_01').TACA_01, '已達 3 不再加');
        assert.equals(2, before.TACA_01, '原物件不變');
        assert.equals(1, addHintLevel({}, 'TACA_09').TACA_09, '新戰法從 Lv1 開始');
    });

    return suite;
}
