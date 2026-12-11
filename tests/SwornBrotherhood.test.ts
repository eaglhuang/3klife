/**
 * SwornBrotherhood.test.ts — 結拜（桃園式）純邏輯 headless 測試。
 *
 * Unity 對照：EditMode 測試，逐條驗資格判定、流程狀態、戰場加成、忠誠鎖定與讀檔正規化。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_SWORN_TUNING,
    SWORN_SAVE_VERSION,
    acceptSworn,
    applyLoyaltyDelta,
    computeSwornBattleBonus,
    createEmptySwornState,
    declineSworn,
    evaluateSwornEligibility,
    isLoyaltyLocked,
    normalizeSwornState,
    normalizeSwornTuning,
    pickSwornRelay,
    proposeSworn,
    serializeSwornState,
    swornAffinityKey,
    type SwornAffinityTable,
    type SwornCandidate,
    type SwornState,
} from '../assets/scripts/core/systems/relationship/SwornBrotherhood';

const TUNING_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'relationship', 'sworn-tuning.json');
const JSON_TUNING = normalizeSwornTuning(JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')));
const THRESHOLD = 60;

const LIU: SwornCandidate = { generalId: 'G_LIU', rarity: 'SR', personality: 'gentle' };
const GUAN: SwornCandidate = { generalId: 'G_GUAN', rarity: 'SR', personality: 'brave' };
const ZHANG: SwornCandidate = { generalId: 'G_ZHANG', rarity: 'R', personality: 'bold' };

function affinityOf(pairs: [string, string, number][]): SwornAffinityTable {
    const t: Record<string, number> = {};
    for (const [a, b, v] of pairs) t[swornAffinityKey(a, b)] = v;
    return t;
}

const HIGH_AFFINITY = affinityOf([
    ['G_LIU', 'G_GUAN', 80],
    ['G_LIU', 'G_ZHANG', 75],
    ['G_GUAN', 'G_ZHANG', 70],
]);

/** 結拜成立的狀態，供後續效果測試用 */
function formedState(members: SwornCandidate[] = [LIU, GUAN, ZHANG]): SwornState {
    const proposed = proposeSworn(createEmptySwornState(), members, HIGH_AFFINITY, THRESHOLD, DEFAULT_SWORN_TUNING, 'GREEN_PLUM');
    assert.isDefined(proposed.pactId);
    let state = proposed.state;
    for (const m of members.slice(1)) {
        state = acceptSworn(state, proposed.pactId!, m.generalId, 10).state;
    }
    return state;
}

export function createSwornBrotherhoodSuite(): TestSuite {
    const suite = new TestSuite('SwornBrotherhood (結拜純邏輯)');

    // --- 數值 ---

    suite.test('JSON 數值檔可讀入，與程式預設一致', () => {
        assert.equals(DEFAULT_SWORN_TUNING.affinityThreshold, JSON_TUNING.affinityThreshold);
        assert.equals(DEFAULT_SWORN_TUNING.maxMembers, JSON_TUNING.maxMembers);
        assert.equals(DEFAULT_SWORN_TUNING.relayCooldownTicks, JSON_TUNING.relayCooldownTicks);
        assert.equals(DEFAULT_SWORN_TUNING.relayKinds.length, JSON_TUNING.relayKinds.length);
    });

    suite.test('數值壞值退回預設；人數上限硬性卡在 3', () => {
        const t = normalizeSwornTuning({ maxMembers: 9, minMembers: 1, sameFieldRange: -2, relayKinds: [] });
        assert.equals(3, t.maxMembers);
        assert.equals(2, t.minMembers);
        assert.equals(DEFAULT_SWORN_TUNING.sameFieldRange, t.sameFieldRange);
        assert.equals(DEFAULT_SWORN_TUNING.relayKinds.length, t.relayKinds.length);
    });

    // --- 資格判定 ---

    suite.test('資格：好感全部達門檻、性格相容、人數 3 → 通過', () => {
        const r = evaluateSwornEligibility([LIU, GUAN, ZHANG], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, createEmptySwornState(), 'GREEN_PLUM');
        assert.isTrue(r.ok);
        assert.equals(70, r.lowestAffinity);
    });

    suite.test('資格：任一對好感低於門檻 → AFFINITY_LOW（門檻由參數傳入，不讀別處）', () => {
        const aff = affinityOf([['G_LIU', 'G_GUAN', 59], ['G_LIU', 'G_ZHANG', 90], ['G_GUAN', 'G_ZHANG', 90]]);
        const r = evaluateSwornEligibility([LIU, GUAN], aff, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isFalse(r.ok);
        assert.isTrue(r.reasons.includes('AFFINITY_LOW'));
        // 同一組，只把門檻調低就過
        const r2 = evaluateSwornEligibility([LIU, GUAN], aff, 50, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(r2.ok);
    });

    suite.test('資格：性格衝突（ambitious × righteous）→ PERSONALITY_CLASH，順序無關', () => {
        const a: SwornCandidate = { generalId: 'G_A', personality: 'righteous' };
        const b: SwornCandidate = { generalId: 'G_B', personality: 'ambitious' };
        const aff = affinityOf([['G_A', 'G_B', 99]]);
        const r = evaluateSwornEligibility([a, b], aff, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(r.reasons.includes('PERSONALITY_CLASH'));
    });

    suite.test('資格：缺性格標籤視為相容', () => {
        const a: SwornCandidate = { generalId: 'G_A' };
        const b: SwornCandidate = { generalId: 'G_B', personality: 'ambitious' };
        const aff = affinityOf([['G_A', 'G_B', 99]]);
        const r = evaluateSwornEligibility([a, b], aff, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(r.ok);
    });

    suite.test('資格：人數上限 3（四人拒絕）、不足 2 人拒絕', () => {
        const four: SwornCandidate[] = [LIU, GUAN, ZHANG, { generalId: 'G_X', personality: 'calm' }];
        const r4 = evaluateSwornEligibility(four, HIGH_AFFINITY, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(r4.reasons.includes('TOO_MANY'));
        const r1 = evaluateSwornEligibility([LIU], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(r1.reasons.includes('TOO_FEW'));
    });

    suite.test('資格：重複武將 → DUPLICATE', () => {
        const r = evaluateSwornEligibility([LIU, LIU], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(r.reasons.includes('DUPLICATE'));
    });

    suite.test('資格：SSR／UR 必須有酒；其他稀有度不用酒', () => {
        const ssr: SwornCandidate = { generalId: 'G_LIU', rarity: 'SSR', personality: 'gentle' };
        const noWine = evaluateSwornEligibility([ssr, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(noWine.reasons.includes('NEED_WINE'));
        const withWine = evaluateSwornEligibility([ssr, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, createEmptySwornState(), 'DUKANG_WINE');
        assert.isTrue(withWine.ok);
        const plain = evaluateSwornEligibility([LIU, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, createEmptySwornState(), null);
        assert.isTrue(plain.ok);
    });

    suite.test('資格：已在結拜中的武將不能再結拜（一人一組）', () => {
        const state = formedState([LIU, GUAN]);
        const r = evaluateSwornEligibility([ZHANG, LIU], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, state, 'GREEN_PLUM');
        assert.isTrue(r.reasons.includes('ALREADY_IN_PACT'));
    });

    // --- 流程狀態 ---

    suite.test('流程：發起 → 全員同意後成立（SWORN），發起人自動同意', () => {
        const p = proposeSworn(createEmptySwornState(), [LIU, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, 'GREEN_PLUM');
        assert.isTrue(p.eligibility.ok);
        assert.equals('OFFERED', p.state.pacts[0].status);
        assert.equals(1, p.state.pacts[0].acceptedIds.length);
        const a = acceptSworn(p.state, p.pactId!, 'G_GUAN', 42);
        assert.equals('SWORN', a.outcome);
        assert.equals('SWORN', a.state.pacts[0].status);
        assert.equals(42, a.state.pacts[0].formedTick);
    });

    suite.test('流程：三人結拜需要三人都同意，中途狀態為 WAITING', () => {
        const p = proposeSworn(createEmptySwornState(), [LIU, GUAN, ZHANG], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, 'GREEN_PLUM');
        const a1 = acceptSworn(p.state, p.pactId!, 'G_GUAN', 1);
        assert.equals('WAITING', a1.outcome);
        const a2 = acceptSworn(a1.state, p.pactId!, 'G_ZHANG', 2);
        assert.equals('SWORN', a2.outcome);
    });

    suite.test('流程：非成員、重複同意、不存在的邀約都不改狀態', () => {
        const p = proposeSworn(createEmptySwornState(), [LIU, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, 'GREEN_PLUM');
        assert.equals('NOT_MEMBER', acceptSworn(p.state, p.pactId!, 'G_OUT', 1).outcome);
        assert.equals('ALREADY_ACCEPTED', acceptSworn(p.state, p.pactId!, 'G_LIU', 1).outcome);
        assert.equals('NOT_FOUND', acceptSworn(p.state, 'NOPE', 'G_GUAN', 1).outcome);
    });

    suite.test('流程：婉拒撤銷邀約、回到無結拜；已成立的不能婉拒', () => {
        const p = proposeSworn(createEmptySwornState(), [LIU, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, 'GREEN_PLUM');
        const declined = declineSworn(p.state, p.pactId!, 'G_GUAN');
        assert.equals(0, declined.pacts.length);
        const formed = formedState([LIU, GUAN]);
        assert.equals(formed.pacts.length, declineSworn(formed, formed.pacts[0].pactId, 'G_LIU').pacts.length);
    });

    suite.test('流程：資格不通過時 propose 不產生邀約', () => {
        const p = proposeSworn(createEmptySwornState(), [LIU, GUAN], affinityOf([]), THRESHOLD, JSON_TUNING, 'GREEN_PLUM');
        assert.isFalse(p.eligibility.ok);
        assert.equals(null, p.pactId);
        assert.equals(0, p.state.pacts.length);
    });

    // --- 結拜後效果 ---

    suite.test('忠誠鎖定：結拜成立後負值忽略，正值照加，上限夾在 loyaltyMax', () => {
        const state = formedState();
        assert.isTrue(isLoyaltyLocked(state, 'G_LIU'));
        assert.equals(50, applyLoyaltyDelta(state, 'G_LIU', 50, -20, JSON_TUNING));
        assert.equals(60, applyLoyaltyDelta(state, 'G_LIU', 50, 10, JSON_TUNING));
        assert.equals(JSON_TUNING.loyaltyMax, applyLoyaltyDelta(state, 'G_LIU', 95, 30, JSON_TUNING));
    });

    suite.test('忠誠鎖定只對成立後的成員生效；OFFERED 與非成員不鎖', () => {
        const offered = proposeSworn(createEmptySwornState(), [LIU, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, 'GREEN_PLUM').state;
        assert.isFalse(isLoyaltyLocked(offered, 'G_LIU'));
        assert.equals(30, applyLoyaltyDelta(offered, 'G_LIU', 50, -20, JSON_TUNING));
        assert.isFalse(isLoyaltyLocked(formedState(), 'G_OUTSIDER'));
        assert.equals(30, applyLoyaltyDelta(formedState(), 'G_OUTSIDER', 50, -20, JSON_TUNING));
    });

    suite.test('同場加成：距離 ≤3 的兄弟每人加攻防；超出距離不計；最多計 2 人', () => {
        const state = formedState();
        const near = computeSwornBattleBonus(state, 'G_LIU', {
            G_LIU: { x: 5, y: 5 },
            G_GUAN: { x: 7, y: 6 },
            G_ZHANG: { x: 2, y: 5 },
        }, JSON_TUNING);
        assert.equals(2 * JSON_TUNING.attackPctPerBrother, near.attackPct);
        assert.equals(2 * JSON_TUNING.defensePctPerBrother, near.defensePct);

        const far = computeSwornBattleBonus(state, 'G_LIU', {
            G_LIU: { x: 5, y: 5 },
            G_GUAN: { x: 9, y: 5 },
            G_ZHANG: { x: 5, y: 9 },
        }, JSON_TUNING);
        assert.equals(0, far.attackPct);
        assert.equals(0, far.brotherIds.length);
    });

    suite.test('同場加成：未成立或缺位置的武將沒有加成', () => {
        const offered = proposeSworn(createEmptySwornState(), [LIU, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, 'GREEN_PLUM').state;
        const b = computeSwornBattleBonus(offered, 'G_LIU', { G_LIU: { x: 0, y: 0 }, G_GUAN: { x: 0, y: 0 } }, JSON_TUNING);
        assert.equals(0, b.attackPct);
        const c = computeSwornBattleBonus(formedState([LIU, GUAN]), 'G_LIU', { G_LIU: { x: 0, y: 0 } }, JSON_TUNING);
        assert.equals(0, c.attackPct);
    });

    suite.test('互相傳話：結拜成員可傳給兄弟；冷卻內不重複傳；收信人不是自己', () => {
        const state = formedState([LIU, GUAN]);
        const r1 = pickSwornRelay(state, 'G_LIU', 100, JSON_TUNING);
        assert.isDefined(r1.message);
        assert.equals('G_GUAN', r1.message!.toId);
        assert.isTrue(r1.message!.textKey.startsWith('SWORN.RELAY.'));
        const cooled = pickSwornRelay(r1.state, 'G_LIU', 100 + JSON_TUNING.relayCooldownTicks - 1, JSON_TUNING);
        assert.equals(null, cooled.message);
        const again = pickSwornRelay(r1.state, 'G_LIU', 100 + JSON_TUNING.relayCooldownTicks, JSON_TUNING);
        assert.isDefined(again.message);
    });

    suite.test('互相傳話：非結拜成員或尚未成立時沒有訊息', () => {
        assert.equals(null, pickSwornRelay(formedState([LIU, GUAN]), 'G_OUTSIDER', 1, JSON_TUNING).message);
        const offered = proposeSworn(createEmptySwornState(), [LIU, GUAN], HIGH_AFFINITY, THRESHOLD, JSON_TUNING, 'GREEN_PLUM').state;
        assert.equals(null, pickSwornRelay(offered, 'G_LIU', 1, JSON_TUNING).message);
    });

    // --- 存讀檔 ---

    suite.test('存讀檔：序列化後讀回完全一致', () => {
        const state = formedState();
        const saved = JSON.parse(JSON.stringify(serializeSwornState(state)));
        assert.equals(JSON.stringify(state), JSON.stringify(normalizeSwornState(saved)));
        assert.equals(SWORN_SAVE_VERSION, saved.version);
    });

    suite.test('讀檔：壞資料不丟例外，無效項目被丟掉', () => {
        assert.equals(0, normalizeSwornState(null).pacts.length);
        assert.equals(0, normalizeSwornState('oops').pacts.length);
        assert.equals(0, normalizeSwornState({ pacts: 'x' }).pacts.length);
        const dirty = normalizeSwornState({
            pacts: [
                { pactId: '', memberIds: ['A', 'B'], status: 'SWORN' },
                { pactId: 'P1', memberIds: ['A'], status: 'SWORN' },
                { pactId: 'P2', memberIds: ['A', 'B'], status: 'BROKEN' },
                { pactId: 'P3', memberIds: ['A', 'A', 'B'], status: 'OFFERED', acceptedIds: ['A', 'Z'] },
            ],
        });
        assert.equals(1, dirty.pacts.length);
        assert.equals(2, dirty.pacts[0].memberIds.length);
        assert.equals(1, dirty.pacts[0].acceptedIds.length);
    });

    suite.test('讀檔：成員上限 3、同一武將不能同時屬於兩組、SWORN 的同意名單補滿', () => {
        const s = normalizeSwornState({
            pacts: [
                { pactId: 'P1', memberIds: ['A', 'B', 'C', 'D'], status: 'SWORN', formedTick: 5 },
                { pactId: 'P2', memberIds: ['C', 'E'], status: 'OFFERED', acceptedIds: ['C'] },
                { pactId: 'P3', memberIds: ['F', 'G'], status: 'SWORN' },
            ],
        });
        assert.equals(2, s.pacts.length);
        assert.equals(3, s.pacts[0].memberIds.length);
        assert.equals(3, s.pacts[0].acceptedIds.length);
        assert.equals('P3', s.pacts[1].pactId);
        assert.equals(0, s.pacts[1].formedTick);
    });

    return suite;
}
