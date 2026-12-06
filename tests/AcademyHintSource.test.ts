import {
    HINT_LEVEL_MAX,
    HINT_LEVEL_NONE,
    hintCandidatesFromCard,
    hintCandidatesFromCards,
    hintLevelFor,
    pickHintOffer,
} from '../assets/scripts/core/systems/nurture/AcademyHintSource';
import { TestSuite, assert } from './TestRunner';

/**
 * 學府支援卡提示來源（規格：學府培育機制拆解 §3／§4 P0「事件技能（機會）＋點數並重」）。
 * 驗證：空卡與缺欄位、去空值與去重、提示級數 clamp、rng 注入與決定性、不使用 Math.random。
 */
export function createAcademyHintSourceSuite(): TestSuite {
    const suite = new TestSuite('AcademyHintSource');

    suite.test('空卡與缺欄位的卡回空陣列', () => {
        assert.lengthEquals(0, hintCandidatesFromCard(null), 'null 卡');
        assert.lengthEquals(0, hintCandidatesFromCard(undefined), 'undefined 卡');
        assert.lengthEquals(0, hintCandidatesFromCard({}), '缺 hintTactics 欄位');
        assert.lengthEquals(0, hintCandidatesFromCard({ hintTactics: null }), 'hintTactics 為 null');
        assert.lengthEquals(0, hintCandidatesFromCards([null, undefined, {}]), '多卡全空');
    });

    suite.test('單卡取出兩個戰法 id，去掉空字串與非字串，保持順序', () => {
        const card = { hintTactics: ['TACA_01', '', '   ', 3, null, 'TACA_03'] };
        assert.equals(JSON.stringify(['TACA_01', 'TACA_03']), JSON.stringify(hintCandidatesFromCard(card)), '去空值後順序');
        const real = { hintTactics: ['TACA_01', 'TACA_03'] };
        assert.equals(JSON.stringify(['TACA_01', 'TACA_03']), JSON.stringify(hintCandidatesFromCard(real)), '真實格式');
    });

    suite.test('多卡合併同一 id 只出現一次，保留第一次出現的順序', () => {
        const cards = [
            { hintTactics: ['TACA_01', 'TACA_03'] },
            { hintTactics: ['TACA_03', 'TACA_02'] },
            { hintTactics: ['TACA_02', 'TACA_04'] },
        ];
        assert.equals(
            JSON.stringify(['TACA_01', 'TACA_03', 'TACA_02', 'TACA_04']),
            JSON.stringify(hintCandidatesFromCards(cards)),
            '合併去重',
        );
    });

    suite.test('提示級數：未提示（缺值或 0）為 0＝不給折扣，次數 1 到 5 原樣回傳（PM 裁定 12/07）', () => {
        assert.equals(HINT_LEVEL_NONE, hintLevelFor({}, 'TACA_01'), '缺值為未提示 0');
        assert.equals(HINT_LEVEL_NONE, hintLevelFor({ TACA_01: 0 }, 'TACA_01'), '次數 0 為未提示 0');
        assert.equals(1, hintLevelFor({ TACA_01: 1 }, 'TACA_01'), '次數 1 為 Lv1');
        assert.equals(3, hintLevelFor({ TACA_01: 3 }, 'TACA_01'), '次數 3');
        assert.equals(HINT_LEVEL_MAX, hintLevelFor({ TACA_01: 5 }, 'TACA_01'), '次數 5');
    });

    suite.test('提示級數超過 5 clamp 到 5，負數與非有限數為未提示 0', () => {
        assert.equals(HINT_LEVEL_MAX, hintLevelFor({ TACA_01: 9 }, 'TACA_01'), '超過 5 clamp');
        assert.equals(HINT_LEVEL_NONE, hintLevelFor({ TACA_01: -4 }, 'TACA_01'), '負數為未提示 0');
        assert.equals(HINT_LEVEL_NONE, hintLevelFor({ TACA_01: Number.NaN }, 'TACA_01'), 'NaN 為未提示 0');
        assert.equals(HINT_LEVEL_NONE, hintLevelFor({}, 'constructor'), '原型鏈屬性不算提示次數');
    });

    suite.test('pickHintOffer：沒有候選或全部已學會時回 null', () => {
        const learnedNone = new Set<string>();
        assert.isTrue(pickHintOffer([], learnedNone, () => 0) === null, '無候選');
        assert.isTrue(pickHintOffer(['TACA_01', 'TACA_03'], new Set(['TACA_01', 'TACA_03']), () => 0) === null, '全部已學會');
    });

    suite.test('pickHintOffer：跳過已學會的戰法，rng 決定索引', () => {
        const candidates = ['TACA_01', 'TACA_02', 'TACA_03'];
        const learned = new Set(['TACA_01']);
        // 可選池 = [TACA_02, TACA_03]
        assert.equals('TACA_02', pickHintOffer(candidates, learned, () => 0), 'rng=0 取池首');
        assert.equals('TACA_03', pickHintOffer(candidates, learned, () => 0.5), 'rng=0.5 取池尾');
        assert.equals('TACA_03', pickHintOffer(candidates, learned, () => 0.999), 'rng 接近 1 仍取池尾');
    });

    suite.test('pickHintOffer：同樣的 rng 序列得到同樣結果，且不使用 Math.random', () => {
        const candidates = ['TACA_01', 'TACA_02', 'TACA_03', 'TACA_04'];
        const learned = new Set<string>();
        const seq = [0.1, 0.6, 0.9, 0.3];
        const run = () => {
            let i = 0;
            return seq.map(() => pickHintOffer(candidates, learned, () => seq[i++]));
        };
        const first = run();
        const second = run();
        assert.equals(JSON.stringify(first), JSON.stringify(second), '決定性');

        const realRandom = Math.random;
        let touched = false;
        Math.random = () => {
            touched = true;
            return 0;
        };
        try {
            pickHintOffer(candidates, learned, () => 0.5);
        } finally {
            Math.random = realRandom;
        }
        assert.isFalse(touched, 'pickHintOffer 不得呼叫 Math.random');
    });

    suite.test('多卡合併：null、undefined、空 hintTactics 陣列與重複 id 都不影響結果', () => {
        assert.lengthEquals(0, hintCandidatesFromCards([]), '空卡陣列');
        assert.equals(
            JSON.stringify(['TACA_01']),
            JSON.stringify(hintCandidatesFromCards([null, { hintTactics: [] }, undefined, { hintTactics: ['TACA_01'] }])),
            '空陣列卡不產生候選',
        );
        assert.equals(
            JSON.stringify(['TACA_01']),
            JSON.stringify(hintCandidatesFromCards([{ hintTactics: ['TACA_01', 'TACA_01'] }])),
            '單卡內重複 id 經合併只留一個',
        );
    });

    suite.test('提示級數：未出現過的技能回 0（即使 map 內有其他技能）', () => {
        const map = { TACA_02: 4, TACA_03: 5 };
        assert.equals(0, hintLevelFor(map, 'TACA_01'), '其他技能有提示，本技能仍為 0（未提示）');
        assert.equals(4, hintLevelFor(map, 'TACA_02'), '本技能 4 次維持 4');
        assert.equals(3, hintLevelFor({ TACA_01: 3.9 }, 'TACA_01'), '小數無條件捨去');
    });

    suite.test('pickHintOffer：候選只剩重複或空字串時回 null', () => {
        const learned = new Set<string>(['TACA_01']);
        assert.isTrue(pickHintOffer(['TACA_01', 'TACA_01'], learned, () => 0) === null, '重複且已學');
        assert.isTrue(pickHintOffer(['', '   '], new Set<string>(), () => 0) === null, '僅空字串候選');
    });

    suite.test('pickHintOffer：候選重複時以去重後的池子計算索引', () => {
        const candidates = ['TACA_01', 'TACA_01', 'TACA_02'];
        // 去重後池 = [TACA_01, TACA_02]
        assert.equals('TACA_01', pickHintOffer(candidates, new Set<string>(), () => 0), '去重後 rng=0 取首');
        assert.equals('TACA_02', pickHintOffer(candidates, new Set<string>(), () => 0.9), '去重後 rng=0.9 取尾');
    });

    suite.test('pickHintOffer：單一可選候選時任何 rng 值都回它', () => {
        const candidates = ['TACA_01', 'TACA_02'];
        const learned = new Set(['TACA_01']);
        assert.equals('TACA_02', pickHintOffer(candidates, learned, () => 0), 'rng=0');
        assert.equals('TACA_02', pickHintOffer(candidates, learned, () => 0.999), 'rng 接近 1');
    });

    suite.test('pickHintOffer：rng 回傳邊界外的值時索引夾在合法範圍', () => {
        const candidates = ['TACA_01', 'TACA_02', 'TACA_03'];
        const learned = new Set<string>();
        assert.equals('TACA_03', pickHintOffer(candidates, learned, () => 1), 'rng=1 夾到池尾');
        assert.equals('TACA_01', pickHintOffer(candidates, learned, () => -0.5), 'rng 為負夾到池首');
        assert.equals('TACA_01', pickHintOffer(candidates, learned, () => Number.NaN), 'rng 為 NaN 視為 0');
    });

    suite.test('pickHintOffer：每次只呼叫一次 rng', () => {
        let calls = 0;
        pickHintOffer(['TACA_01', 'TACA_02'], new Set<string>(), () => {
            calls++;
            return 0.5;
        });
        assert.equals(1, calls, 'rng 呼叫次數');
    });

    return suite;
}
