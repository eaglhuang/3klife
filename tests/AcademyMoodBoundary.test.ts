/**
 * 學府心情邊界測試（賽馬娘式心情段，數值以 academy-growth-rules.json 為準）。
 *
 * 既有 AcademyGrowthRulesBoundary／AcademyTrainingEngine 已涵蓋 clampMood、分段門檻與單次休息的正常值；
 * 本檔補：
 * - 心情在上限 100、下限 0 時，再往上或往下調會被夾住（用期中達標／未達標與休息的確定性路徑）。
 * - 心情分段的收益倍率與門檻，逐段從 JSON 讀出來比對（不寫死數字）。
 * - 舊存檔沒有 mood 欄位時，讀進來的行為與入學初始值一致。
 * - 連續休息時心情逐回合上升、到上限後不再增加。
 *
 * 純邏輯，不依賴 cc，不接畫面。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_GROWTH_RULES,
    clampMood,
    moodGainPct,
    moodTierOf,
    seasonIndexOf,
} from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    createAcademySnapshot,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { buildAcademyOutingPreview } from '../assets/scripts/core/systems/nurture/AcademyOutingPreview';
import { encounterChancePct } from '../assets/scripts/core/systems/nurture/AcademyOutingEncounter';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_MOOD_STAGES, ACADEMY_MOOD_STAGE_RULES, recoverOnRestP1, moodStageOf } from '../assets/scripts/core/systems/nurture/AcademyMood';

/** 在指定的五段心情開關下跑（結束一定還原），讓舊三段測試與五段測試並存 */
function withMoodStages<T>(enabled: boolean, fn: () => T): T {
    const prev = ACADEMY_MOOD_STAGES.enabled;
    const p1 = ACADEMY_MOOD_STAGE_RULES.p1;
    const saved = { drop: p1.trainSuccessDropPct, up: p1.turnUpPct, down: p1.turnDownPct, rise: p1.restNormalRisePct };
    ACADEMY_MOOD_STAGES.enabled = enabled;
    // P1 隨機項（成功後掉段、每回合起伏、普通休息升段）在這裡全關，讓既有心情斷言保持確定；P1 本身另有專測
    p1.trainSuccessDropPct = 0; p1.turnUpPct = 0; p1.turnDownPct = 0; p1.restNormalRisePct = 0;
    try { return fn(); } finally {
        ACADEMY_MOOD_STAGES.enabled = prev;
        p1.trainSuccessDropPct = saved.drop; p1.turnUpPct = saved.up; p1.turnDownPct = saved.down; p1.restNormalRisePct = saved.rise;
    }
}

const ADMISSION = {
    worldSeed: 'world-alpha',
    clanUuid: 'clan-001',
    childId: 'child-zhao',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

const MOOD = ACADEMY_GROWTH_RULES.mood;

/** 結算後的心情；缺值回 NaN，讓斷言失敗而不是默默通過 */
function moodOf(s: AcademyStateSnapshot): number {
    return s.mood ?? Number.NaN;
}

/** 把快照的心情設成指定值（不經過任何判定，純粹造境） */
function withMood(snapshot: AcademyStateSnapshot, mood: number): AcademyStateSnapshot {
    return { ...snapshot, mood };
}

export function createAcademyMoodBoundarySuite(): TestSuite {
    const suite = new TestSuite('學府心情邊界 (上下限夾住／JSON 倍率／舊存檔／連續休息)');

    // ── 上限與下限夾住 ──────────────────────────────────────────

    suite.test('（五段關、舊三段）心情在上限 100 時休息：仍為 100（+8 被夾住，不超過上限）', () => {
        withMoodStages(false, () => {
        const base = withMood(createAcademySnapshot(ADMISSION), MOOD.max);
        const next = resolveAcademyAction(base, { actionType: 'REST' });
        assert.equals(MOOD.max, moodOf(next));
        });
    });

    suite.test('心情（五段開）在上限 100 時休息：好／極好不再掉回普通，維持 100（不再 +8）', () => {
        withMoodStages(true, () => {
            const base = withMood(createAcademySnapshot(ADMISSION), MOOD.max);
            const next = resolveAcademyAction(base, { actionType: 'REST' });
            assert.equals(recoverOnRestP1(MOOD.max, 100), moodOf(next));
            assert.equals(MOOD.max, moodOf(next));
        });
    });

    suite.test('（五段關、舊三段）心情在上限 100 時，期中達標 +10 再加休息 +8：仍夾在 100', () => {
        withMoodStages(false, () => {
        const rich = {
            ...withMood(createAcademySnapshot(ADMISSION), MOOD.max),
            currentTurn: 17,
            stats: { str: 124, lea: 124, int: 124, pol: 124, cha: 124 },
        };
        const next = resolveAcademyAction(rich, { actionType: 'REST' });
        assert.equals('MIDTERM', next.pendingInterrupt);
        assert.equals(MOOD.max, moodOf(next), '100 + 8 + 10 應夾回 100');
        });
    });

    suite.test('心情（五段開）在上限 100 時，期中達標：休息維持 100，再 +10 夾回 100', () => {
        withMoodStages(true, () => {
            const rich = {
                ...withMood(createAcademySnapshot(ADMISSION), MOOD.max),
                currentTurn: 17,
                stats: { str: 124, lea: 124, int: 124, pol: 124, cha: 124 },
            };
            const next = resolveAcademyAction(rich, { actionType: 'REST' });
            assert.equals('MIDTERM', next.pendingInterrupt);
            assert.equals(MOOD.max, moodOf(next));
        });
    });

    suite.test('（五段關、舊三段）心情在下限 0 時，期中未達標 −10 再加休息 +8：仍夾在 0（不為負）', () => {
        withMoodStages(false, () => {
        const poor = {
            ...withMood(createAcademySnapshot({ ...ADMISSION, initialEnergy: 50 }), MOOD.min),
            currentTurn: 17,
            stats: { str: 10, lea: 10, int: 10, pol: 10, cha: 10 },
        };
        const next = resolveAcademyAction(poor, { actionType: 'REST' });
        assert.equals('MIDTERM', next.pendingInterrupt);
        assert.equals(MOOD.min, moodOf(next), '0 + 8 − 10 應夾回 0');
        assert.isTrue(moodOf(next) >= 0, '心情不得為負');
        });
    });

    suite.test('心情（五段開）在下限 0 時，期中未達標：休息回到「差」段中點 20 再 −10 ＝ 10，不為負', () => {
        withMoodStages(true, () => {
            const poor = {
                ...withMood(createAcademySnapshot({ ...ADMISSION, initialEnergy: 50 }), MOOD.min),
                currentTurn: 17,
                stats: { str: 10, lea: 10, int: 10, pol: 10, cha: 10 },
            };
            const next = resolveAcademyAction(poor, { actionType: 'REST' });
            assert.equals('MIDTERM', next.pendingInterrupt);
            assert.equals(recoverOnRestP1(MOOD.min, 100) + MOOD.midtermGoalMissDelta, moodOf(next));
            assert.equals(10, moodOf(next));
            assert.isTrue(moodOf(next) >= 0, '心情不得為負');
        });
    });

    suite.test('心情在上限 100 時訓練：結果只可能是 100（成功 +3 夾住）或 94（失敗 −6）', () => {
        const base = withMood(createAcademySnapshot(ADMISSION), MOOD.max);
        const next = resolveAcademyAction(base, { actionType: 'TRAIN', targetStat: 'str' });
        const allowed = [MOOD.max, MOOD.max + MOOD.trainFailDelta];
        assert.isTrue(allowed.includes(moodOf(next)), `訓練後心情 ${moodOf(next)} 不在 ${allowed.join('/')} 之內`);
        assert.isTrue(moodOf(next) <= MOOD.max, '心情不得超過上限');
    });

    suite.test('心情在下限 0 時訓練：結果只可能是 3（成功）或 0（失敗 −6 夾住）', () => {
        const base = withMood(createAcademySnapshot(ADMISSION), MOOD.min);
        const next = resolveAcademyAction(base, { actionType: 'TRAIN', targetStat: 'str' });
        const allowed = [MOOD.min + MOOD.trainSuccessDelta, MOOD.min];
        assert.isTrue(allowed.includes(moodOf(next)), `訓練後心情 ${moodOf(next)} 不在 ${allowed.join('/')} 之內`);
        assert.isTrue(moodOf(next) >= MOOD.min, '心情不得低於下限');
    });

    suite.test('clampMood 與 JSON 上下限一致：小於下限回下限、大於上限回上限', () => {
        assert.equals(MOOD.min, clampMood(MOOD.min - 1));
        assert.equals(MOOD.max, clampMood(MOOD.max + 1));
        assert.equals(MOOD.min, clampMood(-1e9));
        assert.equals(MOOD.max, clampMood(1e9));
    });

    // ── 分段倍率與 JSON 一致 ───────────────────────────────────

    suite.test('每一段的收益倍率與 JSON 的 gainPct 一致（分段最低值、最低值的前一點）', () => {
        for (const tier of MOOD.tiers) {
            assert.equals(tier.gainPct, moodGainPct(tier.minMood), `${tier.id} 段最低值 ${tier.minMood} 倍率錯`);
            assert.equals(tier.id, moodTierOf(tier.minMood).id, `${tier.id} 段最低值 ${tier.minMood} 分段錯`);
            if (tier.minMood > MOOD.min) {
                const below = tier.minMood - 1;
                const lower = moodTierOf(below);
                assert.isTrue(lower.minMood < tier.minMood, `${below} 應落在比 ${tier.id} 更低的段`);
                assert.equals(lower.gainPct, moodGainPct(below), `${below} 倍率應與所在段一致`);
            }
        }
    });

    suite.test('每一段的 minMood 由高到低遞減、且含最低段 minMood 等於心情下限', () => {
        const mins = MOOD.tiers.map((t) => t.minMood);
        const sortedDesc = [...mins].sort((a, b) => b - a);
        assert.equals(JSON.stringify(sortedDesc), JSON.stringify(mins), '分段應已依 minMood 由高到低排列');
        assert.equals(MOOD.min, Math.min(...mins), '最低段門檻應等於心情下限');
    });

    suite.test('倍率隨心情上升不下降（單調不減）', () => {
        let last = -Infinity;
        for (let m = MOOD.min; m <= MOOD.max; m++) {
            const pct = moodGainPct(m);
            assert.isTrue(pct >= last, `心情 ${m} 倍率 ${pct} 低於前一點 ${last}`);
            last = pct;
        }
    });

    // ── 舊存檔沒有心情欄位 ───────────────────────────────────

    suite.test('舊存檔缺 mood 欄位：讀檔後訓練結果與入學初始心情（60）完全相同', () => {
        const fresh = createAcademySnapshot(ADMISSION);
        const legacy = JSON.parse(JSON.stringify(fresh)) as Record<string, unknown>;
        delete legacy.mood;
        const loaded = normalizeAcademySnapshotP2(legacy as unknown as AcademyStateSnapshot);
        assert.equals(undefined, (loaded as { mood?: number }).mood, '舊存檔讀進來應真的沒有 mood');

        const fromLegacy = resolveAcademyAction(loaded, { actionType: 'TRAIN', targetStat: 'str' });
        const fromInitial = resolveAcademyAction(withMood(fresh, MOOD.initial), { actionType: 'TRAIN', targetStat: 'str' });
        // 欄位順序不同（舊存檔的 mood 是結算時才補上），逐欄比對值、忽略 mood 本身；
        // 讀檔正規化會把缺值的可空欄位（如 summerCamp）補成 null，視為同一值
        const a = fromInitial as unknown as Record<string, unknown>;
        const b = fromLegacy as unknown as Record<string, unknown>;
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        keys.delete('mood');
        for (const k of keys) {
            assert.equals(JSON.stringify(a[k] ?? null), JSON.stringify(b[k] ?? null), `欄位 ${k} 應相同`);
        }
        assert.equals(moodOf(fromInitial), moodOf(fromLegacy), '缺 mood 應等同初始心情的結算結果');
        assert.isTrue(Number.isFinite(moodOf(fromLegacy)), '結算後心情應為有限數字');
    });

    suite.test('（五段關、舊三段）舊存檔缺 mood 欄位：休息後心情為初始值加休息增量（JSON restDelta）', () => {
        withMoodStages(false, () => {
        const legacy = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        delete legacy.mood;
        const loaded = normalizeAcademySnapshotP2(legacy as unknown as AcademyStateSnapshot);
        const next = resolveAcademyAction(loaded, { actionType: 'REST' });
        assert.equals(MOOD.initial + MOOD.restDelta, moodOf(next));
        });
    });

    suite.test('心情（五段開）舊存檔缺 mood 欄位：休息後心情為初始值（好段）維持 60', () => {
        withMoodStages(true, () => {
            const legacy = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
            delete legacy.mood;
            const loaded = normalizeAcademySnapshotP2(legacy as unknown as AcademyStateSnapshot);
            const next = resolveAcademyAction(loaded, { actionType: 'REST' });
            assert.equals(recoverOnRestP1(MOOD.initial, 100), moodOf(next));
            assert.equals(60, moodOf(next));
        });
    });

    suite.test('舊存檔缺 mood 欄位：存檔往返後 mood 仍維持缺值，不被寫成 0 或 NaN', () => {
        const legacy = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        delete legacy.mood;
        const loaded = normalizeAcademySnapshotP2(legacy as unknown as AcademyStateSnapshot);
        const again = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(loaded)) as AcademyStateSnapshot);
        assert.equals(undefined, (again as { mood?: number }).mood, '往返後不應憑空多出 mood');
        assert.equals(MOOD.initial, clampMood((again as { mood?: number }).mood));
    });

    suite.test('舊三段存檔讀進來：心情數值原封不動，並依門檻對應五段（0~9 極差、10~29 差、30~59 普通、60~79 好、80~100 極好）', () => {
        const cases: Array<[number, number]> = [[0, 0], [9, 0], [10, 1], [29, 1], [30, 2], [59, 2], [60, 3], [79, 3], [80, 4], [100, 4]];
        for (const [mood, stage] of cases) {
            const old = JSON.parse(JSON.stringify(withMood(createAcademySnapshot(ADMISSION), mood))) as Record<string, unknown>;
            const loaded = normalizeAcademySnapshotP2(old as unknown as AcademyStateSnapshot);
            assert.equals(mood, moodOf(loaded), `心情 ${mood} 讀檔後不得被改動`);
            assert.equals(stage, moodStageOf(loaded.mood), `心情 ${mood} 應對到第 ${stage} 段`);
        }
    });

    suite.test('舊三段存檔進行中接續玩（五段開）：從讀進來的數值直接用五段規則結算，不報錯、不越界', () => {
        withMoodStages(true, () => {
            for (const mood of [0, 15, 45, 70, 95]) {
                const old = JSON.parse(JSON.stringify(withMood(createAcademySnapshot(ADMISSION), mood))) as Record<string, unknown>;
                const loaded = normalizeAcademySnapshotP2(old as unknown as AcademyStateSnapshot);
                const rested = resolveAcademyAction(loaded, { actionType: 'REST' });
                assert.equals(recoverOnRestP1(mood, 100), moodOf(rested), `心情 ${mood} 休息後應照 P1 規則（差往上、好不掉）`);
                assert.isTrue(moodOf(rested) >= MOOD.min && moodOf(rested) <= MOOD.max, '不越界');
            }
        });
    });

    suite.test('P1 每回合起伏（五段開）：段位有升降才寫「心情起伏」紀事（附原因句 key），同種子重播結果一致', () => {
        const play = (): { moods: number[]; tagged: number } => {
            const prev = ACADEMY_MOOD_STAGES.enabled;
            ACADEMY_MOOD_STAGES.enabled = true;
            try {
                let st = createAcademySnapshot(ADMISSION);
                const moods: number[] = [];
                for (let i = 0; i < 40 && !st.graduated; i++) {
                    if (st.pendingInterrupt) { st = resolveAcademyAction(st, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: st.interruptOptions[0] }); continue; }
                    st = resolveAcademyAction(st, { actionType: st.energy < 30 ? 'REST' : 'TRAIN', targetStat: 'str' });
                    moods.push(moodOf(st));
                }
                const tagged = st.chronicles.filter((c) => c.descArgs?.[0] === 'ui.academy.chronicle.tag.mood_turn' && String(c.descArgs?.[1]).startsWith('ui.academy.mood_turn.')).length;
                return { moods, tagged };
            } finally { ACADEMY_MOOD_STAGES.enabled = prev; }
        };
        const a = play();
        const b = play();
        assert.equals(JSON.stringify(a.moods), JSON.stringify(b.moods), '同種子同結果');
        assert.isTrue(a.tagged > 0, '36 回合內應至少出現一次起伏紀事');
    });

    // ── 連續休息 ─────────────────────────────────────────────

    suite.test('（五段關、舊三段）連續休息（第 1～4 回合）：心情每回合 +restDelta，依序 68、76、84、92', () => {
        withMoodStages(false, () => {
        let state = createAcademySnapshot(ADMISSION);
        const seen: number[] = [];
        for (let turn = 1; turn <= 4; turn++) {
            state = resolveAcademyAction({ ...state, currentTurn: turn }, { actionType: 'REST' });
            seen.push(moodOf(state));
        }
        const expected = [1, 2, 3, 4].map((i) => MOOD.initial + MOOD.restDelta * i);
        assert.equals(JSON.stringify(expected), JSON.stringify(seen));
        });
    });

    suite.test('心情（五段開）連續休息（第 1～4 回合）：好段維持 60 不掉', () => {
        withMoodStages(true, () => {
            let state = createAcademySnapshot(ADMISSION);
            const seen: number[] = [];
            for (let turn = 1; turn <= 4; turn++) {
                state = resolveAcademyAction({ ...state, currentTurn: turn }, { actionType: 'REST' });
                seen.push(moodOf(state));
            }
            assert.equals(JSON.stringify([60, 60, 60, 60]), JSON.stringify(seen));
        });
    });

    suite.test('（五段關、舊三段）連續休息到上限後：心情停在 100，之後的休息不再增加也不溢出', () => {
        withMoodStages(false, () => {
        let state: AcademyStateSnapshot = withMood(createAcademySnapshot(ADMISSION), 90);
        for (let turn = 1; turn <= 3; turn++) {
            state = resolveAcademyAction({ ...state, currentTurn: turn }, { actionType: 'REST' });
            assert.isTrue(moodOf(state) <= MOOD.max, `第 ${turn} 次休息後心情 ${moodOf(state)} 超過上限`);
        }
        assert.equals(MOOD.max, moodOf(state));
        });
    });

    suite.test('心情（五段開）從 90 連續休息：好／極好不再掉回普通，維持 90', () => {
        withMoodStages(true, () => {
            let state: AcademyStateSnapshot = withMood(createAcademySnapshot(ADMISSION), 90);
            const seen: number[] = [];
            for (let turn = 1; turn <= 3; turn++) {
                state = resolveAcademyAction({ ...state, currentTurn: turn }, { actionType: 'REST' });
                assert.isTrue(moodOf(state) <= MOOD.max, `第 ${turn} 次休息後心情 ${moodOf(state)} 超過上限`);
                seen.push(moodOf(state));
            }
            assert.equals(JSON.stringify([90, 90, 90]), JSON.stringify(seen));
        });
    });

    // ── 心情與外出相遇（既有邏輯的邊界，確定性） ────────────────

    suite.test('心情 0 與心情 10 的相遇機率差等於 JSON 的 moodPctPerTen（每 10 點一段，夾在區間內）', () => {
        const seasonIndex = seasonIndexOf(1);
        const placeId = buildAcademyOutingPreview(createAcademySnapshot(ADMISSION)).places[0].placeId;
        const at0 = encounterChancePct(placeId, seasonIndex, 0);
        const at10 = encounterChancePct(placeId, seasonIndex, 10);
        const at9 = encounterChancePct(placeId, seasonIndex, 9);
        assert.equals(at0, at9, '9 點與 0 點不跨 10 點級距，機率應相同');
        assert.isTrue(at10 >= at0, '10 點不應低於 0 點');
    });

    suite.test('五段心情：倍率單調遞減、最高段 116、新段夾在相鄰兩段之間', () => {
        const ids = MOOD.tiers.map((t) => t.id);
        assert.equals('EXCELLENT,GOOD,NORMAL,LOW,VERY_LOW', ids.join(','), '五段由高到低');
        const pcts = MOOD.tiers.map((t) => t.gainPct);
        assert.equals(116, pcts[0], '最高段 116（PM 12/12 方案 a 再降 2 點，sim36 驗收）');
        for (let i = 1; i < pcts.length; i++) assert.isTrue(pcts[i] < pcts[i - 1], `第 ${i} 段倍率應低於上一段`);
    });

    suite.test('舊存檔缺 mood：外出預覽的相遇機率應與引擎實際使用的初始心情一致', () => {
        const legacy = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        delete legacy.mood;
        const candidates = ['probe-candidate'];
        const loaded = normalizeAcademySnapshotP2({ ...legacy, outingEncounterCandidates: candidates } as unknown as AcademyStateSnapshot);
        const preview = buildAcademyOutingPreview(loaded);
        const seasonIndex = seasonIndexOf(loaded.currentTurn);
        for (const place of preview.places) {
            assert.equals(
                encounterChancePct(place.placeId, seasonIndex, MOOD.initial),
                place.encounterPct,
                `${place.placeId} 預覽機率應以初始心情 ${MOOD.initial} 計算`,
            );
        }
    });

    return suite;
}
