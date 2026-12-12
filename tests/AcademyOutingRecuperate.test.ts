/**
 * AcademyOutingRecuperate.test.ts — 學府出遊／療養／負面狀態單元測試：每季上限、無負面不可療養、
 * 數值範圍、舊存檔讀取兼容（非陣列、負數、壞值）、疲勞歸類、不改原物件。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_OUTING_RECUPERATE_RULES,
    applyOuting,
    applyRecuperate,
    createOutingRecuperateState,
    fatigueActionFor,
    negativeStatusLabelKey,
    normalizeNegativeStatuses,
    normalizeOutingUsedSeasons,
    outingBlockReason,
    recuperateBlockReason,
    type IntRng,
    type OutingRecuperateState,
} from '../assets/scripts/core/systems/nurture/AcademyOutingRecuperate';

/** 固定回傳 0 的假亂數：取得各範圍的下界。 */
const rngLow: IntRng = { nextInt: () => 0 };
/** 回傳 maxExclusive-1：取得各範圍的上界。 */
const rngHigh: IntRng = { nextInt: (maxExclusive: number) => maxExclusive - 1 };

export function createAcademyOutingRecuperateSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingRecuperate');

    suite.test('academy-outing-recuperate.json 數值與提案同步（出遊 mood 12、精力 5～10、每季 1 次；療養 mood 5、精力 15～25）', () => {
        const r = ACADEMY_OUTING_RECUPERATE_RULES;
        assert.equals(1, r.schemaVersion, 'schemaVersion');
        assert.equals(12, r.outing.moodDelta, '出遊 moodDelta');
        assert.equals(5, r.outing.energyGain.min, '出遊精力下界');
        assert.equals(10, r.outing.energyGain.max, '出遊精力上界');
        assert.equals(1, r.outing.perSeasonMax, '出遊每季上限');
        assert.equals(5, r.recuperate.moodDelta, '療養 moodDelta');
        assert.equals(15, r.recuperate.energyGain.min, '療養精力下界');
        assert.equals(25, r.recuperate.energyGain.max, '療養精力上界');
        assert.isTrue(r.recuperate.clearAllNegativeStatuses, '療養清空全部負面');
    });

    suite.test('初始狀態：未出遊、無負面狀態', () => {
        const s = createOutingRecuperateState();
        assert.lengthEquals(0, s.outingUsedSeasons, '出遊季序');
        assert.lengthEquals(0, s.negativeStatuses, '負面狀態');
        assert.equals(null, outingBlockReason(s, 1), '初始可出遊');
        assert.equals('no-negative-status', recuperateBlockReason(s), '初始不可療養');
    });

    suite.test('出遊每季一次：同季第二次被擋、下一季可再出遊', () => {
        const s0 = createOutingRecuperateState();
        const r1 = applyOuting(s0, 1, rngLow);
        assert.equals('outing-season-limit', outingBlockReason(r1.state, 1), '同季第二次被擋');
        assert.equals(null, outingBlockReason(r1.state, 2), '下一季可出遊');
        assert.throws(() => applyOuting(r1.state, 1, rngLow), '同季重複出遊應丟錯');
        const r2 = applyOuting(r1.state, 2, rngLow);
        assert.lengthEquals(2, r2.state.outingUsedSeasons, '兩季皆記錄');
    });

    suite.test('出遊數值：心情固定 +12，精力落在 5～10，紀事文案從三句中選', () => {
        const low = applyOuting(createOutingRecuperateState(), 1, rngLow);
        const high = applyOuting(createOutingRecuperateState(), 1, rngHigh);
        assert.equals(12, low.moodDelta, '出遊心情');
        assert.equals(5, low.energyGain, '精力下界');
        assert.equals(10, high.energyGain, '精力上界');
        assert.equals('academy.outing.line.park', low.eventLineKey, '選第一句');
        assert.equals('academy.outing.line.market', high.eventLineKey, '選最後一句');
        assert.equals('academy.outing.title', low.eventTitleKey, '紀事標題 key');
    });

    suite.test('出遊不改負面狀態，也不影響療養判定', () => {
        const s: OutingRecuperateState = { outingUsedSeasons: [], negativeStatuses: ['心浮氣躁'] };
        const r = applyOuting(s, 1, rngLow);
        assert.equals('心浮氣躁', r.state.negativeStatuses[0], '負面狀態保留');
        assert.equals(null, recuperateBlockReason(r.state), '仍可療養');
    });

    suite.test('療養無負面狀態時丟錯，有負面狀態時清空並回傳被清掉的項目', () => {
        assert.throws(() => applyRecuperate(createOutingRecuperateState(), rngLow), '無負面不可療養');
        const s: OutingRecuperateState = { outingUsedSeasons: [], negativeStatuses: ['心浮氣躁', '其他'] };
        const r = applyRecuperate(s, rngHigh);
        assert.lengthEquals(0, r.state.negativeStatuses, '清空後無負面');
        assert.lengthEquals(2, r.clearedStatuses, '回傳被清掉的兩項');
        assert.equals(25, r.energyGain, '精力上界');
        assert.equals(5, r.moodDelta, '心情');
        assert.equals('academy.recuperate.line', r.eventLineKey, '療養紀事文案');
    });

    suite.test('療養不改原物件（純函式）', () => {
        const s: OutingRecuperateState = { outingUsedSeasons: [1], negativeStatuses: ['心浮氣躁'] };
        applyRecuperate(s, rngLow);
        assert.equals(1, s.negativeStatuses.length, '原狀態未被改動');
    });

    suite.test('舊存檔讀取：outingUsedSeasons 非陣列、負數、小數、重複皆正規化', () => {
        assert.lengthEquals(0, normalizeOutingUsedSeasons(undefined), 'undefined');
        assert.lengthEquals(0, normalizeOutingUsedSeasons('1,2'), '非陣列');
        assert.lengthEquals(0, normalizeOutingUsedSeasons(null), 'null');
        const cleaned = normalizeOutingUsedSeasons([3, -1, 1.5, 2, 2, 0, 1]);
        assert.equals(3, cleaned.length, '只留正整數且去重');
        assert.equals(1, cleaned[0], '升冪第一項');
        assert.equals(3, cleaned[2], '升冪末項');
    });

    suite.test('舊存檔讀取：negativeStatuses 缺欄時讀潁川 legacy payload，壞值回 []', () => {
        const fromLegacy = normalizeNegativeStatuses(undefined, { negativeTraits: ['心浮氣躁'] });
        assert.equals('心浮氣躁', fromLegacy[0], '讀 legacy negativeTraits');
        assert.lengthEquals(0, normalizeNegativeStatuses(undefined, null), '無 legacy 回 []');
        assert.lengthEquals(0, normalizeNegativeStatuses('心浮氣躁'), '非陣列回 []');
        assert.lengthEquals(0, normalizeNegativeStatuses('心浮氣躁', { negativeTraits: ['心浮氣躁'] }), '壞值不回退 legacy');
        const cleaned = normalizeNegativeStatuses(['  心浮氣躁 ', '心浮氣躁', '', 42, null]);
        assert.lengthEquals(1, cleaned, '去空白、去重、丟非字串');
        assert.equals('心浮氣躁', cleaned[0], '保留去空白後的字串');
    });

    suite.test('疲勞歸類：出遊不算休息（不清連續訓練），療養算休息', () => {
        assert.equals(null, fatigueActionFor('OUTING'), '出遊不碰連續訓練');
        assert.equals('REST', fatigueActionFor('RECUPERATE'), '療養記為 REST');
    });

    suite.test('負面狀態文案 key：已登記回傳 key，未登記回 null', () => {
        assert.equals('academy.status.restless', negativeStatusLabelKey('心浮氣躁'), '心浮氣躁');
        assert.equals(null, negativeStatusLabelKey('不存在的狀態'), '未登記');
    });

    suite.test('季序非法（0、負數、小數）丟錯', () => {
        assert.throws(() => outingBlockReason(createOutingRecuperateState(), 0), '季序 0');
        assert.throws(() => applyOuting(createOutingRecuperateState(), -1, rngLow), '季序負數');
        assert.throws(() => applyOuting(createOutingRecuperateState(), 1.5, rngLow), '季序小數');
    });

    return suite;
}
