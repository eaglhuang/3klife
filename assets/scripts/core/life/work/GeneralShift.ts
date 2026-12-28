/**
 * GeneralShift — 武將的打工表：誰在哪上班、這一天什麼狀態、換季結多少工錢。
 * 全部是純函式（不依賴 cc、不發錢、不存檔、輸入相同結果相同）。資料在 life-general-work.json。
 * 發錢在 GameSession.settleSeasonPayroll（經 LifeWorkDesk.workAuto）。
 */
import dataJson from '../../../../resources/data/life-general-work.json';
import workJson from '../../../../resources/data/life-work-jobs.json';
import { hasWorkSkill, WORK_SKILL_WAGE_BONUS, type WorkSkillId } from './WorkSkills';
import { isAdultAge } from '../../../shared/rules/AgeGate';

export type JobId =
    | 'smith' | 'herb' | 'clinic' | 'tavern' | 'tea' | 'grocery' | 'ferry' | 'teach' | 'copy'
    | 'clerk' | 'drill' | 'escort' | 'stable' | 'farm' | 'tailor' | 'wood' | 'troupe' | 'story'
    | 'ledger' | 'kitchen' | 'guard' | 'govern' | 'qin' | 'silk' | 'star' | 'library' | 'wild';

export type ShiftKind = 'main' | 'side' | 'campus';
export type ShiftState = 'working' | 'off' | 'rest' | 'leave' | 'away';
export type ShiftAway = 'none' | 'academy' | 'away';
/** 君主私下興趣的地點：自家廚房／後院／書房 */
export type PrivatePlace = 'kitchen' | 'yard' | 'study';

export interface GeneralShift {
    generalId: string;
    jobId: JobId;
    kind: ShiftKind;
    state: ShiftState;
    sceneId: string;
    slots: readonly number[];
    skillId: string;
    iconKey: string;
    act: string | null;
    textKey: string;
    /** 君主的副業才有；其他人是 null */
    privatePlace: PrivatePlace | null;
}

export interface ShiftContext {
    seasonIndex: number;
    dayKey: number;
    slot: 1 | 2 | 3 | 4 | 5 | 6 | 7;
    awayOf(generalId: string): ShiftAway;
    moodOf(generalId: string): number;
    /** 實際年齡；不明（undefined／null）一律當未成年 */
    ageOf(generalId: string): number | null | undefined;
}

export interface SeasonWorkLine {
    generalId: string;
    jobId: JobId;
    gold: number;
    exp: Readonly<Record<string, number>>;
    note: 'full' | 'quarrel' | 'away' | 'campus';
    /** 這季發動的打工特技（沒有就省略） */
    skills?: readonly WorkSkillId[];
}

interface Wage { readonly gold: number; readonly exp: number }
export interface GeneralWorkJob {
    readonly sceneId: string;
    readonly slots: readonly number[];
    readonly skillIds: readonly string[];
    /** 玩家親派打工的同一家店（life-work-jobs.json），沿用它的動作 */
    readonly workVenueId?: string;
}
export interface GeneralWorkFile {
    readonly wages: { readonly main: Wage; readonly side: Wage; readonly campus: Wage; readonly quarrelPercent: number };
    readonly sideEveryDays: number;
    readonly restEveryDays: number;
    readonly leavePercent: number;
    readonly minorAge: number;
    readonly adultOnlyScenes: readonly string[];
    readonly minorJobId: JobId;
    /** 工作代號 → 打工小事件資料用的工作名 */
    readonly jobNames: Readonly<Record<string, string>>;
    /** 季末戰報每人一行的格式：{0} 名字、{1} 事件標題、{2} 事件內容 */
    readonly reportLine: string;
    readonly campus: { readonly sceneId: string; readonly jobIds: readonly JobId[] };
    readonly privateHobby: { readonly sceneId: string; readonly lords: readonly string[]; readonly places: Readonly<Record<string, PrivatePlace>> };
    readonly jobs: Readonly<Record<string, GeneralWorkJob>>;
    /** 武將 id → [正職, 正職技能, 副業, 副業技能] */
    readonly assignments: Readonly<Record<string, readonly string[]>>;
}

const isCount = (n: unknown): boolean => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** 格式驗證；缺欄位、工作或技能對不上回 null */
export function parseGeneralWork(raw: unknown): GeneralWorkFile | null {
    const f = raw as GeneralWorkFile | null;
    if (!f || typeof f !== 'object' || !f.wages || !f.jobs || !f.assignments || !f.campus || !f.privateHobby) return null;
    const wages = [f.wages.main, f.wages.side, f.wages.campus];
    if (!wages.every((w) => !!w && isCount(w.gold) && isCount(w.exp)) || !isCount(f.wages.quarrelPercent)) return null;
    if (![f.sideEveryDays, f.restEveryDays].every((n) => isCount(n) && n > 0) || !isCount(f.leavePercent) || !isCount(f.minorAge)) return null;
    for (const job of Object.values(f.jobs)) {
        if (!job.sceneId || !job.skillIds?.length || !job.slots?.length || !job.slots.every((s) => isCount(s) && s >= 1 && s <= 7)) return null;
    }
    if (!f.jobs[f.minorJobId] || !f.campus.jobIds.every((j) => !!f.jobs[j])) return null;
    for (const a of Object.values(f.assignments)) {
        if (a.length !== 4 || !f.jobs[a[0]]?.skillIds.includes(a[1]) || !f.jobs[a[2]]?.skillIds.includes(a[3])) return null;
    }
    return f;
}

export const GENERAL_WORK = dataJson as unknown as GeneralWorkFile;

/** 固定的雜湊（FNV-1a）：休假、請假、輪班都靠它，不用存檔 */
function hashOf(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return h;
}

interface Duty { jobId: JobId; skillId: string; kind: ShiftKind }

function assignmentOf(generalId: string, file: GeneralWorkFile): readonly string[] | null {
    return Object.prototype.hasOwnProperty.call(file.assignments, generalId) ? file.assignments[generalId] : null;
}

function campusDuty(generalId: string, file: GeneralWorkFile): Duty {
    const jobId = file.campus.jobIds[hashOf(generalId) % file.campus.jobIds.length];
    return { jobId, skillId: file.jobs[jobId].skillIds[0], kind: 'campus' };
}

/** 正職或副業；未成年碰到酒樓、客棧、賭坊改做 minorJobId（君主在自家做的不算進店） */
function dutyOf(generalId: string, a: readonly string[], side: boolean, age: number | null | undefined, file: GeneralWorkFile): Duty {
    const jobId = a[side ? 2 : 0] as JobId;
    if (!isAdultAge(age) && file.adultOnlyScenes.includes(file.jobs[jobId].sceneId)) {
        return { jobId: file.minorJobId, skillId: file.jobs[file.minorJobId].skillIds[0], kind: side ? 'side' : 'main' };
    }
    return { jobId, skillId: a[side ? 3 : 1], kind: side ? 'side' : 'main' };
}

/** 這人現在在哪上班、做什麼、狀態；名冊沒有此人回 null */
export function shiftOf(generalId: string, ctx: ShiftContext, file: GeneralWorkFile = GENERAL_WORK): GeneralShift | null {
    const a = assignmentOf(generalId, file);
    if (!a) return null;
    const away = ctx.awayOf(generalId);
    const side = (ctx.dayKey + hashOf(generalId)) % file.sideEveryDays === 0;
    const duty = away === 'academy' ? campusDuty(generalId, file) : dutyOf(generalId, a, side, ctx.ageOf(generalId), file);
    const job = file.jobs[duty.jobId];
    const hobby = duty.kind === 'side' && file.privateHobby.lords.includes(generalId);
    const privatePlace = hobby ? file.privateHobby.places[duty.jobId] ?? 'study' : null;
    const sceneId = duty.kind === 'campus' ? file.campus.sceneId : hobby ? file.privateHobby.sceneId : job.sceneId;
    // 學府與自家的營業時段和原本的店不同，照原工作的前兩段會對不上門
    const slots = duty.kind === 'campus' ? CAMPUS_SLOTS : hobby ? HOME_SLOTS : job.slots;
    const state: ShiftState = away === 'away' ? 'away'
        : ctx.moodOf(generalId) < 0 && hashOf(`leave|${generalId}|${ctx.seasonIndex}|${ctx.dayKey}`) % 100 < file.leavePercent ? 'leave'
        : (hashOf(`rest|${generalId}|${ctx.seasonIndex}`) + ctx.dayKey) % file.restEveryDays === 0 ? 'rest'
        : slots.includes(ctx.slot) ? 'working' : 'off';
    const venueJobs = (workJson as unknown as { jobs: Record<string, { act: string }> }).jobs;
    return {
        generalId,
        jobId: duty.jobId,
        kind: duty.kind,
        state,
        sceneId,
        slots,
        skillId: duty.skillId,
        iconKey: `life-skill/${duty.skillId}`,
        act: !hobby && duty.kind !== 'campus' && job.workVenueId ? venueJobs[job.workVenueId]?.act ?? null : null,
        textKey: privatePlace ? `life.job.private.${duty.jobId}.${state}` : `life.job.${duty.jobId}.${state}`,
        privatePlace,
    };
}

const CAMPUS_SLOTS: readonly number[] = [2, 4];
const HOME_SLOTS: readonly number[] = [3, 4];

/** 這個場景現在有誰在上班（只回 state='working'） */
export function shiftsAt(sceneId: string, generalIds: readonly string[], ctx: ShiftContext, file: GeneralWorkFile = GENERAL_WORK): GeneralShift[] {
    const out: GeneralShift[] = [];
    for (const id of generalIds) {
        const s = shiftOf(id, ctx, file);
        if (s && s.state === 'working' && s.sceneId === sceneId) out.push(s);
    }
    return out;
}

/** 換季時這人的自動工錢與經驗；名冊沒有此人回 null。在外整季沒有 */
export function seasonWorkLineOf(
    generalId: string,
    fact: { away: ShiftAway; quarrel: boolean; age: number; levelOf?: (skillId: string) => number },
    file: GeneralWorkFile = GENERAL_WORK,
): SeasonWorkLine | null {
    const a = assignmentOf(generalId, file);
    if (!a) return null;
    const { wages } = file;
    const cut = (gold: number): number => (fact.quarrel ? Math.floor((gold * wages.quarrelPercent) / 100) : gold);
    if (fact.away === 'academy') {
        const duty = campusDuty(generalId, file);
        return { generalId, jobId: duty.jobId, gold: cut(wages.campus.gold), exp: { [duty.skillId]: wages.campus.exp }, note: 'campus' };
    }
    const main = dutyOf(generalId, a, false, fact.age, file);
    if (fact.away === 'away') return { generalId, jobId: main.jobId, gold: 0, exp: {}, note: 'away' };
    const side = dutyOf(generalId, a, true, fact.age, file);
    const exp: Record<string, number> = { [main.skillId]: wages.main.exp };
    exp[side.skillId] = (exp[side.skillId] ?? 0) + wages.side.exp;
    // 特技：這季工作有用到該技能（會打算盤看有沒有在雜貨鋪上工）才發動
    const levelOf = fact.levelOf ?? (() => 0);
    const skills: WorkSkillId[] = [];
    let bonus = 0;
    if (exp.smithing !== undefined && hasWorkSkill('good_steel', levelOf)) { skills.push('good_steel'); bonus += WORK_SKILL_WAGE_BONUS; }
    if ((main.jobId === 'grocery' || side.jobId === 'grocery') && hasWorkSkill('abacus', levelOf)) { skills.push('abacus'); bonus += WORK_SKILL_WAGE_BONUS; }
    if (exp.storytelling !== undefined && hasWorkSkill('rapt_audience', levelOf)) skills.push('rapt_audience');
    if (exp.farming !== undefined && hasWorkSkill('harvest', levelOf)) skills.push('harvest');
    if (exp.cooking_brew !== undefined && hasWorkSkill('signature_dish', levelOf)) skills.push('signature_dish');
    return {
        generalId, jobId: main.jobId, gold: cut(wages.main.gold + wages.side.gold + bonus), exp,
        note: fact.quarrel ? 'quarrel' : 'full', ...(skills.length > 0 ? { skills } : {}),
    };
}
