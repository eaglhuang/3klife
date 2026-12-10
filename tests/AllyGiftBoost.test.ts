/**
 * AllyGiftBoost.test.ts — 盟軍附禮換答應率純邏輯單元測試：反應加成、個性修正、上限下限、退還、一季有效。
 */
import { assert, TestSuite } from './TestRunner';
import {
    EMPTY_ALLY_GIFT_STATE,
    allyGiftTermFor,
    allyGiftTuning,
    attachAllyGift,
    computeAllyGiftTerm,
    createAllyGiftTermReader,
    pruneExpiredAllyGifts,
    settleAllyGift,
} from '../assets/scripts/core/systems/diplomacy/AllyGiftBoost';

const NEUTRAL_PERSONALITY = { greed: 50, charm: 50 };
const GREEDY_CHARMING = { greed: 80, charm: 80 };

export function createAllyGiftBoostSuite(): TestSuite {
    const suite = new TestSuite('AllyGiftBoost');

    suite.test('JSON 數值：like +0.10、neutral +0.05、dislike −0.02、上限 0.15、一季有效', () => {
        const t = allyGiftTuning();
        assert.equals(0.10, t.toneTerm.like);
        assert.equals(0.05, t.toneTerm.neutral);
        assert.equals(-0.02, t.toneTerm.dislike);
        assert.equals(0.15, t.termCap);
        assert.equals(1, t.durationSeasons);
    });

    suite.test('反應加成：無個性修正時 like／neutral／dislike 依 JSON', () => {
        assert.equals(0.10, computeAllyGiftTerm('like', NEUTRAL_PERSONALITY));
        assert.equals(0.05, computeAllyGiftTerm('neutral', NEUTRAL_PERSONALITY));
        assert.equals(-0.02, computeAllyGiftTerm('dislike', NEUTRAL_PERSONALITY));
    });

    suite.test('個性小幅修正：貪財與好排場都達門檻時各乘 ×1.1（疊乘 ×1.21），dislike 不放大', () => {
        assert.equals(0.121, computeAllyGiftTerm('like', GREEDY_CHARMING));
        assert.equals(0.0605, computeAllyGiftTerm('neutral', GREEDY_CHARMING));
        assert.equals(-0.02, computeAllyGiftTerm('dislike', GREEDY_CHARMING));
    });

    suite.test('個性只達單一門檻時只乘一次', () => {
        assert.equals(0.11, computeAllyGiftTerm('like', { greed: 70, charm: 59 }));
        assert.equals(0.11, computeAllyGiftTerm('like', { greed: 69, charm: 60 }));
    });

    suite.test('上限：同季多件禮物加總不超過 0.15', () => {
        let state = EMPTY_ALLY_GIFT_STATE;
        for (let i = 0; i < 3; i++) {
            state = attachAllyGift(state, { nationId: 'liu_bei', season: 10, tone: 'like', personality: GREEDY_CHARMING });
        }
        assert.equals(0.15, allyGiftTermFor(state, 'liu_bei', 10));
    });

    suite.test('下限：只有討厭的禮物時不低於 −0.02', () => {
        let state = EMPTY_ALLY_GIFT_STATE;
        state = attachAllyGift(state, { nationId: 'cao_cao', season: 10, tone: 'dislike', personality: NEUTRAL_PERSONALITY });
        state = attachAllyGift(state, { nationId: 'cao_cao', season: 10, tone: 'dislike', personality: NEUTRAL_PERSONALITY });
        assert.equals(-0.02, allyGiftTermFor(state, 'cao_cao', 10));
    });

    suite.test('各盟友獨立：送給甲不影響乙', () => {
        const state = attachAllyGift(EMPTY_ALLY_GIFT_STATE, { nationId: 'liu_bei', season: 10, tone: 'like', personality: NEUTRAL_PERSONALITY });
        assert.equals(0.10, allyGiftTermFor(state, 'liu_bei', 10));
        assert.equals(0, allyGiftTermFor(state, 'sun_quan', 10));
    });

    suite.test('一季有效：過季後加成歸零，prune 會移除', () => {
        const state = attachAllyGift(EMPTY_ALLY_GIFT_STATE, { nationId: 'liu_bei', season: 10, tone: 'like', personality: NEUTRAL_PERSONALITY });
        assert.equals(0.10, allyGiftTermFor(state, 'liu_bei', 10));
        assert.equals(0, allyGiftTermFor(state, 'liu_bei', 11));
        assert.equals(0, pruneExpiredAllyGifts(state, 11).pending.length);
        assert.equals(1, pruneExpiredAllyGifts(state, 10).pending.length);
    });

    suite.test('結算：拒絕則退還禮物，答應則消耗', () => {
        const state = attachAllyGift(EMPTY_ALLY_GIFT_STATE, { nationId: 'liu_bei', season: 10, tone: 'neutral', personality: NEUTRAL_PERSONALITY });
        const refused = settleAllyGift(state, 'liu_bei', 10, false);
        assert.equals(1, refused.refunded.length);
        assert.equals(0, refused.state.pending.length);
        const accepted = settleAllyGift(state, 'liu_bei', 10, true);
        assert.equals(0, accepted.refunded.length);
        assert.equals(0, accepted.state.pending.length);
    });

    suite.test('AllyGiftTermReader 小介面讀到的值與 allyGiftTermFor 一致', () => {
        const state = attachAllyGift(EMPTY_ALLY_GIFT_STATE, { nationId: 'liu_bei', season: 10, tone: 'like', personality: GREEDY_CHARMING });
        const reader = createAllyGiftTermReader(() => state);
        assert.equals(0.121, reader.giftTermFor('liu_bei', 10));
        assert.equals(0, reader.giftTermFor('liu_bei', 12));
    });

    suite.test('不修改傳入的 state（回傳新物件）', () => {
        const before = EMPTY_ALLY_GIFT_STATE;
        const after = attachAllyGift(before, { nationId: 'liu_bei', season: 10, tone: 'like', personality: NEUTRAL_PERSONALITY });
        assert.equals(0, before.pending.length);
        assert.equals(1, after.pending.length);
    });

    return suite;
}
