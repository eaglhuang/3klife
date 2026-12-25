/**
 * FishingMiniGameRules — 釣魚打工小遊戲的純邏輯測試：三種結算、30 秒上限、中途離開（null）。
 * 全部用固定種子真實跑規則，咬鉤時間由 fishingBites(seed) 取得。
 */
import { TestSuite, assert as A } from './TestRunner';
import {
    FISHING_RULES, createFishingRun, fishingBites, fishingGrade, fishingPoints, runFishingRules,
    swingFishing, tickFishing,
} from '../assets/scripts/core/life/work/FishingMiniGameRules';
import type { WorkMiniOp } from '../assets/scripts/core/life/work/WorkMiniGameRules';

/** 參數順序：實際值在前、期望值在後 */
const assert = { equals: (actual: unknown, expected: unknown) => A.equals(expected, actual), isTrue: A.isTrue };

const SEED = 'test-seed-fish-1';
const BITES = fishingBites(SEED);

function reel(t: number): WorkMiniOp {
    return { t, kind: 'swing' };
}

/** 依每次咬鉤給定相對偏移（毫秒）；null 表示不收竿 */
function reelsFor(offsets: Array<number | null>): WorkMiniOp[] {
    const ops: WorkMiniOp[] = [];
    offsets.forEach((off, i) => {
        if (off === null) return;
        ops.push(reel(BITES[i] + off));
    });
    return ops;
}

export function createFishingMiniGameRulesSuite(): TestSuite {
    const suite = new TestSuite('FishingMiniGameRules（釣魚打工小遊戲）');

    suite.test('咬鉤時間：三次、遞增、落在設定範圍內，同種子一致、不同種子不同', () => {
        assert.equals(BITES.length, FISHING_RULES.bites);
        assert.isTrue(BITES[0] >= FISHING_RULES.firstBiteMinMs && BITES[0] <= FISHING_RULES.firstBiteMaxMs);
        for (let i = 1; i < BITES.length; i++) {
            const gap = BITES[i] - BITES[i - 1];
            assert.isTrue(gap >= FISHING_RULES.gapMinMs && gap <= FISHING_RULES.gapMaxMs);
        }
        assert.equals(JSON.stringify(fishingBites(SEED)), JSON.stringify(BITES));
        assert.isTrue(JSON.stringify(fishingBites(SEED)) !== JSON.stringify(fishingBites('other-fish-seed')));
        assert.isTrue(BITES[BITES.length - 1] < FISHING_RULES.timeLimitMs);
    });

    suite.test('結算 grade 2：三次全部咬鉤時收竿（6 分）', () => {
        assert.equals(runFishingRules(SEED, reelsFor([0, 0, 0]))?.grade, 2);
    });

    suite.test('結算 grade 2 門檻：完美兩次＋視窗內一次（5 分）', () => {
        // 視窗內但非完美：咬鉤後 600 毫秒（> 完美半寬 200、≤ 視窗 1000）
        assert.equals(runFishingRules(SEED, reelsFor([0, 0, 600]))?.grade, 2);
    });

    suite.test('結算 grade 1：完美一次＋稍早一次＋沒收竿一次（3 分）', () => {
        // 咬鉤前 300 毫秒（≥ -earlyMs 400、非完美）算 1 分
        assert.equals(runFishingRules(SEED, reelsFor([0, -300, null]))?.grade, 1);
    });

    suite.test('結算 grade 0：完美一次、其餘沒收竿（2 分）', () => {
        assert.equals(runFishingRules(SEED, reelsFor([0, null, null]))?.grade, 0);
    });

    suite.test('超過視窗才收竿：該次咬鉤記 0 分，之後的咬鉤照常結算', () => {
        // 第一次咬鉤後 1500 毫秒才收（超過視窗 1000）→ 第一次 0 分；第二、三次完美 → 4 分 → grade 1
        const ops: WorkMiniOp[] = [reel(BITES[0] + 1500), reel(BITES[1]), reel(BITES[2])];
        assert.equals(runFishingRules(SEED, ops)?.grade, 1);
    });

    suite.test('咬鉤前太早收竿忽略，不消耗咬鉤；之後照常得分', () => {
        // 咬鉤前 1000 毫秒（早於 earlyMs）按的忽略，接著在咬鉤時收竿
        const ops: WorkMiniOp[] = [reel(BITES[0] - 1000), ...reelsFor([0, 0, 0])];
        assert.equals(runFishingRules(SEED, ops)?.grade, 2);
    });

    suite.test('30 秒上限：全部在 30 秒後收竿，視同超時，grade 0', () => {
        const late: WorkMiniOp[] = [];
        for (let i = 0; i < FISHING_RULES.bites; i++) late.push(reel(FISHING_RULES.timeLimitMs + i * 100));
        assert.equals(runFishingRules(SEED, late)?.grade, 0);
    });

    suite.test('30 秒上限：恰好第 30 秒的收竿不算，之前的算', () => {
        // 前兩次完美（4 分），第三次落在第 30 秒（不算）→ 4 分，grade 1
        const ops = reelsFor([0, 0, null]);
        ops.push(reel(FISHING_RULES.timeLimitMs));
        assert.equals(runFishingRules(SEED, ops)?.grade, 1);
    });

    suite.test('中途離開回傳 null（不扣次數）', () => {
        const ops = reelsFor([0, null, null]);
        ops.push({ t: BITES[1] - 500, kind: 'leave' });
        assert.equals(runFishingRules(SEED, ops), null);
        assert.equals(runFishingRules(SEED, [{ t: 0, kind: 'leave' }]), null);
    });

    suite.test('遊戲已結束後的離開不影響結算', () => {
        const ops = reelsFor([0, 0, 0]);
        ops.push({ t: FISHING_RULES.timeLimitMs - 1, kind: 'leave' });
        assert.equals(runFishingRules(SEED, ops)?.grade, 2);
    });

    suite.test('30 秒後才離開，視同已超時結算（不是 null）', () => {
        const ops: WorkMiniOp[] = [{ t: FISHING_RULES.timeLimitMs + 1, kind: 'leave' }];
        assert.equals(runFishingRules(SEED, ops)?.grade, 0);
    });

    suite.test('單次得分邊界：完美半寬 ±200 得 2、201 得 1；稍早 -400 得 1、-401 得 0；視窗 +1000 得 1、+1001 得 0', () => {
        const b = 10000;
        assert.equals(fishingPoints(b + 200, b), 2);
        assert.equals(fishingPoints(b - 200, b), 2);
        assert.equals(fishingPoints(b + 201, b), 1);
        assert.equals(fishingPoints(b - 201, b), 1);
        assert.equals(fishingPoints(b - 400, b), 1);
        assert.equals(fishingPoints(b - 401, b), 0);
        assert.equals(fishingPoints(b + 1000, b), 1);
        assert.equals(fishingPoints(b + 1001, b), 0);
    });

    suite.test('早按邊界：咬鉤前 400 毫秒（含）接受得 1 分，401 毫秒忽略且不消耗咬鉤', () => {
        // 第一次 -400 得 1 分，第二、三次完美 → 1+2+2 = 5 → grade 2
        assert.equals(runFishingRules(SEED, [reel(BITES[0] - 400), reel(BITES[1]), reel(BITES[2])])?.grade, 2);
        // 第一次 -401 被忽略，之後直接在咬鉤時收 → 第一次仍可用，三次完美 → grade 2
        assert.equals(runFishingRules(SEED, [reel(BITES[0] - 401), reel(BITES[0]), reel(BITES[1]), reel(BITES[2])])?.grade, 2);
        // 只剩 -400 的 1 分加兩次沒收 → 1 分 → grade 0
        assert.equals(runFishingRules(SEED, [reel(BITES[0] - 400)])?.grade, 0);
    });

    suite.test('視窗邊界：咬鉤後 1000 毫秒仍得 1 分，1001 毫秒該次為 0 分', () => {
        // 1000：1 + 2 + 2 = 5 → grade 2
        assert.equals(runFishingRules(SEED, [reel(BITES[0] + 1000), reel(BITES[1]), reel(BITES[2])])?.grade, 2);
        // 1001：0 + 2 + 2 = 4 → grade 1
        assert.equals(runFishingRules(SEED, [reel(BITES[0] + 1001), reel(BITES[1]), reel(BITES[2])])?.grade, 1);
    });

    suite.test('超量操作：同一次咬鉤連收 5 下只有第一下計分，之後的早收被忽略', () => {
        const ops = [reel(BITES[0]), reel(BITES[0]), reel(BITES[0]), reel(BITES[0]), reel(BITES[0])];
        // 2 分 → grade 0
        assert.equals(runFishingRules(SEED, ops)?.grade, 0);
        // 再補上第二、三次完美 → 2+2+2 = 6 → grade 2
        assert.equals(runFishingRules(SEED, [...ops, reel(BITES[1]), reel(BITES[2])])?.grade, 2);
    });

    suite.test('超量操作：三次全部結算後的收竿與 30 秒後的操作全部忽略（仍 grade 2）', () => {
        const ops = reelsFor([0, 0, 0]);
        for (let i = 0; i < 20; i++) ops.push(reel(BITES[2] + 2000 + i * 100));
        assert.equals(runFishingRules(SEED, ops)?.grade, 2);
    });

    suite.test('亂序輸入：操作倒序傳入，結果與依時間排序相同', () => {
        const ops = reelsFor([0, -300, 600]);
        const reversed = ops.slice().reverse();
        assert.equals(JSON.stringify(runFishingRules(SEED, reversed)), JSON.stringify(runFishingRules(SEED, ops)));
    });

    suite.test('中途離開邊界：第一次咬鉤前離開為 null；咬鉤未結算前（視窗內）離開為 null', () => {
        assert.equals(runFishingRules(SEED, [{ t: BITES[0] - 1, kind: 'leave' }]), null);
        assert.equals(runFishingRules(SEED, [reel(BITES[0]), { t: BITES[1] - 1, kind: 'leave' }]), null);
    });

    suite.test('邊界：恰好 30 秒離開視同超時（非 null），三次全中 → grade 2', () => {
        const ops = reelsFor([0, 0, 0]);
        ops.push({ t: FISHING_RULES.timeLimitMs, kind: 'leave' });
        assert.equals(runFishingRules(SEED, ops)?.grade, 2);
    });

    suite.test('可重現：同種子、同操作重跑 50 次結果一致；20 個種子咬鉤時間穩定且落在範圍內', () => {
        const ops = reelsFor([0, -300, null]);
        const first = JSON.stringify(runFishingRules(SEED, ops));
        for (let i = 0; i < 50; i++) assert.equals(JSON.stringify(runFishingRules(SEED, ops)), first);
        for (let k = 0; k < 20; k++) {
            const seed = `fish-seed-${k}`;
            const a = fishingBites(seed);
            assert.equals(JSON.stringify(a), JSON.stringify(fishingBites(seed)));
            assert.isTrue(a[0] >= FISHING_RULES.firstBiteMinMs && a[0] <= FISHING_RULES.firstBiteMaxMs);
            assert.isTrue(a[2] < FISHING_RULES.timeLimitMs);
        }
    });

    suite.test('即時版與批次版結果一致：同種子同操作序列得同一 grade', () => {
        const cases: Array<Array<number | null>> = [
            [0, 0, 0], [0, 0, 600], [0, -300, null], [0, null, null], [null, 0, 0], [0, 0, 1500],
        ];
        for (const offs of cases) {
            const ops = reelsFor(offs);
            const batch = runFishingRules(SEED, ops)?.grade;
            const run = createFishingRun(SEED);
            for (let t = 0; t <= FISHING_RULES.timeLimitMs; t += 50) {
                tickFishing(run, t);
                const op = ops.find((o) => o.t >= t && o.t < t + 50);
                if (op) swingFishing(run, op.t);
                if (run.endMs !== null) break;
            }
            tickFishing(run, FISHING_RULES.timeLimitMs);
            assert.equals(fishingGrade(run.score), batch);
        }
    });

    suite.test('即時版：咬鉤前太早收竿忽略；視窗過了不能補收', () => {
        const run = createFishingRun(SEED);
        assert.isTrue(!swingFishing(run, BITES[0] - 1000));
        assert.equals(run.score, 0);
        tickFishing(run, BITES[0] + FISHING_RULES.windowMs + 1);
        assert.equals(run.k, 1);
        assert.isTrue(!swingFishing(run, BITES[0] + FISHING_RULES.windowMs + 2));
        assert.equals(run.score, 0);
    });

    return suite;
}
