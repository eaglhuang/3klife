// @spec-source → 學府培育心情季事件與期中達標規格書.md §4；賽馬娘式期中考達標目標（PROG-2-12275）
/**
 * AcademyMidtermTargets — 期中考達標目標（純函式，不依賴 cc，不改輸入物件）。
 *
 * - generateMidtermTargets(level)：依學堂等級（facilityLevel 0～N）產生這一屆的目標：
 *   五維一組（合計＋每項下限）、技能一組（已學戰法數）。難度與數值全讀 academy-midterm-targets.json。
 * - judgeMidtermTargets(targets, input)：判定兩組各自是否達標。
 * - settleMidtermTargets(judgement, ctx)：套用 JSON 裡的獎勵與後果：心情（clampMood 夾限）、
 *   學識點（餘額不低於 0）、教官羈絆。沒有目標（舊存檔沒這欄）時原樣回傳，不做任何事。
 * - 文字只回傳 i18n 鍵與參數；MIDTERM_TARGET_FALLBACK_ZH_TW 是缺譯時的繁中後備（鍵走 i18n-requests）。
 *
 * 與既有的 midtermGoal（五維總分門檻、評級扣分）並存，本檔不改那一套。
 */
import { clampMood } from './AcademyGrowthRules';
import { ACADEMY_STAT_KEYS, type AcademyStats } from './AcademyTypes';
import targetsJson from '../../../../resources/data/academy-midterm-targets.json';

export interface MidtermLevelRow {
    statTotalAtLeast: number;
    statEachAtLeast: number;
    tacticsAtLeast: number;
}

export interface MidtermOutcome {
    moodDelta: number;
    knowledgeDelta: number;
    mentorBond: Readonly<Record<string, number>>;
}

export interface MidtermTargetConfig {
    levels: Readonly<Record<string, MidtermLevelRow>>;
    outcomes: {
        stat: { met: MidtermOutcome; miss: MidtermOutcome };
        skill: { met: MidtermOutcome; miss: MidtermOutcome };
        allMetBonus: MidtermOutcome;
    };
}

export const ACADEMY_MIDTERM_TARGET_CONFIG = targetsJson as unknown as MidtermTargetConfig;

/** 這一屆的目標；可直接存進快照（純資料） */
export interface MidtermTargets {
    level: number;
    stat: { totalAtLeast: number; eachAtLeast: number };
    skill: { tacticsAtLeast: number };
}

export interface MidtermTargetInput {
    stats: AcademyStats;
    learnedTactics?: readonly string[];
}

export interface MidtermJudgement {
    stat: { met: boolean; total: number; belowKeys: string[] };
    skill: { met: boolean; count: number };
    allMet: boolean;
}

export interface MidtermSettleContext {
    mood?: number;
    knowledgePoints?: number;
    mentorBond?: Readonly<Record<string, number>>;
}

export interface MidtermSettlement {
    /** false＝沒有目標（舊存檔），其餘欄位原樣沿用輸入 */
    applied: boolean;
    mood: number;
    moodApplied: number;
    knowledgePoints: number;
    knowledgeApplied: number;
    mentorBond: Record<string, number>;
    /** 顯示用：實際套用的結果項目 */
    lines: { key: string; args: (string | number)[] }[];
}

function levelKeys(cfg: MidtermTargetConfig): number[] {
    return Object.keys(cfg.levels).map(Number).filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => a - b);
}

/** 等級夾在設定表範圍內；非整數、負數、缺值一律視為 0 級（舊存檔） */
export function clampMidtermLevel(level: unknown, cfg: MidtermTargetConfig = ACADEMY_MIDTERM_TARGET_CONFIG): number {
    const keys = levelKeys(cfg);
    if (keys.length === 0) return 0;
    if (typeof level !== 'number' || !Number.isFinite(level)) return keys[0];
    const n = Math.floor(level);
    return Math.max(keys[0], Math.min(keys[keys.length - 1], n));
}

export function generateMidtermTargets(level: unknown, cfg: MidtermTargetConfig = ACADEMY_MIDTERM_TARGET_CONFIG): MidtermTargets {
    const lv = clampMidtermLevel(level, cfg);
    const keys = levelKeys(cfg);
    // 設定表缺中間等級時，取不高於該級的最近一列
    let row: MidtermLevelRow | undefined = cfg.levels[String(lv)];
    for (let i = keys.length - 1; !row && i >= 0; i--) if (keys[i] <= lv) row = cfg.levels[String(keys[i])];
    const r = row ?? cfg.levels[String(keys[0])];
    return {
        level: lv,
        stat: { totalAtLeast: r.statTotalAtLeast, eachAtLeast: r.statEachAtLeast },
        skill: { tacticsAtLeast: r.tacticsAtLeast },
    };
}

/** 讀存檔裡的目標；欄位缺值或壞掉回 null（舊存檔不產生目標，行為不變） */
export function readMidtermTargets(raw: unknown): MidtermTargets | null {
    const r = raw as Partial<MidtermTargets> | null | undefined;
    if (!r || typeof r !== 'object') return null;
    const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    if (!ok(r.level) || !r.stat || !r.skill) return null;
    if (!ok(r.stat.totalAtLeast) || !ok(r.stat.eachAtLeast) || !ok(r.skill.tacticsAtLeast)) return null;
    return {
        level: Math.floor(r.level),
        stat: { totalAtLeast: r.stat.totalAtLeast, eachAtLeast: r.stat.eachAtLeast },
        skill: { tacticsAtLeast: r.skill.tacticsAtLeast },
    };
}

export function judgeMidtermTargets(targets: MidtermTargets, input: MidtermTargetInput): MidtermJudgement {
    let total = 0;
    const belowKeys: string[] = [];
    for (const key of ACADEMY_STAT_KEYS) {
        const v = input.stats[key] ?? 0;
        total += v;
        if (v < targets.stat.eachAtLeast) belowKeys.push(key);
    }
    const statMet = total >= targets.stat.totalAtLeast && belowKeys.length === 0;
    const count = input.learnedTactics ? new Set(input.learnedTactics).size : 0;
    const skillMet = count >= targets.skill.tacticsAtLeast;
    return { stat: { met: statMet, total, belowKeys }, skill: { met: skillMet, count }, allMet: statMet && skillMet };
}

const K = 'ui.academy.midtermTarget.';

/** 結算：獎懲全讀設定。targets 缺值（舊存檔）原樣回傳 */
export function settleMidtermTargets(
    targets: MidtermTargets | null | undefined,
    input: MidtermTargetInput,
    ctx: MidtermSettleContext,
    cfg: MidtermTargetConfig = ACADEMY_MIDTERM_TARGET_CONFIG,
): MidtermSettlement {
    const mood0 = clampMood(ctx.mood);
    const points0 = typeof ctx.knowledgePoints === 'number' && Number.isFinite(ctx.knowledgePoints)
        ? Math.max(0, Math.floor(ctx.knowledgePoints)) : 0;
    const bond: Record<string, number> = { ...(ctx.mentorBond ?? {}) };
    if (!targets) {
        return { applied: false, mood: mood0, moodApplied: 0, knowledgePoints: points0, knowledgeApplied: 0, mentorBond: bond, lines: [] };
    }
    const j = judgeMidtermTargets(targets, input);
    const picks: { tag: string; o: MidtermOutcome }[] = [
        { tag: j.stat.met ? 'stat.met' : 'stat.miss', o: j.stat.met ? cfg.outcomes.stat.met : cfg.outcomes.stat.miss },
        { tag: j.skill.met ? 'skill.met' : 'skill.miss', o: j.skill.met ? cfg.outcomes.skill.met : cfg.outcomes.skill.miss },
    ];
    if (j.allMet) picks.push({ tag: 'all.met', o: cfg.outcomes.allMetBonus });
    // 未使用：避免與心情獎懲重複計。本函式目前無正式呼叫端（只有測試引用），心情 moodDelta 不會實際套用。
    let moodSum = 0;
    let knowSum = 0;
    const lines: MidtermSettlement['lines'] = [];
    for (const { tag, o } of picks) {
        moodSum += o.moodDelta;
        knowSum += o.knowledgeDelta;
        for (const id of Object.keys(o.mentorBond)) bond[id] = (bond[id] ?? 0) + o.mentorBond[id];
        lines.push({ key: `${K}result.${tag}`, args: [o.moodDelta, o.knowledgeDelta] });
    }
    const mood = clampMood(mood0 + moodSum);
    const knowledgePoints = Math.max(0, points0 + knowSum);
    return {
        applied: true, mood, moodApplied: mood - mood0,
        knowledgePoints, knowledgeApplied: knowledgePoints - points0,
        mentorBond: bond, lines,
    };
}

/** 顯示用文字鍵與參數（畫面端套 i18n；缺譯退回 MIDTERM_TARGET_FALLBACK_ZH_TW） */
export function midtermTargetTexts(targets: MidtermTargets): { key: string; args: (string | number)[] }[] {
    return [
        { key: `${K}stat.desc`, args: [targets.stat.totalAtLeast, targets.stat.eachAtLeast] },
        { key: `${K}skill.desc`, args: [targets.skill.tacticsAtLeast] },
    ];
}

export const MIDTERM_TARGET_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '期中考目標',
    [`${K}stat.desc`]: '五維合計要到 {0}，每一項至少 {1}',
    [`${K}skill.desc`]: '至少學會 {0} 門戰法',
    [`${K}result.stat.met`]: '五維過關：心情 {0}、學識點 {1}',
    [`${K}result.stat.miss`]: '五維沒過：心情 {0}、學識點 {1}',
    [`${K}result.skill.met`]: '戰法過關：心情 {0}、學識點 {1}',
    [`${K}result.skill.miss`]: '戰法沒過：心情 {0}、學識點 {1}',
    [`${K}result.all.met`]: '兩項全過，額外加碼：心情 {0}、學識點 {1}',
};

/** 與 tr(key, zhTW) 同義：lookup 查不到（回 key 本身）就用繁中後備，並代入 {0}{1} */
export function midtermTargetText(lookup: (key: string) => string, key: string, ...args: (string | number)[]): string {
    const got = lookup(key);
    const template = got === key ? (MIDTERM_TARGET_FALLBACK_ZH_TW[key] ?? key) : got;
    return template.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] === undefined ? m : String(args[Number(i)])));
}
