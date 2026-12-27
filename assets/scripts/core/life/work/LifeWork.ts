/**
 * LifeWork — 武將到店裡打工的判定（純邏輯，不依賴 cc、不碰存檔、不發錢）。
 *
 * 看技能與個性決定三種結果：great 很好／ok 普通／flop 搞砸。
 * 少數武將在特定店有招牌橋段（張飛端茶砸杯子、呂布嚇跑客人）；技能練高，出糗的機會就變少。
 * 數值、台詞與動作都在 life-work-jobs.json。
 */
import type { GeneralPersonalityType } from '../../models/GeneralUnit';
import workJson from '../../../../resources/data/life-work-jobs.json';
import { hasWorkSkill, WORK_SKILL_WAGE_BONUS } from './WorkSkills';

export type LifeWorkGrade = 'great' | 'ok' | 'flop';
type ByGrade = Readonly<Record<LifeWorkGrade, number>>;

export interface LifeWorkJob {
    /** 這家店用得到的技能；取打工者最高的一項 */
    readonly skillIds: readonly string[];
    /** 個性合不合適：1 很合、0 沒影響、-1 很不合 */
    readonly personalityFit: Readonly<Record<GeneralPersonalityType, number>>;
    readonly act: string;
    /** 可選：這家店的工錢（整數，四種結果都付這個數）；沒填沿用全域 gold 表 */
    readonly gold?: number;
    /** 可選：這家店的經驗（整數，四種結果都給這個數）；沒填沿用全域 exp 表 */
    readonly exp?: number;
    /** 可選：這家店每季可打工次數；沒填沿用全域 perSeason */
    readonly perSeason?: number;
}

/** 招牌橋段：某武將在某些店，某種結果的機會變高 */
export interface LifeWorkQuirk {
    readonly id: string;
    readonly generalId: string;
    readonly venues: readonly string[];
    readonly grade: 'great' | 'flop';
    readonly boost: number;
}

/** 短動作的一步：clip 取自 q-motion-clips.json；fx 為特效代號 */
export interface LifeWorkActStep { readonly clip: string; readonly sec: number; readonly fx?: string }

export interface LifeWorkFile {
    readonly perSeason: number;
    readonly gold: ByGrade;
    readonly exp: ByGrade;
    readonly odds: Readonly<Record<'great' | 'greatPerLevel' | 'greatFit' | 'flop' | 'flopPerLevel' | 'flopFit' | 'min' | 'max', number>>;
    readonly jobs: Readonly<Record<string, LifeWorkJob>>;
    readonly quirks: readonly LifeWorkQuirk[];
    readonly acts: Readonly<Record<string, readonly LifeWorkActStep[]>>;
    readonly quirkActs: Readonly<Record<string, string>>;
    readonly lines: Readonly<Record<string, string>>;
    /** 結算時的一段小故事；fit 為適合的個性 */
    readonly stories: Readonly<Record<string, { readonly zh: string; readonly fit: readonly GeneralPersonalityType[] }>>;
}

export const LIFE_WORK = workJson as unknown as LifeWorkFile;

export interface LifeWorker {
    /** 武將正式 id（連字號寫法，例 zhang-fei），不是 lifeId */
    readonly generalId: string;
    readonly personality: GeneralPersonalityType;
    /** 某項生活技能的等級（0～5） */
    readonly levelOf: (skillId: string) => number;
}

export interface LifeWorkResult {
    readonly venueId: string;
    readonly generalId: string;
    readonly grade: LifeWorkGrade;
    /** 工錢，全部歸武將 */
    readonly gold: number;
    readonly skillId: string;
    readonly exp: number;
    /** 頭上那句話的翻譯鍵；中文備援在 LIFE_WORK.lines */
    readonly lineKey: string;
    /** 結算小故事的翻譯鍵；招牌橋段自己就是笑點，不配故事 */
    readonly storyKey: string | null;
    readonly act: string;
    /** 出現招牌橋段時為其 id，否則 null */
    readonly quirkId: string | null;
}

const MAX_LEVEL = 5;

export function workJobOf(venueId: string, file: LifeWorkFile = LIFE_WORK): LifeWorkJob | null {
    return Object.prototype.hasOwnProperty.call(file.jobs, venueId) ? file.jobs[venueId] : null;
}

/** 這家店每季可打工次數：店有填就用店的，否則用全域 perSeason */
export function workPerSeasonOf(venueId: string, file: LifeWorkFile = LIFE_WORK): number {
    const job = workJobOf(venueId, file);
    return job && typeof job.perSeason === 'number' ? job.perSeason : file.perSeason;
}

function bestSkill(job: LifeWorkJob, worker: LifeWorker): { id: string; level: number } {
    let best = { id: job.skillIds[0], level: 0 };
    for (const id of job.skillIds) {
        const level = Math.max(0, Math.min(MAX_LEVEL, worker.levelOf(id) || 0));
        if (level > best.level) best = { id, level };
    }
    return best;
}

function quirkOf(file: LifeWorkFile, venueId: string, generalId: string): LifeWorkQuirk | null {
    return file.quirks.find((q) => q.generalId === generalId && q.venues.indexOf(venueId) >= 0) ?? null;
}

/** 三種結果的機會，加起來為 1；沒有這份工作回 null */
export function workChances(venueId: string, worker: LifeWorker, file: LifeWorkFile = LIFE_WORK): Record<LifeWorkGrade, number> | null {
    const job = workJobOf(venueId, file);
    if (!job) return null;
    const o = file.odds;
    const { level } = bestSkill(job, worker);
    const fit = job.personalityFit[worker.personality] ?? 0;
    const quirk = quirkOf(file, venueId, worker.generalId);
    const clamp = (n: number): number => Math.max(o.min, Math.min(o.max, n));
    let great = o.great + o.greatPerLevel * level + o.greatFit * fit;
    let flop = o.flop - o.flopPerLevel * level - o.flopFit * fit;
    if (quirk?.grade === 'great') great += quirk.boost;
    if (quirk?.grade === 'flop') flop += quirk.boost * (1 - level / MAX_LEVEL);
    flop = clamp(flop);
    great = Math.min(clamp(great), 1 - flop);
    return { great, ok: 1 - great - flop, flop };
}

/** 擲一次結果。rng 回傳 [0,1)，用三次：決定結果、挑台詞、挑故事。forced＝小遊戲已打出的結果（不再擲結果，只挑台詞與故事） */
export function rollLifeWork(venueId: string, worker: LifeWorker, rng: () => number, file: LifeWorkFile = LIFE_WORK, forced?: LifeWorkGrade): LifeWorkResult | null {
    const job = workJobOf(venueId, file);
    const odds = workChances(venueId, worker, file);
    if (!job || !odds) return null;
    const roll = (): LifeWorkGrade => {
        const r = rng();
        return r < odds.flop ? 'flop' : r < odds.flop + odds.great ? 'great' : 'ok';
    };
    const rolled: LifeWorkGrade = forced ?? roll();
    const steady = venueId === 'out_ferry' && hasWorkSkill('steady_ferry', worker.levelOf);
    const grade: LifeWorkGrade = steady && rolled === 'flop' ? 'ok' : rolled;
    const bonus = (venueId === 'mkt_smithy' && hasWorkSkill('good_steel', worker.levelOf))
        || (venueId === 'mkt_grocery' && hasWorkSkill('abacus', worker.levelOf)) ? WORK_SKILL_WAGE_BONUS : 0;
    const quirk = quirkOf(file, venueId, worker.generalId);
    const hit = quirk && quirk.grade === grade ? quirk : null;
    const pick = (pool: string[]): string => pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
    const line = pick(Object.keys(file.lines).filter((k) => k.indexOf(`life.work.${venueId}.${grade}.`) === 0));
    const tales = Object.keys(file.stories).filter((k) => k.indexOf(`life.work.story.${venueId}.${grade}.`) === 0);
    const fitting = tales.filter((k) => file.stories[k].fit.indexOf(worker.personality) >= 0);
    return {
        venueId,
        generalId: worker.generalId,
        grade,
        gold: (typeof job.gold === 'number' ? job.gold : file.gold[grade]) + bonus,
        exp: typeof job.exp === 'number' ? job.exp : file.exp[grade],
        skillId: bestSkill(job, worker).id,
        lineKey: hit ? `life.work.quirk.${hit.id}` : line,
        storyKey: hit ? null : pick(fitting.length > 0 ? fitting : tales) ?? null,
        act: (hit && file.quirkActs[hit.id]) || `${job.act}_${grade}`,
        quirkId: hit ? hit.id : null,
    };
}

/** 短動作的步驟；代號不存在回空陣列 */
export function workActSteps(act: string, file: LifeWorkFile = LIFE_WORK): readonly LifeWorkActStep[] {
    return file.acts[act] ?? [];
}
