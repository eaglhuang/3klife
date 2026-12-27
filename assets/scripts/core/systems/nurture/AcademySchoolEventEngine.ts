/**
 * AcademySchoolEventEngine — 學府隨機事件選取與結算（純函式，不依賴 cc，PROG-2-10535）
 *
 * - selectEligibleSchoolEvents(events, ctx)：依季節／年齡／血統（childOrigin）／前置事件／好感下限／屬性下限篩出可觸發事件。
 * - pickSchoolRandomEvent(events, ctx, rng)：在可觸發事件中加權抽一則；權重用 IDeterministicRng，可注入種子重播。
 * - settleSchoolEvent(event, optionId, ctx)：套用所選選項的好感與屬性變化，回傳新狀態（不改動輸入）。
 * - parseSchoolRandomEvents(raw)：事件表資料防呆；格式錯的事件會被略過並回報錯誤，不會讓整張表失效。
 *
 * 資料來源：assets/resources/data/life-school-random-events.json（Antigravity 包4，PR #2968）。
 * 選項可選填 moodDelta（心情，整數，結果夾在心情上下限內）與 knowledgeDelta（學識點，整數，餘額不低於 0）；
 * 舊事件沒有這兩個欄位時視為 0，結算結果與舊版完全相同（PROG-2-12273）。
 * 規則假設（規格未明文，先採保守預設）：
 *   - 同一則事件在同一修業期內只觸發一次（doneEventIds 內者不再列入候選）。
 *   - 好感與屬性變化只做加減，不在引擎內夾限（上限由呼叫端 UI／存檔層決定）。
 *
 * Unity 對照：像一個無 MonoBehaviour 的 EventDirector，給定狀態與亂數源就得到固定結果。
 */
import { IDeterministicRng } from './AcademyTypes';
import { clampMood } from './AcademyGrowthRules';
import { ACADEMY_MOOD_STAGES, moodStageOf } from './AcademyMood';

export const SCHOOL_EVENT_SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type SchoolEventSeason = typeof SCHOOL_EVENT_SEASONS[number];

/** 與 LineageCompatAndArtModel 的 origin 列舉對齊：biological（親生）／orphan（孤兒）／reborn（轉生） */
export const SCHOOL_EVENT_CHILD_ORIGINS = ['biological', 'orphan', 'reborn'] as const;
export type SchoolEventChildOrigin = typeof SCHOOL_EVENT_CHILD_ORIGINS[number];

/** 事件 trigger.season／childOrigin 可用的萬用值 */
export const SCHOOL_EVENT_ANY = 'any';

export interface SchoolEventTrigger {
    season: SchoolEventSeason | typeof SCHOOL_EVENT_ANY;
    minAge: number;
    maxAge: number;
    childOrigin: SchoolEventChildOrigin | typeof SCHOOL_EVENT_ANY;
    requiresEventDone?: string;
    /** 好感下限：導師 id → 最低好感 */
    minMentorBond?: Readonly<Record<string, number>>;
    /** 屬性下限：屬性 key → 最低值 */
    minStats?: Readonly<Record<string, number>>;
}

export interface SchoolEventOption {
    id: string;
    label: Readonly<Record<string, string>>;
    mentorBondDelta: Readonly<Record<string, number>>;
    statDelta: Readonly<Record<string, number>>;
    /** 心情變化（整數，選填；缺值視為 0）。結算時夾在心情上下限內 */
    moodDelta?: number;
    /** 學識點變化（整數，選填；缺值視為 0）。結算時餘額不低於 0 */
    knowledgeDelta?: number;
    /** 只給成年學員的選項（戀愛話題等） */
    adultOnly?: boolean;
    /** 語系鍵（選填）；label 為 zh-TW 退回字 */
    labelKey?: string;
    /** 成敗判定（選填）：有此欄位時，屬性變化依結果再疊加上去 */
    check?: SchoolEventCheck;
}

export interface SchoolEventOutcome {
    textKey: string;
    text: Readonly<Record<string, string>>;
    statDelta: Readonly<Record<string, number>>;
}

export interface SchoolEventCheck {
    /** 判定屬性：不低於目前各屬性平均＝成功 */
    stat: string;
    /** 心情段（0～4）達此值必定成功；只在五段心情開啟時生效 */
    sureMoodStage?: number;
    success: SchoolEventOutcome;
    fail: SchoolEventOutcome;
}

export interface SchoolRandomEvent {
    id: string;
    /** 抽選權重，預設 1；須為正整數 */
    weight?: number;
    trigger: SchoolEventTrigger;
    title: Readonly<Record<string, string>>;
    description: Readonly<Record<string, string>>;
    /** 語系鍵（選填）；title／description 為 zh-TW 退回字 */
    titleKey?: string;
    descriptionKey?: string;
    options: readonly SchoolEventOption[];
}

/** 篩選與抽選所需的當下狀態（純資料） */
export interface SchoolEventContext {
    season: string;
    age: number;
    /** 原始字串即可，未知值會被視為「沒有血統」，只能匹配 childOrigin 為 any 的事件 */
    childOrigin: string | null | undefined;
    doneEventIds: readonly string[];
    mentorBond: Readonly<Record<string, number>>;
    stats: Readonly<Record<string, number>>;
    /** 目前心情；缺值視為心情初始值（clampMood 的預設） */
    mood?: number;
    /** 目前學識點餘額；缺值視為 0 */
    knowledgePoints?: number;
}

export interface SchoolEventSettlement {
    eventId: string;
    optionId: string;
    mentorBond: Record<string, number>;
    stats: Record<string, number>;
    doneEventIds: string[];
    /** 結算後的心情（已夾限） */
    mood: number;
    /** 心情實際變動量（被上下限吃掉後的差額）；0 代表沒變 */
    moodApplied: number;
    /** 結算後的學識點餘額（不低於 0） */
    knowledgePoints: number;
    /** 學識點實際變動量（扣到 0 為止）；0 代表沒變 */
    knowledgeApplied: number;
    /** 有成敗判定的選項才有值 */
    succeeded?: boolean;
    outcome?: SchoolEventOutcome;
}

export class AcademySchoolEventError extends Error {
    public constructor(message: string) {
        super(message);
        this.name = 'AcademySchoolEventError';
    }
}

/** 將未知輸入正規化為血統列舉；無法辨識回傳 null（防呆） */
export function normalizeSchoolEventChildOrigin(raw: unknown): SchoolEventChildOrigin | null {
    if (typeof raw !== 'string') return null;
    return (SCHOOL_EVENT_CHILD_ORIGINS as readonly string[]).indexOf(raw) >= 0
        ? (raw as SchoolEventChildOrigin)
        : null;
}

function isEventEligible(event: SchoolRandomEvent, ctx: SchoolEventContext): boolean {
    const t = event.trigger;
    if (ctx.doneEventIds.indexOf(event.id) >= 0) return false;
    if (t.season !== SCHOOL_EVENT_ANY && t.season !== ctx.season) return false;
    if (ctx.age < t.minAge || ctx.age > t.maxAge) return false;
    if (t.childOrigin !== SCHOOL_EVENT_ANY) {
        const origin = normalizeSchoolEventChildOrigin(ctx.childOrigin);
        if (origin === null || origin !== t.childOrigin) return false;
    }
    if (t.requiresEventDone !== undefined && ctx.doneEventIds.indexOf(t.requiresEventDone) < 0) return false;
    if (t.minMentorBond) {
        for (const mentorId of Object.keys(t.minMentorBond)) {
            if ((ctx.mentorBond[mentorId] ?? 0) < t.minMentorBond[mentorId]) return false;
        }
    }
    if (t.minStats) {
        for (const statKey of Object.keys(t.minStats)) {
            if ((ctx.stats[statKey] ?? 0) < t.minStats[statKey]) return false;
        }
    }
    return true;
}

/** 回傳目前可觸發的事件（保持輸入順序） */
export function selectEligibleSchoolEvents(
    events: readonly SchoolRandomEvent[],
    ctx: SchoolEventContext,
): SchoolRandomEvent[] {
    return events.filter((event) => isEventEligible(event, ctx));
}

/** 在可觸發事件中加權抽一則；沒有可觸發事件回傳 null。權重來自 rng，同種子同結果。 */
export function pickSchoolRandomEvent(
    events: readonly SchoolRandomEvent[],
    ctx: SchoolEventContext,
    rng: IDeterministicRng,
    salt = 'school-random-event',
): SchoolRandomEvent | null {
    const eligible = selectEligibleSchoolEvents(events, ctx);
    if (eligible.length === 0) return null;
    const weights = eligible.map((event) => event.weight ?? 1);
    const index = rng.pickWeighted(weights, salt);
    return eligible[index] ?? null;
}

function isCheckPassed(check: SchoolEventCheck, stats: Readonly<Record<string, number>>, mood: number): boolean {
    if (ACADEMY_MOOD_STAGES.enabled && check.sureMoodStage !== undefined && moodStageOf(mood) >= check.sureMoodStage) return true;
    const values = Object.keys(stats).map((k) => stats[k]);
    const total = values.reduce((sum, v) => sum + v, 0);
    // 乘法比較避開平均的小數誤差
    return (stats[check.stat] ?? 0) * values.length >= total;
}

/** 結算所選選項：好感與屬性依 delta 相加，事件寫入已完成清單。輸入狀態不會被改動。 */
export function settleSchoolEvent(
    event: SchoolRandomEvent,
    optionId: string,
    ctx: SchoolEventContext,
): SchoolEventSettlement {
    const option = event.options.find((o) => o.id === optionId);
    if (!option) {
        throw new AcademySchoolEventError(`學府事件 "${event.id}" 沒有選項 "${optionId}"`);
    }
    const mentorBond: Record<string, number> = { ...ctx.mentorBond };
    for (const mentorId of Object.keys(option.mentorBondDelta)) {
        mentorBond[mentorId] = (mentorBond[mentorId] ?? 0) + option.mentorBondDelta[mentorId];
    }
    const stats: Record<string, number> = { ...ctx.stats };
    for (const statKey of Object.keys(option.statDelta)) {
        stats[statKey] = (stats[statKey] ?? 0) + option.statDelta[statKey];
    }
    const succeeded = option.check ? isCheckPassed(option.check, ctx.stats, clampMood(ctx.mood)) : undefined;
    const outcome = option.check ? (succeeded ? option.check.success : option.check.fail) : undefined;
    if (outcome) {
        for (const statKey of Object.keys(outcome.statDelta)) {
            stats[statKey] = (stats[statKey] ?? 0) + outcome.statDelta[statKey];
        }
    }
    const doneEventIds = ctx.doneEventIds.indexOf(event.id) >= 0
        ? [...ctx.doneEventIds]
        : [...ctx.doneEventIds, event.id];
    const mood0 = clampMood(ctx.mood);
    const mood = clampMood(mood0 + (option.moodDelta ?? 0));
    const points0 = typeof ctx.knowledgePoints === 'number' && Number.isFinite(ctx.knowledgePoints)
        ? Math.max(0, Math.floor(ctx.knowledgePoints))
        : 0;
    const knowledgePoints = Math.max(0, points0 + (option.knowledgeDelta ?? 0));
    return {
        eventId: event.id, optionId, mentorBond, stats, doneEventIds,
        mood, moodApplied: mood - mood0,
        knowledgePoints, knowledgeApplied: knowledgePoints - points0,
        succeeded, outcome,
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumberMap(value: unknown): value is Record<string, number> {
    if (!isRecord(value)) return false;
    return Object.keys(value).every((k) => typeof value[k] === 'number' && Number.isFinite(value[k] as number));
}

function isLocaleMap(value: unknown): value is Record<string, string> {
    if (!isRecord(value)) return false;
    return Object.keys(value).length > 0 && Object.keys(value).every((k) => typeof value[k] === 'string');
}

function parseOutcome(raw: unknown): SchoolEventOutcome | null {
    if (!isRecord(raw) || typeof raw.textKey !== 'string' || !isLocaleMap(raw.text) || !isNumberMap(raw.statDelta)) return null;
    return { textKey: raw.textKey, text: raw.text, statDelta: raw.statDelta };
}

function parseCheck(raw: unknown): SchoolEventCheck | null {
    if (!isRecord(raw) || typeof raw.stat !== 'string') return null;
    const success = parseOutcome(raw.success);
    const fail = parseOutcome(raw.fail);
    if (!success || !fail) return null;
    if (raw.sureMoodStage !== undefined && !Number.isInteger(raw.sureMoodStage)) return null;
    const check: SchoolEventCheck = { stat: raw.stat, success, fail };
    if (raw.sureMoodStage !== undefined) check.sureMoodStage = raw.sureMoodStage as number;
    return check;
}

function parseOption(raw: unknown): SchoolEventOption | null {
    if (!isRecord(raw)) return null;
    if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
    if (!isLocaleMap(raw.label)) return null;
    if (!isNumberMap(raw.mentorBondDelta) || !isNumberMap(raw.statDelta)) return null;
    // 心情與學識點：選填，有值就必須是整數（小數會讓帳本與心情階段對不上）
    if (raw.moodDelta !== undefined && !Number.isInteger(raw.moodDelta)) return null;
    if (raw.knowledgeDelta !== undefined && !Number.isInteger(raw.knowledgeDelta)) return null;
    const option: SchoolEventOption = {
        id: raw.id,
        label: raw.label,
        mentorBondDelta: raw.mentorBondDelta,
        statDelta: raw.statDelta,
    };
    if (raw.moodDelta !== undefined) option.moodDelta = raw.moodDelta as number;
    if (raw.knowledgeDelta !== undefined) option.knowledgeDelta = raw.knowledgeDelta as number;
    if (raw.adultOnly === true) option.adultOnly = true;
    if (typeof raw.labelKey === 'string') option.labelKey = raw.labelKey;
    if (raw.check !== undefined) {
        const check = parseCheck(raw.check);
        if (!check) return null;
        option.check = check;
    }
    return option;
}

function parseTrigger(raw: unknown): SchoolEventTrigger | null {
    if (!isRecord(raw)) return null;
    const seasonOk = raw.season === SCHOOL_EVENT_ANY
        || (SCHOOL_EVENT_SEASONS as readonly unknown[]).indexOf(raw.season) >= 0;
    if (!seasonOk) return null;
    if (typeof raw.minAge !== 'number' || typeof raw.maxAge !== 'number' || raw.minAge > raw.maxAge) return null;
    // 未知血統值不做過濾放行，直接判為格式錯誤，避免事件被靜默地永遠/隨時觸發
    const originOk = raw.childOrigin === SCHOOL_EVENT_ANY
        || normalizeSchoolEventChildOrigin(raw.childOrigin) !== null;
    if (!originOk) return null;
    const trigger: SchoolEventTrigger = {
        season: raw.season as SchoolEventSeason | typeof SCHOOL_EVENT_ANY,
        minAge: raw.minAge,
        maxAge: raw.maxAge,
        childOrigin: raw.childOrigin as SchoolEventChildOrigin | typeof SCHOOL_EVENT_ANY,
    };
    if (raw.requiresEventDone !== undefined) {
        if (typeof raw.requiresEventDone !== 'string') return null;
        trigger.requiresEventDone = raw.requiresEventDone;
    }
    if (raw.minMentorBond !== undefined) {
        if (!isNumberMap(raw.minMentorBond)) return null;
        trigger.minMentorBond = raw.minMentorBond;
    }
    if (raw.minStats !== undefined) {
        if (!isNumberMap(raw.minStats)) return null;
        trigger.minStats = raw.minStats;
    }
    return trigger;
}

export interface SchoolEventParseResult {
    events: SchoolRandomEvent[];
    errors: string[];
}

/**
 * 解析事件表原始資料（JSON 讀進來的 unknown）。格式錯或 id 重複的事件會被略過並記錄於 errors，
 * 其餘合格事件照常回傳。
 */
export function parseSchoolRandomEvents(raw: unknown): SchoolEventParseResult {
    const errors: string[] = [];
    const events: SchoolRandomEvent[] = [];
    const list = isRecord(raw) ? raw.events : undefined;
    if (!Array.isArray(list)) {
        return { events, errors: ['events 必須是陣列'] };
    }
    const seen = new Set<string>();
    list.forEach((item, index) => {
        const id = isRecord(item) && typeof item.id === 'string' ? item.id : `#${index}`;
        if (!isRecord(item) || typeof item.id !== 'string' || item.id.length === 0) {
            errors.push(`事件 ${id}：缺少 id`);
            return;
        }
        if (seen.has(item.id)) {
            errors.push(`事件 ${id}：id 重複`);
            return;
        }
        const trigger = parseTrigger(item.trigger);
        if (!trigger) {
            errors.push(`事件 ${id}：trigger 格式錯誤`);
            return;
        }
        if (!isLocaleMap(item.title) || !isLocaleMap(item.description)) {
            errors.push(`事件 ${id}：title／description 格式錯誤`);
            return;
        }
        if (!Array.isArray(item.options) || item.options.length === 0) {
            errors.push(`事件 ${id}：options 為空`);
            return;
        }
        const options: SchoolEventOption[] = [];
        for (const rawOption of item.options) {
            const option = parseOption(rawOption);
            if (option) options.push(option);
        }
        if (options.length !== item.options.length) {
            errors.push(`事件 ${id}：有選項格式錯誤`);
            return;
        }
        const weight = item.weight;
        if (weight !== undefined && (!Number.isInteger(weight) || (weight as number) <= 0)) {
            errors.push(`事件 ${id}：weight 必須為正整數`);
            return;
        }
        seen.add(item.id);
        events.push({
            titleKey: typeof item.titleKey === 'string' ? item.titleKey : undefined,
            descriptionKey: typeof item.descriptionKey === 'string' ? item.descriptionKey : undefined,
            id: item.id,
            weight: weight as number | undefined,
            trigger,
            title: item.title,
            description: item.description,
            options,
        });
    });
    return { events, errors };
}
