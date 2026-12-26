/**
 * WorkMiniGameRules — 鐵匠打工小遊戲的純邏輯測試：三種結算、30 秒上限、中途離開（null）。
 */
import { TestSuite, assert as A } from './TestRunner';
import { SMITHY_RULES, createSmithyRun, markerAt, runSmithyRules, smithyCenters, swingPoints, swingSmithy, type WorkMiniOp } from '../assets/scripts/core/life/work/WorkMiniGameRules';

/** 參數順序：實際值在前、期望值在後 */
const assert = { equals: (actual: unknown, expected: unknown) => A.equals(expected, actual), isTrue: A.isTrue };

const SEED = 'test-seed-1';
const PERIOD = SMITHY_RULES.periodMs;

/** 第 i 下、標記位置為 p（0～1）的時刻：i 下各在自己的一個週期內，間隔足夠 */
function strikeAt(i: number, p: number): number {
    return i * PERIOD + p * (PERIOD / 2);
}

/** 依每下目標區中心，各下給定 offset（相對中心）；"miss" 為必定沒敲到；null 表示不錘 */
function swingsFor(seed: string, offsets: Array<number | "miss" | null>): WorkMiniOp[] {
    const centers = smithyCenters(seed);
    const ops: WorkMiniOp[] = [];
    offsets.forEach((off, i) => {
        if (off === null) return;
        const c = centers[i];
        const p = off === "miss" ? (c < 0.5 ? c + 0.5 : c - 0.5) : Math.min(1, Math.max(0, c + off));
        ops.push({ t: strikeAt(i, p), kind: 'swing' });
    });
    return ops;
}

export function createWorkMiniGameRulesSuite(): TestSuite {
    const suite = new TestSuite('WorkMiniGameRules（鐵匠打工小遊戲）');

    suite.test('標記是三角波，同種子的目標區一致、不同種子不同', () => {
        assert.equals(markerAt(0), 0);
        assert.equals(markerAt(PERIOD / 2), 1);
        assert.equals(markerAt(PERIOD), 0);
        assert.equals(JSON.stringify(smithyCenters(SEED)), JSON.stringify(smithyCenters(SEED)));
        assert.isTrue(JSON.stringify(smithyCenters(SEED)) !== JSON.stringify(smithyCenters('other-seed')));
        assert.equals(smithyCenters(SEED).length, SMITHY_RULES.strikes);
    });

    suite.test('結算 grade 2：六下全中完美（12 分）', () => {
        const r = runSmithyRules(SEED, swingsFor(SEED, [0, 0, 0, 0, 0, 0]));
        assert.equals(r?.grade, 2);
    });

    suite.test('結算 grade 1：完美兩下＋擦邊一下（5 分），其餘沒敲到', () => {
        const r = runSmithyRules(SEED, swingsFor(SEED, [0, 0, 0.12, "miss", "miss", "miss"]));
        assert.equals(r?.grade, 1);
    });

    suite.test('結算 grade 0：完美一下＋擦邊一下（3 分），其餘沒敲到', () => {
        const r = runSmithyRules(SEED, swingsFor(SEED, [0, 0.12, "miss", "miss", "miss", "miss"]));
        assert.equals(r?.grade, 0);
    });

    suite.test('三種 grade 的門檻：9 以上為 2，5 以上為 1，其餘為 0', () => {
        const centers = smithyCenters(SEED);
        assert.equals(centers.length, 6);
        // 完美 3 下＋擦邊 3 下 = 9 → grade 2
        assert.equals(runSmithyRules(SEED, swingsFor(SEED, [0, 0, 0, 0.12, 0.12, 0.12]))?.grade, 2);
        // 完美 2 下＋擦邊 2 下 = 6 → grade 1
        assert.equals(runSmithyRules(SEED, swingsFor(SEED, [0, 0, 0.12, 0.12, "miss", "miss"]))?.grade, 1);
    });

    suite.test('30 秒上限：超過時間的錘擊不算，全在 30 秒後就是 grade 0', () => {
        const late: WorkMiniOp[] = [];
        for (let i = 0; i < SMITHY_RULES.strikes; i++) late.push({ t: SMITHY_RULES.timeLimitMs + i * 100, kind: 'swing' });
        assert.equals(runSmithyRules(SEED, late)?.grade, 0);
    });

    suite.test('30 秒上限：第 30 秒當下的錘擊不算，之前的算', () => {
        // 前 5 下完美（10 分），第 6 下落在 30 秒上（不算）→ 仍是 grade 2
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, 0]);
        ops[5] = { t: SMITHY_RULES.timeLimitMs, kind: 'swing' };
        assert.equals(runSmithyRules(SEED, ops)?.grade, 2);
        // 只有前 4 下完美（8 分）、第 5、6 下在 30 秒上 → 8 分，grade 1
        const ops2 = swingsFor(SEED, [0, 0, 0, 0, null, null]);
        ops2.push({ t: SMITHY_RULES.timeLimitMs, kind: 'swing' });
        assert.equals(runSmithyRules(SEED, ops2)?.grade, 1);
    });

    suite.test('連點間隔不足的錘擊忽略', () => {
        const centers = smithyCenters(SEED);
        const ops: WorkMiniOp[] = [
            { t: strikeAt(0, centers[0]), kind: 'swing' },
            { t: strikeAt(0, centers[0]) + 50, kind: 'swing' },
        ];
        // 第二下太快被忽略，只算第一下的完美（2 分）→ grade 0
        assert.equals(runSmithyRules(SEED, ops)?.grade, 0);
    });

    suite.test('中途離開回傳 null（不扣次數）', () => {
        const ops = swingsFor(SEED, [0, 0, null, null, null, null]);
        ops.push({ t: 4000, kind: 'leave' });
        assert.equals(runSmithyRules(SEED, ops), null);
        assert.equals(runSmithyRules(SEED, [{ t: 0, kind: 'leave' }]), null);
    });

    suite.test('遊戲已結束後的離開不影響結算', () => {
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, 0]);
        ops.push({ t: 9000, kind: 'leave' });
        assert.equals(runSmithyRules(SEED, ops)?.grade, 2);
    });

    suite.test('30 秒後才離開，視同已超時結算（不是 null）', () => {
        const ops: WorkMiniOp[] = [{ t: SMITHY_RULES.timeLimitMs + 1, kind: 'leave' }];
        assert.equals(runSmithyRules(SEED, ops)?.grade, 0);
    });

    suite.test('邊界：恰好 30 秒離開視同超時（非 null），前 5 下完美 → grade 2', () => {
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, null]);
        ops.push({ t: SMITHY_RULES.timeLimitMs, kind: 'leave' });
        assert.equals(runSmithyRules(SEED, ops)?.grade, 2);
    });

    suite.test('邊界：29999 毫秒離開（時間內、未結束）回傳 null', () => {
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, null]);
        ops.push({ t: SMITHY_RULES.timeLimitMs - 1, kind: 'leave' });
        assert.equals(runSmithyRules(SEED, ops), null);
    });

    suite.test('中途離開：第 5 下完美後、第 6 下之前離開回傳 null（已錘的分數不保留）', () => {
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, null]);
        ops.push({ t: 7000, kind: 'leave' });
        assert.equals(runSmithyRules(SEED, ops), null);
    });

    suite.test('6 下全打完後的離開：結算已定，回傳 grade 而非 null', () => {
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, 0]);
        const last = Math.max(...ops.map(o => o.t));
        ops.push({ t: last + 1, kind: 'leave' });
        assert.equals(runSmithyRules(SEED, ops)?.grade, 2);
    });

    suite.test('邊界：29999 毫秒的錘擊有效，30000 毫秒的錘擊無效（endMs 為 30000）', () => {
        const run = createSmithyRun(SEED);
        assert.isTrue(swingSmithy(run, SMITHY_RULES.timeLimitMs - 1));
        assert.equals(run.endMs, null);
        assert.equals(swingSmithy(run, SMITHY_RULES.timeLimitMs), false);
        assert.equals(run.endMs, SMITHY_RULES.timeLimitMs);
        assert.equals(run.struck, 1);
    });

    suite.test('邊界：第 28.8 秒後仍在時限內的第 6 下有效 → 全中 grade 2', () => {
        // 28800 = 24 個週期，之後 p*600 仍落在 30 秒前；第 6 下完美
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, null]);
        ops.push({ t: 28800 + smithyCenters(SEED)[5] * (PERIOD / 2), kind: 'swing' });
        assert.equals(runSmithyRules(SEED, ops)?.grade, 2);
    });

    suite.test('間隔邊界：恰 200 毫秒可錘，199 毫秒被忽略', () => {
        const run = createSmithyRun(SEED);
        assert.isTrue(swingSmithy(run, 1000));
        assert.equals(swingSmithy(run, 1199), false);
        assert.isTrue(swingSmithy(run, 1200));
        assert.equals(run.struck, 2);
    });

    suite.test('超量操作：同一時刻連續 10 下只有第一下有效', () => {
        const c0 = smithyCenters(SEED)[0];
        const t = strikeAt(0, c0);
        const ops: WorkMiniOp[] = [];
        for (let i = 0; i < 10; i++) ops.push({ t, kind: 'swing' });
        const run = createSmithyRun(SEED);
        const results = ops.map(o => swingSmithy(run, o.t));
        assert.equals(results.filter(Boolean).length, 1);
        assert.equals(run.score, 2);
        assert.equals(runSmithyRules(SEED, ops)?.grade, 0);
    });

    suite.test('超量操作：6 下全中後再錘 20 下全部忽略（仍 grade 2）', () => {
        const ops = swingsFor(SEED, [0, 0, 0, 0, 0, 0]);
        for (let i = 0; i < 20; i++) ops.push({ t: 20000 + i * 300, kind: 'swing' });
        assert.equals(runSmithyRules(SEED, ops)?.grade, 2);
    });

    suite.test('亂序輸入：操作倒序傳入，結果與依時間排序相同', () => {
        const ops = swingsFor(SEED, [0, 0.12, "miss", 0, 0.12, "miss"]);
        const reversed = ops.slice().reverse();
        assert.equals(JSON.stringify(runSmithyRules(SEED, reversed)), JSON.stringify(runSmithyRules(SEED, ops)));
    });

    suite.test('可重現：同種子、同操作重跑 50 次結果一致；中途離開同樣為 null', () => {
        const ops = swingsFor(SEED, [0, 0.12, "miss", 0, null, null]);
        const first = JSON.stringify(runSmithyRules(SEED, ops));
        for (let i = 0; i < 50; i++) {
            assert.equals(JSON.stringify(runSmithyRules(SEED, ops)), first);
        }
        const leaving: WorkMiniOp[] = [...ops, { t: 3000, kind: 'leave' }];
        assert.equals(runSmithyRules(SEED, leaving), null);
        assert.equals(runSmithyRules(SEED, leaving), null);
    });

    suite.test('可重現：目標區中心在 [centerMin, centerMax] 內，且 20 個種子各自穩定', () => {
        for (let k = 0; k < 20; k++) {
            const seed = `seed-${k}`;
            const a = smithyCenters(seed);
            assert.equals(JSON.stringify(a), JSON.stringify(smithyCenters(seed)));
            for (const c of a) {
                assert.isTrue(c >= SMITHY_RULES.centerMin && c <= SMITHY_RULES.centerMax);
            }
        }
    });

    suite.test('判定邊界：標記正中心得 2 分、距離 0.5 得 0 分', () => {
        assert.equals(swingPoints(300, 0.5), 2);
        assert.equals(swingPoints(0, 0), 2);
        assert.equals(swingPoints(300, 0), 0);
    });

    return suite;
}
