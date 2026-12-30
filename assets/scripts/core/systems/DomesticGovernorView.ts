// @spec-source → 領地治理系統 §F 產出公式；內政新畫面設計（PROG-2-12384）；門檻見 resources/data/domestic-ux.json
/**
 * DomesticGovernorView — 內政選人用的顯示規則：彩圈分級、排序、推薦人選。純邏輯，不依賴 cc。
 *
 * 產出一律呼叫 domesticOutputFor，這裡不另寫公式；彩圈只看「這項工作用到的屬性」，
 * 因為五項工作的底數不同，用「多幾成」分級會讓偵查人人金圈。
 *
 * Unity 對照：像一個只讀的 ViewModel 工具類，門檻放在 ScriptableObject（這裡是 JSON）。
 */
import { DOMESTIC_TASK_IDS, domesticOutputFor, DomesticStats, DomesticTaskId } from './DomesticTasks';

/** 1 灰、2 綠、3 藍、4 紫、5 金 */
export type DomesticRingTier = 1 | 2 | 3 | 4 | 5;

export interface DomesticAdviceTuning {
    foodUrgent: number;
    troopsUrgent: number;
    foodWant: number;
    troopsWant: number;
}

export interface DomesticUxTuning {
    /** 綠、藍、紫、金的屬性下限（由小到大） */
    ringThresholds: readonly number[];
    /** 相關技能幾級以上才算「會」 */
    skillMinLevel: number;
    relatedSkills: Readonly<Record<DomesticTaskId, readonly string[]>>;
    advice: Readonly<DomesticAdviceTuning>;
}

/** 與 domestic-ux.json 同值的備援（資料還沒載入時使用；測試會比對兩邊一致） */
export const DEFAULT_DOMESTIC_UX: DomesticUxTuning = Object.freeze({
    ringThresholds: [55, 70, 80, 90],
    skillMinLevel: 2,
    relatedSkills: {
        farming: ['farming', 'foraging', 'woodcutting'],
        commerce: ['trading', 'street_stall', 'appraisal'],
        diplomacy: ['storytelling', 'poetry', 'music_tea', 'chess_art'],
        arms: ['spear_drill', 'wrestling', 'smithing', 'archery'],
        scouting: ['hunting', 'horse_care', 'stargazing', 'ferrying'],
    },
    advice: { foodUrgent: 50, troopsUrgent: 300, foodWant: 300, troopsWant: 1000 },
});

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** 讀 JSON；壞掉的欄位各自退回內建值，不讓一個錯字弄壞整個畫面 */
export function parseDomesticUx(raw: unknown): DomesticUxTuning {
    const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const base = DEFAULT_DOMESTIC_UX;
    const steps = source.ringThresholds;
    const stepsOk = Array.isArray(steps) && steps.length === 4 && steps.every((v, i) => isAmount(v) && (i === 0 || v > steps[i - 1]));
    const skills = (source.relatedSkills && typeof source.relatedSkills === 'object' ? source.relatedSkills : {}) as Record<string, unknown>;
    const relatedSkills = {} as Record<DomesticTaskId, readonly string[]>;
    for (const task of DOMESTIC_TASK_IDS) {
        const list = skills[task];
        relatedSkills[task] = Array.isArray(list) && list.every((id) => typeof id === 'string') ? list as string[] : base.relatedSkills[task];
    }
    const advice = { ...base.advice };
    const rawAdvice = (source.advice && typeof source.advice === 'object' ? source.advice : {}) as Record<string, unknown>;
    for (const key of Object.keys(advice) as (keyof DomesticAdviceTuning)[]) {
        const value = rawAdvice[key];
        if (isAmount(value)) advice[key] = value;
    }
    return {
        ringThresholds: stepsOk ? steps as number[] : base.ringThresholds,
        skillMinLevel: isAmount(source.skillMinLevel) ? source.skillMinLevel : base.skillMinLevel,
        relatedSkills,
        advice,
    };
}

/** 這項工作看的屬性（與產出公式的加權屬性一致；外交取智力、魅力平均） */
export function domesticTaskStat(task: DomesticTaskId, stats: Readonly<DomesticStats>): number {
    switch (task) {
        case 'farming': return stats.pol;
        case 'commerce': return stats.cha;
        case 'diplomacy': return (stats.int + stats.cha) / 2;
        case 'arms': return stats.str;
        case 'scouting': return stats.int;
    }
}

/** 彩圈等級；stats 傳入前要先套過幼兒打折 */
export function domesticRingTier(task: DomesticTaskId, stats: Readonly<DomesticStats>, tuning: DomesticUxTuning = DEFAULT_DOMESTIC_UX): DomesticRingTier {
    const value = domesticTaskStat(task, stats);
    return (1 + tuning.ringThresholds.filter((min) => value >= min).length) as DomesticRingTier;
}

/** 不能派的原因；busy 是已在別的工作，仍可調過來 */
export type DomesticPickBlock = 'academy' | 'mentor' | 'captive' | 'child-only' | 'occupied';

export interface DomesticPickPerson {
    id: string;
    name: string;
    stats: DomesticStats;
    /** 幼兒低效內政的倍率，預設 1；0 表示這項工作不能做 */
    efficiency?: number;
    /** 生活技能 id → 等級 */
    skills?: Readonly<Record<string, number>>;
    /** 目前主事的工作 */
    seatedTask?: DomesticTaskId | null;
    blocked?: DomesticPickBlock | null;
}

export interface DomesticPickRow {
    id: string;
    name: string;
    tier: DomesticRingTier;
    /** 由他主事時的產出（含縣令與事件） */
    output: number;
    /** 比沒有主事多多少；可能是負數 */
    gain: number;
    seatedTask: DomesticTaskId | null;
    blocked: DomesticPickBlock | null;
    /** 符合的相關技能（依設定順序第一個）；沒有為 null */
    skillId: string | null;
}

export interface DomesticPickContext {
    goldBonus?: number;
    multiplier?: number;
    tuning?: DomesticUxTuning;
}

function scaled(person: DomesticPickPerson): DomesticStats {
    const e = person.efficiency ?? 1;
    const { str, int, pol, cha } = person.stats;
    return e === 1 ? person.stats : { str: str * e, int: int * e, pol: pol * e, cha: cha * e };
}

export function domesticPickRow(task: DomesticTaskId, person: DomesticPickPerson, context: DomesticPickContext = {}): DomesticPickRow {
    const { goldBonus = 0, multiplier = 1, tuning = DEFAULT_DOMESTIC_UX } = context;
    const stats = scaled(person);
    const output = domesticOutputFor(task, stats, goldBonus, multiplier).amount;
    const gain = output - domesticOutputFor(task, null, goldBonus, multiplier).amount;
    return {
        id: person.id,
        name: person.name,
        tier: gain < 0 ? 1 : domesticRingTier(task, stats, tuning),
        output,
        gain,
        seatedTask: person.seatedTask ?? null,
        blocked: person.blocked ?? (person.efficiency === 0 ? 'child-only' : null),
        skillId: tuning.relatedSkills[task].find((id) => (person.skills?.[id] ?? 0) >= tuning.skillMinLevel) ?? null,
    };
}

/** 選人列：能派的依產出高到低，不能派的排最後；同分依 id，順序固定 */
export function buildDomesticPickRows(task: DomesticTaskId, people: readonly DomesticPickPerson[], context: DomesticPickContext = {}): DomesticPickRow[] {
    return people
        .map((person) => domesticPickRow(task, person, context))
        .sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked) || b.output - a.output || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export type DomesticLineLevel = 'strong' | 'mid' | 'weak';

/** 選人台詞的程度：紫、金或「藍圈且會相關技能」＝擅長；灰＝不擅長 */
export function domesticLineLevel(row: Readonly<DomesticPickRow>): DomesticLineLevel {
    if (row.tier >= 4 || (row.tier === 3 && row.skillId !== null)) return 'strong';
    return row.tier >= 2 ? 'mid' : 'weak';
}

/** 不擅長的人推薦誰：能派、圈比他高、產出最高的一位；沒有就回 null，不亂報名字 */
export function recommendDomesticGovernor(rows: readonly DomesticPickRow[], speakerId: string): DomesticPickRow | null {
    const speaker = rows.find((row) => row.id === speakerId);
    if (!speaker) return null;
    let best: DomesticPickRow | null = null;
    for (const row of rows) {
        if (row.id === speakerId || row.blocked || row.tier <= speaker.tier) continue;
        if (!best || row.output > best.output) best = row;
    }
    return best;
}
