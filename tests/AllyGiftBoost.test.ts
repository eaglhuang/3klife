/**
 * AllyGiftBoost.test.ts — 盟軍附禮換答應率純邏輯單元測試：反應加成、個性修正、上限下限、退還、一季有效。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { AidNationInput, AllyAidTuning, rollAidResponse } from '../assets/scripts/core/systems/AllyAidDecision';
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

const NEUTRAL_PERSONALITY = { greed: 50, honor: 50 };
const GREEDY_HONORABLE = { greed: 80, honor: 85 };
const AID_TUNING_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage', 'ally-aid-tuning.json');

function loadAidTuning(): AllyAidTuning {
    return JSON.parse(fs.readFileSync(AID_TUNING_PATH, 'utf8')) as AllyAidTuning;
}

/** 送禮派兵測試用盟友：中性個性、有可派武將、兵力充足，機率落在 pMin～pMax 之間不被夾。 */
function aidNation(): AidNationInput {
    return {
        nationId: 'shu',
        relation: 50,
        personality: { aggression: 50, honor: 50, caution: 50 },
        troops: 3000,
        busyAtWar: false,
        recentLoss: false,
        pestersThisSeason: 0,
        officers: [{ generalId: 'g1', power: 800, blocked: false }],
    };
}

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

    suite.test('JSON 個性數值：貪財 ≥70 ×1.3、重信 ≥80 ×0.7', () => {
        const t = allyGiftTuning();
        assert.equals(70, t.greedThreshold);
        assert.equals(130, t.greedMultPct);
        assert.equals(80, t.honorThreshold);
        assert.equals(70, t.honorMultPct);
    });

    suite.test('個性修正：貪財與重信都達門檻時疊乘（×1.3×0.7＝×0.91），dislike 不受影響', () => {
        assert.equals(0.091, computeAllyGiftTerm('like', GREEDY_HONORABLE));
        assert.equals(0.0455, computeAllyGiftTerm('neutral', GREEDY_HONORABLE));
        assert.equals(-0.02, computeAllyGiftTerm('dislike', GREEDY_HONORABLE));
    });

    suite.test('個性只達單一門檻時只套用一次', () => {
        assert.equals(0.13, computeAllyGiftTerm('like', { greed: 70, honor: 79 }));
        assert.equals(0.07, computeAllyGiftTerm('like', { greed: 69, honor: 80 }));
        assert.equals(0.035, computeAllyGiftTerm('neutral', { greed: 50, honor: 90 }));
    });

    suite.test('上限：同季多件禮物加總不超過 0.15', () => {
        let state = EMPTY_ALLY_GIFT_STATE;
        for (let i = 0; i < 3; i++) {
            state = attachAllyGift(state, { nationId: 'liu_bei', season: 10, tone: 'like', personality: GREEDY_HONORABLE });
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
        const state = attachAllyGift(EMPTY_ALLY_GIFT_STATE, { nationId: 'liu_bei', season: 10, tone: 'like', personality: GREEDY_HONORABLE });
        const reader = createAllyGiftTermReader(() => state);
        assert.equals(0.091, reader.giftTermFor('liu_bei', 10));
        assert.equals(0, reader.giftTermFor('liu_bei', 12));
    });

    suite.test('不修改傳入的 state（回傳新物件）', () => {
        const before = EMPTY_ALLY_GIFT_STATE;
        const after = attachAllyGift(before, { nationId: 'liu_bei', season: 10, tone: 'like', personality: NEUTRAL_PERSONALITY });
        assert.equals(0, before.pending.length);
        assert.equals(1, after.pending.length);
    });

    suite.test('派兵決策：有送禮時答應機率在計算前加上 giftTerm；無送禮為基準', () => {
        const aidT = loadAidTuning();
        const n = aidNation();
        const base = rollAidResponse({ battleId: 'W-1', nation: n, cooldowns: {}, season: 10, tuning: aidT }).chance;
        const state = attachAllyGift(EMPTY_ALLY_GIFT_STATE, { nationId: 'shu', season: 10, tone: 'like', personality: NEUTRAL_PERSONALITY });
        const gifted = rollAidResponse({
            battleId: 'W-1', nation: n, cooldowns: {}, season: 10, tuning: aidT,
            bonuses: { gifts: createAllyGiftTermReader(() => state) },
        }).chance;
        assert.inRange(gifted - base, 0.0999, 0.1001, '一般個性的 like 加 0.10');
    });

    suite.test('派兵決策：honor ≥ 80 的送禮加成為 ×0.7（like → 0.07）', () => {
        const aidT = loadAidTuning();
        const n = aidNation();
        const base = rollAidResponse({ battleId: 'W-2', nation: n, cooldowns: {}, season: 10, tuning: aidT }).chance;
        const state = attachAllyGift(EMPTY_ALLY_GIFT_STATE, { nationId: 'shu', season: 10, tone: 'like', personality: { greed: 50, honor: 80 } });
        const gifted = rollAidResponse({
            battleId: 'W-2', nation: n, cooldowns: {}, season: 10, tuning: aidT,
            bonuses: { gifts: createAllyGiftTermReader(() => state) },
        }).chance;
        assert.inRange(gifted - base, 0.0699, 0.0701, 'honor 80 → 0.10 × 0.7 = 0.07');
    });

    return suite;
}
