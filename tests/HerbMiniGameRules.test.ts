/**
 * HerbMiniGameRules — 採藥打工小遊戲的純邏輯測試：冒出順序、連擊與扣分、三種結算、30 秒上限、中途離開（null）。
 * 大部分用固定種子真實跑規則；結算邊界用手排的冒出序列，好算期望分數。
 */
import { TestSuite, assert as A } from './TestRunner';
import {
    HERB_CELL_COUNT,
    HERB_MAX_SCORE,
    HERB_RULES,
    HERB_SPAWN_TOTAL,
    createHerbRun,
    herbSchedule,
    herbVisibleAt,
    runHerbRules,
    runHerbSpawns,
    tapHerb,
    type HerbOp,
    type HerbSpawn,
} from '../assets/scripts/core/life/work/HerbMiniGameRules';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';

/** 參數順序：實際值在前、期望值在後 */
const assert = { equals: (actual: unknown, expected: unknown) => A.equals(expected, actual), isTrue: A.isTrue };

const SEED = 'test-seed-herb-1';
const SCHEDULE = herbSchedule(SEED);

function tap(t: number, cell: number): HerbOp {
    return { t, kind: 'tap', cell };
}

/** n 株藥草，格號 0..n-1，每株 1000 + i*200 毫秒冒出，點在冒出後 100 毫秒 */
function herbLine(n: number): HerbSpawn[] {
    const out: HerbSpawn[] = [];
    for (let i = 0; i < n; i++) out.push({ atMs: 1000 + i * 200, cell: i % HERB_CELL_COUNT, kind: 'herb' });
    return out;
}

function herbLineTaps(n: number): HerbOp[] {
    const spawns = herbLine(n);
    return spawns.map(s => tap(s.atMs + 100, s.cell));
}

export function createHerbMiniGameRulesSuite(): TestSuite {
    const suite = new TestSuite('HerbMiniGameRules（採藥打工小遊戲）');

    suite.test('冒出序列：藥 16、毒 8，時間遞增、間隔在範圍內，格號在範圍內', () => {
        assert.equals(SCHEDULE.length, HERB_SPAWN_TOTAL);
        assert.equals(SCHEDULE.filter(s => s.kind === 'herb').length, HERB_RULES.herbs);
        assert.equals(SCHEDULE.filter(s => s.kind === 'poison').length, HERB_RULES.poisons);
        assert.equals(SCHEDULE[0].atMs, HERB_RULES.firstSpawnMs);
        for (let i = 1; i < SCHEDULE.length; i++) {
            const gap = SCHEDULE[i].atMs - SCHEDULE[i - 1].atMs;
            assert.isTrue(gap >= HERB_RULES.gapMinMs && gap <= HERB_RULES.gapMaxMs);
        }
        for (const s of SCHEDULE) assert.isTrue(s.cell >= 0 && s.cell < HERB_CELL_COUNT);
    });

    suite.test('冒出序列：同一格不重疊（下一株出現時，上一株已縮回去）', () => {
        const last = new Map<number, HerbSpawn>();
        for (const s of SCHEDULE) {
            const prev = last.get(s.cell);
            if (prev) assert.isTrue(s.atMs >= prev.atMs + HERB_RULES.lifeMs);
            last.set(s.cell, s);
        }
    });

    suite.test('冒出序列：同種子一致、不同種子不同；注入同樣的 rng 結果與種子相同', () => {
        assert.equals(JSON.stringify(herbSchedule(SEED)), JSON.stringify(SCHEDULE));
        assert.isTrue(JSON.stringify(herbSchedule('other-herb-seed')) !== JSON.stringify(SCHEDULE));
        assert.equals(JSON.stringify(herbSchedule(SEED, makeRng(`herb|${SEED}`))), JSON.stringify(SCHEDULE));
    });

    suite.test('畫面可見：冒出後 lifeMs 內看得到，過了就不見', () => {
        const s = SCHEDULE[0];
        assert.equals(herbVisibleAt(SCHEDULE, s.atMs).length >= 1, true);
        assert.equals(herbVisibleAt([s], s.atMs + HERB_RULES.lifeMs).length, 0);
        assert.equals(herbVisibleAt([s], s.atMs - 1).length, 0);
    });

    suite.test('滿分：依序採到全部藥草、不碰毒草，滿分 46（前兩株 2 分、之後每株 3 分）', () => {
        assert.equals(HERB_MAX_SCORE, 46);
        const run = createHerbRun(SCHEDULE);
        for (let i = 0; i < SCHEDULE.length; i++) {
            if (SCHEDULE[i].kind !== 'herb') continue;
            assert.isTrue(tapHerb(run, SCHEDULE[i].atMs + 100, SCHEDULE[i].cell));
        }
        assert.equals(run.score, HERB_MAX_SCORE);
        assert.equals(run.maxCombo, HERB_RULES.herbs);
    });

    suite.test('結算 grade 2：採到 11 株藥草（31 分）', () => {
        assert.equals(runHerbSpawns(herbLine(11), herbLineTaps(11))?.grade, 2);
    });

    suite.test('結算 grade 1：採到 10 株藥草（28 分），差一株就到 grade 2', () => {
        assert.equals(runHerbSpawns(herbLine(10), herbLineTaps(10))?.grade, 1);
    });

    suite.test('結算 grade 0：採到 5 株藥草（13 分）', () => {
        assert.equals(runHerbSpawns(herbLine(5), herbLineTaps(5))?.grade, 0);
    });

    suite.test('毒草扣 2 分並斷連擊：採 3 株、點毒草、再採 3 株 = 12 分（不點毒草則 16 分）', () => {
        const spawns: HerbSpawn[] = [
            { atMs: 1000, cell: 0, kind: 'herb' },
            { atMs: 1200, cell: 1, kind: 'herb' },
            { atMs: 1400, cell: 2, kind: 'herb' },
            { atMs: 1600, cell: 3, kind: 'poison' },
            { atMs: 1800, cell: 4, kind: 'herb' },
            { atMs: 2000, cell: 5, kind: 'herb' },
            { atMs: 2200, cell: 6, kind: 'herb' },
        ];
        const withPoison = createHerbRun(spawns);
        for (const s of spawns) tapHerb(withPoison, s.atMs + 100, s.cell);
        assert.equals(withPoison.score, 12);
        assert.equals(withPoison.maxCombo, 3);

        const avoid = createHerbRun(spawns);
        for (const s of spawns) if (s.kind === 'herb') tapHerb(avoid, s.atMs + 100, s.cell);
        assert.equals(avoid.score, 16);
        assert.equals(avoid.maxCombo, 6);

        assert.equals(runHerbSpawns(spawns, spawns.map(s => tap(s.atMs + 100, s.cell)))?.grade, 0);
        assert.equals(runHerbSpawns(spawns, spawns.filter(s => s.kind === 'herb').map(s => tap(s.atMs + 100, s.cell)))?.grade, 1);
    });

    suite.test('毒草分數不會扣成負的', () => {
        const spawns: HerbSpawn[] = [{ atMs: 1000, cell: 0, kind: 'poison' }];
        const run = createHerbRun(spawns);
        tapHerb(run, 1100, 0);
        assert.equals(run.score, 0);
        assert.equals(runHerbSpawns(spawns, [tap(1100, 0)])?.grade, 0);
    });

    suite.test('點空格斷連擊、不扣分；點到已縮回的藥草不算', () => {
        const spawns: HerbSpawn[] = [
            { atMs: 1000, cell: 0, kind: 'herb' },
            { atMs: 1200, cell: 1, kind: 'herb' },
            { atMs: 2400, cell: 2, kind: 'herb' },
        ];
        const run = createHerbRun(spawns);
        tapHerb(run, 1100, 0); // +2，連擊 1
        tapHerb(run, 1350, 5); // 空格，連擊歸 0，不扣分
        assert.equals(run.combo, 0);
        assert.equals(run.score, 2);
        tapHerb(run, 1550, 1); // +2，連擊 1
        assert.equals(run.score, 4);
        assert.equals(run.maxCombo, 1);
        tapHerb(run, 2450, 2); // 冒出 2400、縮回 3700：有效 +2
        assert.equals(run.score, 6);
        const expired = createHerbRun([{ atMs: 1000, cell: 0, kind: 'herb' }]);
        tapHerb(expired, 2400, 0); // 1000 + 1300 = 2300 已縮回
        assert.equals(expired.score, 0);
    });

    suite.test('兩次點擊間隔不到 minGapMs 的忽略，不影響結果', () => {
        const spawns: HerbSpawn[] = [
            { atMs: 1000, cell: 0, kind: 'herb' },
            { atMs: 1000, cell: 1, kind: 'herb' },
        ];
        const run = createHerbRun(spawns);
        assert.isTrue(tapHerb(run, 1100, 0));
        assert.isTrue(!tapHerb(run, 1200, 1));
        assert.equals(run.score, 2);
        assert.isTrue(tapHerb(run, 1300, 1));
        assert.equals(run.score, 4);
    });

    suite.test('30 秒上限：29.5 秒的點擊有效，30 秒起的點擊無效', () => {
        const spawns: HerbSpawn[] = [{ atMs: 28900, cell: 0, kind: 'herb' }];
        const run = createHerbRun(spawns);
        assert.isTrue(tapHerb(run, 29500, 0));
        assert.equals(run.score, 2);
        assert.isTrue(!tapHerb(run, HERB_RULES.timeLimitMs, 0));
        assert.equals(run.endMs, HERB_RULES.timeLimitMs);
    });

    suite.test('中途離開回傳 null；遊戲結束後的離開不影響結算', () => {
        assert.equals(runHerbSpawns(herbLine(11), [{ t: 1500, kind: 'leave' }]), null);
        assert.equals(runHerbSpawns(herbLine(3), [{ t: 0, kind: 'leave' }]), null);
        const ops = herbLineTaps(11);
        ops.push({ t: 30000, kind: 'leave' });
        assert.equals(runHerbSpawns(herbLine(11), ops)?.grade, 2);
    });

    suite.test('沒有任何點擊：視同結束，grade 0；種子版也能跑', () => {
        assert.equals(runHerbSpawns(herbLine(3), [])?.grade, 0);
        assert.equals(runHerbRules(SEED, [])?.grade, 0);
        assert.equals(runHerbRules(SEED, [], makeRng('injected'))?.grade, 0);
    });

    return suite;
}
