// @spec-source → MVP核心循環貫通與遊玩動線功能規格書.md (doc_spec_0308) Phase 2 畢業審定、CP-07；PROG-2-1907
/**
 * AcademyGraduation — 學府結業寫回武將本體（純邏輯，不依賴 cc）。
 *
 * 學府全程只改鏡像快照；結業後才把五維、學到的戰法寫回武將，並給出評級 S/A/B/C。
 * 學到的特質寫進 learnedTraits（PROG-2-1909），重複的不再加。
 * 修業中天賦覺醒過的，在武將身上記 academyTalentAwaken（PROG-2-11312）；主修加成已含在五維裡。
 *
 * Unity 對照：像副本結束時把暫存角色資料 Commit 回存檔角色。
 */
import { knowsTactic } from '../InspiredTacticMap';
import type { GeneralConfig } from '../../models/GeneralUnit';
import type { CareerMarkRecord } from './AcademyInheritAndMarks';
import { academyRatingThresholds, ACADEMY_GROWTH_RULES } from './AcademyGrowthRules';
import { AcademyRng } from './AcademyDeterministicRng';
import { rollGraduationFactors, type AcademyFactorRecord } from './AcademyGraduationFactors';
import { readTalentAwakenState, talentLevelOf } from './AcademyTalentAwaken';
import {
    accumulateHouseLearning, appendGraduate, houseLearningLevel, readGraduateHistory, readHouseLearningState, type HouseLearningState,
} from './AcademyHouseLearning';
import { ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';
import { academyCourseRoster } from './AcademyCourseStation';

export type AcademyGrade = 'S' | 'A' | 'B' | 'C';

export interface AptitudeBoostOutcome {
    target: string;
    from: string;
    to: string;
}

export interface AcademyGraduationResult {
    general: GeneralConfig;
    grade: AcademyGrade;
    statTotal: number;
    /** 這次新學會的戰法 */
    newTactics: string[];
    /** 這次新解鎖的特質 */
    traits: string[];
    /** 這次結業凝練之生平白因子印記（PROG-2-9182） */
    careerMark?: CareerMarkRecord | null;
    /** 這次結業套用的雙年適性升階結果（PROG-2-9185） */
    aptitudeBoosts?: AptitudeBoostOutcome[];
    /** 這次結業記到武將身上的天賦覺醒；沒覺醒為 null（PROG-2-11312） */
    talentAwaken?: GeneralConfig['academyTalentAwaken'] | null;
    /** 這次結業產出的藍／紅／綠因子（G09）；沒有為空陣列 */
    graduationFactors?: AcademyFactorRecord[];
    /** 這次結業的家學層級變化（點數、層級升降）；功能關閉或重入結算為 null */
    houseLearning?: { gain: number; points: number; levelBefore: number; levelAfter: number } | null;
}

const APTITUDE_RANK_ORDER: readonly string[] = ['D', 'C', 'B', 'A', 'S'];
const TERRAIN_KEYS = new Set(['PLAIN', 'FOREST', 'MOUNTAIN', 'WATER', 'CITY', 'DESERT']);
const WEATHER_KEYS = new Set(['SUNNY', 'RAIN', 'WIND', 'SNOW', 'FOG']);

function boostSingleAptitude(next: GeneralConfig, rawTarget: string): AptitudeBoostOutcome | null {
    const trimmed = rawTarget.trim();
    if (!trimmed) return null;
    const [prefix, rest] = trimmed.includes(':') ? trimmed.split(':', 2) : ['', trimmed];
    const key = (rest || trimmed).trim().toUpperCase();
    let bucket: 'troopAptitude' | 'terrainAptitude' | 'weatherAptitude' = 'troopAptitude';
    if (prefix.toLowerCase() === 'terrain' || (!prefix && (TERRAIN_KEYS.has(key) || (next.terrainAptitude && key in next.terrainAptitude)))) {
        bucket = 'terrainAptitude';
    } else if (prefix.toLowerCase() === 'weather' || (!prefix && (WEATHER_KEYS.has(key) || (next.weatherAptitude && key in next.weatherAptitude)))) {
        bucket = 'weatherAptitude';
    }
    const map = { ...(next[bucket] ?? {}) };
    const current = String(map[key] ?? 'C').toUpperCase();
    const idx = APTITUDE_RANK_ORDER.indexOf(current);
    const nextRank = idx >= 0
        ? APTITUDE_RANK_ORDER[Math.min(APTITUDE_RANK_ORDER.length - 1, idx + 1)]
        : 'B';
    map[key] = nextRank;
    next[bucket] = map;
    return { target: key, from: current, to: nextRank };
}

export class AcademyGraduationError extends Error {}

function factorKeyOf(f: { color: string; key: string; stars: number }): string {
    return `${f.color}:${f.key}:${f.stars}`;
}

/** existing 是否已包含 wanted 的每一筆（以 color:key:stars 計數，重複因子要有同樣份數） */
function containsAllFactors(
    existing: ReadonlyArray<{ color: string; key: string; stars: number }>,
    wanted: ReadonlyArray<{ color: string; key: string; stars: number }>,
): boolean {
    const pool = new Map<string, number>();
    for (const f of existing) pool.set(factorKeyOf(f), (pool.get(factorKeyOf(f)) ?? 0) + 1);
    for (const f of wanted) {
        const left = pool.get(factorKeyOf(f)) ?? 0;
        if (left <= 0) return false;
        pool.set(factorKeyOf(f), left - 1);
    }
    return true;
}

/**
 * 學府結業評級門檻（隨 v66 開關：開啟 S683／A647／B607，關閉現行 S641／A609／B574；
 * 出處 academy-growth-rules.json rating.thresholds 與 v66.ratingThresholds；RatingScore 尺度見 academyRatingScore）。
 * 用 getter 讀取，畫面與測試既有的 ACADEMY_GRADE_SCORE_MIN.S／.A／.B 寫法不必改。
 */
export const ACADEMY_GRADE_SCORE_MIN: Readonly<Record<Exclude<AcademyGrade, 'C'>, number>> = {
    get S() { return academyRatingThresholds().S; },
    get A() { return academyRatingThresholds().A; },
    get B() { return academyRatingThresholds().B; },
};

/**
 * 學府評級分數（唯一公式，評級／成績單／修業畫面目標條共用，不要各自重算）。
 * 12/09 調整：單維 softCapStat（200）以內每 perStatDivisor（2）點算 1 分，超過的部分每 overSlopeDivisor（4）點算 1 分；
 * 每維最高 175、五維滿分 875。專練一兩維堆高不再被硬封頂鎖死在 B。
 * deduction：期中未達標扣分（見 midtermMissRatingDeduction），扣完不低於 0；缺值為 0。
 */
export function academyRatingScore(stats: Readonly<Record<AcademyStatKey, number>>, deduction = 0): number {
    const { perStatDivisor, softCapStat, overSlopeDivisor } = ACADEMY_GROWTH_RULES.rating;
    const base = Math.floor(softCapStat / perStatDivisor);
    let sum = 0;
    for (const key of ACADEMY_STAT_KEYS) {
        const v = Math.max(0, stats[key] ?? 0);
        sum += v <= softCapStat ? Math.floor(v / perStatDivisor) : base + Math.floor((v - softCapStat) / overSlopeDivisor);
    }
    return Math.max(0, sum - Math.max(0, deduction));
}

/** 期中未達標的結業評級扣分（12/09 使用者裁定：不補考，固定扣分；達標或舊快照缺值為 0） */
export function midtermMissRatingDeduction(midtermMissed: boolean | undefined): number {
    return midtermMissed ? ACADEMY_GROWTH_RULES.rating.midtermMissDeduction : 0;
}

/** 評級／成績單上的「期中未達標 −N」說明資料（key＋參數）；扣分為 0 時回 null，畫面文案由呼叫端翻譯 */
export function midtermPenaltyNoteOf(penalty: number): { readonly key: 'ui.academy.rating.midterm_penalty'; readonly args: readonly [string] } | null {
    return penalty > 0 ? { key: 'ui.academy.rating.midterm_penalty', args: [String(penalty)] } : null;
}

/** 結業評級：依學府五維的 academyRatingScore 與 academyGradeScoreMin（不沿用培育路徑的 RATING_THRESHOLDS） */
export function academyGradeOf(stats: Readonly<Record<AcademyStatKey, number>>, deduction = 0): AcademyGrade {
    const score = academyRatingScore(stats, deduction);
    if (score >= ACADEMY_GRADE_SCORE_MIN.S) return 'S';
    if (score >= ACADEMY_GRADE_SCORE_MIN.A) return 'A';
    if (score >= ACADEMY_GRADE_SCORE_MIN.B) return 'B';
    return 'C';
}

/** 結業寫回；快照未結業或不屬於該武將時拋錯，輸入物件不會被改動 */
/**
 * 生平印記去重：同 id 只留最高星級；同星級留先出現的那筆。保留留下來那筆的原位置，回傳新陣列、不改傳入陣列。
 */
export function dedupeCareerMarks<T extends { readonly id: string; readonly stars: number }>(marks: readonly T[]): T[] {
    const winnerIndex = new Map<string, number>();
    marks.forEach((m, i) => {
        const j = winnerIndex.get(m.id);
        if (j === undefined || m.stars > marks[j].stars) winnerIndex.set(m.id, i);
    });
    const keep = new Set(winnerIndex.values());
    return marks.filter((_, i) => keep.has(i)).map((m) => ({ ...m }));
}

/**
 * 結業成長值同步到武將詳情讀的來源：名冊讀平面欄位，詳情「屬」分頁讀 dualLayerStats（實力欄）與巢狀 stats，
 * 只寫平面欄位會讓詳情停在入學前的舊數字（趙雲 72/62/70/56/71/80 對名冊 410/240/366/226/145/80）。
 * 與培育結業（NurtureSystem.graduate）一致：成長值寫進 dualLayerStats[key].prowess，資質（base/current）不動。
 */
export function syncGrownStatsToDetailSources(next: GeneralConfig, stats: Readonly<Record<AcademyStatKey, number>>): void {
    const layers = (next.dualLayerStats ?? {}) as Record<string, Record<string, unknown>>;
    const nested = next.stats as unknown as Record<string, number> | undefined;
    for (const key of ACADEMY_STAT_KEYS) {
        layers[key] = { ...layers[key], prowess: stats[key] };
        if (nested && typeof nested[key] === 'number') nested[key] = stats[key];
    }
    (next as unknown as { dualLayerStats: unknown }).dualLayerStats = layers;
}

export function applyAcademyGraduation(
    general: Readonly<GeneralConfig>,
    snapshot: Readonly<AcademyStateSnapshot>,
    /** tacticsGrantedBySkillApi：戰法由技能 API（skill.grant）寫入持有，這裡只算 newTactics、不改 learnedTactics（PROG-2-9204） */
    options: { tacticsGrantedBySkillApi?: boolean; /** 綠色因子候選戰法（已學會者自動排除） */ greenCandidates?: readonly string[] } = {},
): AcademyGraduationResult {
    if (!snapshot.graduated) throw new AcademyGraduationError('學府尚未結業');
    if (snapshot.childId !== general.id) throw new AcademyGraduationError(`快照屬於 ${snapshot.childId}，不是 ${general.id}`);
    const next = JSON.parse(JSON.stringify(general)) as GeneralConfig;
    const record = next as unknown as Record<string, number>;
    let statTotal = 0;
    for (const key of ACADEMY_STAT_KEYS) {
        record[key] = snapshot.stats[key];
        statTotal += snapshot.stats[key];
    }
    syncGrownStatsToDetailSources(next, snapshot.stats);
    const known = next.learnedTactics ?? [];
    const newTactics = snapshot.learnedTactics.filter((t, i, arr) => arr.indexOf(t) === i && !knowsTactic(known, t));
    if (!options.tacticsGrantedBySkillApi) next.learnedTactics = [...known, ...newTactics];
    const knownTraits = next.learnedTraits ?? [];
    const traits = snapshot.learnedTraits.filter((t, i, arr) => arr.indexOf(t) === i && knownTraits.indexOf(t) < 0);
    next.learnedTraits = [...knownTraits, ...traits];
    // 重入保護（審查高 1）：快照已記錄結業因子、且武將身上已有同一批因子，視為已結算過，
    // 不再 append 因子與生平印記、不再加成適性（這些是累加，不是覆寫）。
    // 審查中 3：因子清單為空時無從判斷是否已寫回（空集合恆被包含），不能當成已結算，否則適性加成永遠不套；
    // graduatedFactors !== undefined 只表示快照經過結算（Settle 一律寫入陣列），舊存檔缺欄位維持原行為。
    // 武將端結算旗標 academyGradSettled：第一次結業寫回時記下，之後重入（含空因子清單）不再加成適性。
    const settledFactors = snapshot.graduatedFactors;
    const flagged = next as GeneralConfig & { academyGradSettled?: boolean };
    const alreadySettled = flagged.academyGradSettled === true
        || (settledFactors !== undefined
            && settledFactors.length > 0
            && containsAllFactors(next.academyGraduationFactors ?? [], settledFactors));
    if (!alreadySettled) flagged.academyGradSettled = true;
    const careerMark = snapshot.graduatedCareerMark ?? null;
    if (careerMark) {
        next.careerMarks = dedupeCareerMarks([...(next.careerMarks ?? []), { id: careerMark.id, stars: careerMark.stars }]);
    }
    const aptitudeBoosts: AptitudeBoostOutcome[] = [];
    for (const target of alreadySettled ? [] : snapshot.pendingAptitudeBoosts ?? []) {
        const outcome = boostSingleAptitude(next, target);
        if (outcome) aptitudeBoosts.push(outcome);
    }
    const talent = readTalentAwakenState(snapshot.talentAwaken);
    let talentAwaken: AcademyGraduationResult['talentAwaken'] = null;
    if (talent.awakened) {
        // 舊存檔在效果欄位出現前就覺醒的，只記覺醒與等級，沒有主修屬性
        const stat = snapshot.talentAwakenEffect?.stat;
        talentAwaken = { academyId: snapshot.academyId, level: talentLevelOf(talent), ...(stat ? { stat } : {}) };
        next.academyTalentAwaken = { ...talentAwaken };
    }
    // 因子：新快照（有 inheritSeedHex）且未擲過才擲一次（同種子同結果）；舊快照缺欄位不補擲，視同 existing: []
    const grade = academyGradeOf(snapshot.stats, midtermMissRatingDeduction(snapshot.midtermMissed));
    const factorRng = snapshot.inheritSeedHex ? new AcademyRng(snapshot.inheritSeedHex, ACADEMY_TOTAL_TURNS + 1) : null;
    const greenPool = (options.greenCandidates ?? []).filter((id) => known.indexOf(id) < 0 && newTactics.indexOf(id) < 0);
    const graduationFactors = snapshot.graduatedFactors === undefined && factorRng
        ? rollGraduationFactors({ grade, greenCandidates: greenPool }, factorRng)
        : (snapshot.graduatedFactors ?? []).map((f) => ({ ...f }));
    if (graduationFactors.length > 0 && !alreadySettled) next.academyGraduationFactors = [...(next.academyGraduationFactors ?? []), ...graduationFactors];
    // 家學層級：只在第一次結算時累積點數並記一屆歷史（重入不重複加）；舊檔缺欄位由 read* 讀成零級
    let houseLearning: AcademyGraduationResult['houseLearning'] = null;
    // 冪等鍵：新快照用 inheritSeedHex（每屆不同，再入學才會再累積）；舊快照沒有種子，退回武將端結算旗標
    const houseKey = snapshot.inheritSeedHex;
    const houseHolder = next as GeneralConfig & { academyHouseSettledKey?: string };
    const houseCounted = houseKey ? houseHolder.academyHouseSettledKey === houseKey : alreadySettled;
    if (!houseCounted) {
        const before: HouseLearningState = readHouseLearningState(next.houseLearning);
        const after = accumulateHouseLearning(before, grade);
        if (after.graduations > before.graduations) {
            next.houseLearning = after;
            if (houseKey) houseHolder.academyHouseSettledKey = houseKey;
            const history = readGraduateHistory(next.academyGraduateHistory);
            // 各教官結業羈絆：與結算輸入（buildGraduationSettleInput）同一份名冊，供之後家學／稱號判定使用
            // 快照沒有 gimmickStatePayload（舊測試樁）時名冊為空
            const bondRoster = snapshot.gimmickStatePayload ? academyCourseRoster(snapshot) : [];
            next.academyGraduateHistory = appendGraduate(history, {
                cohort: after.graduations,
                academyId: snapshot.academyId,
                grade,
                titleId: null,
                factors: graduationFactors.map((f) => ({ ...f })),
                mentorBonds: Object.fromEntries(bondRoster.map((m) => [m.id, m.bond])),
            });
            houseLearning = { gain: after.points - before.points, points: after.points, levelBefore: houseLearningLevel(before), levelAfter: houseLearningLevel(after) };
        }
    }
    return { general: next, grade, statTotal, newTactics, traits, careerMark, aptitudeBoosts, talentAwaken, graduationFactors, houseLearning };
}
