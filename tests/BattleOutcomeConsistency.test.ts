/**
 * BattleOutcomeConsistency.test.ts — 戰果頁（新版）與戰場日誌（季報／小報用的 BATTLE_WIN／BATTLE_LOSE）的勝負要一致。
 * journalKindOf 照 GameSession.recordBattle 的規則抄一份（player-win 記 BATTLE_WIN，其餘記 BATTLE_LOSE）。
 * 平手（draw／stalemate）在日誌記成 BATTLE_LOSE、戰果頁顯示平手，兩邊不同；這是規則問題，不在本測試內裁決，見筆記。
 */
import { assert, TestSuite } from './TestRunner';
import { battleResultInputOf, type WireSources, type WireVictoryView } from '../assets/scripts/ui/coreux/BattleResultWire';

function journalKindOf(result: string): 'BATTLE_WIN' | 'BATTLE_LOSE' {
    return result === 'player-win' ? 'BATTLE_WIN' : 'BATTLE_LOSE';
}

const victory: WireVictoryView = {
    starsFilled: [true, true, false],
    heroGeneralId: 'zhang-fei',
    heroName: '張飛',
    exp: [{ generalId: 'zhang-fei', name: '張飛', levelText: 'Lv 12', gainText: '+80', barRatio: 0.7, mvpText: 'MVP', levelUpText: null }],
    loot: [
        { itemId: 'food', name: '糧草', qtyText: '×120' },
        { itemId: 'gold', name: '黃金', qtyText: '+80' },
    ],
};

function srcOf(result: string, opts: { retreated?: boolean; win?: boolean } = {}): WireSources {
    return {
        show: { result, generalId: 'zhang-he', retreated: opts.retreated ?? false },
        verdict: '主將倒下，我軍潰敗。',
        nextStep: '換一位更能打的主將',
        victory: opts.win ? victory : null,
        highlights: [{ key: '用了幾回合', value: '8 回合' }],
        replayAllowed: true,
    };
}

export function createBattleOutcomeConsistencySuite(): TestSuite {
    const suite = new TestSuite('BattleOutcomeConsistency (戰果頁與戰場日誌勝負一致)');

    // 戰鬥實際結果只有 player-win／enemy-win／draw（BattleTypes.ts）；victory／defeat 只是 UI 標籤，不列入
    for (const [i, opts] of [{ win: true }, { win: true, nextStep: null }, { win: true, verdict: '' }].entries()) {
        suite.test(`勝 ${i + 1}：戰果頁「贏」與日誌 BATTLE_WIN 一致；星級、戰利品、經驗照資料帶`, () => {
            const src = srcOf('player-win', { win: opts.win });
            if (opts.verdict !== undefined) src.verdict = opts.verdict;
            if (opts.nextStep !== undefined) src.nextStep = opts.nextStep;
            const page = battleResultInputOf(src);
            assert.equals('win', page.outcome);
            assert.equals('BATTLE_WIN', journalKindOf('player-win'));
            assert.equals(2, page.stars);
            assert.equals(2, page.rewards.length);
            assert.equals(1, page.exp.length);
            assert.equals(0, page.howToWin.length);
            assert.equals(0, page.whereLost.length);
        });
    }

    for (const [i, opts] of [
        { result: 'enemy-win' },
        { result: 'enemy-win', retreated: true },
        { result: 'enemy-win', retreated: false },
    ].entries()) {
        suite.test(`敗 ${i + 1}：戰果頁「輸」與日誌 BATTLE_LOSE 一致；不發戰利品、不畫首功；說明與建議有帶`, () => {
            const page = battleResultInputOf(srcOf(opts.result, { retreated: opts.retreated }));
            assert.equals('lose', page.outcome);
            assert.equals('BATTLE_LOSE', journalKindOf(opts.result));
            assert.equals(0, page.stars);
            assert.equals(0, page.rewards.length);
            assert.equals(0, page.exp.length);
            assert.equals(1, page.whereLost.length);
            assert.equals(1, page.howToWin.length);
        });
    }

    return suite;
}
