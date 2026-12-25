/**
 * WorkEvents — 打工小事件（general-work-events-81.json）的格式驗證與固定抽法（只顯示，不影響工錢）。
 * 壞資料跳過並回報；整檔缺或空就回空清單，呼叫端用原本的小事當備援。props／motion／mood 目前沒有畫面接口，不讀。
 */
import dataJson from '../../../../resources/data/general-work-events-81.json';

export type WorkEventGrade = 'great' | 'ok' | 'flop';

export interface WorkEvent { readonly id: string; readonly job: string; readonly grade: WorkEventGrade; readonly title: string; readonly summary: string }

const GRADES: Readonly<Record<string, WorkEventGrade>> = { great: 'great', ok: 'ok', normal: 'ok', flop: 'flop', fail: 'flop' };
/** 抽中大成功／搞砸的百分比，其餘是普通 */
const GREAT_PERCENT = 20;
const FLOP_PERCENT = 15;

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** jobNames＝認得的工作中文名；不認得的工作、缺欄位、重複 id 都跳過 */
export function parseWorkEvents(raw: unknown, jobNames: ReadonlySet<string>): { events: WorkEvent[]; errors: string[] } {
    const items = (raw as { items?: unknown } | null | undefined)?.items;
    if (!Array.isArray(items)) return { events: [], errors: ['缺 items 陣列'] };
    const events: WorkEvent[] = [];
    const errors: string[] = [];
    const seen = new Set<string>();
    items.forEach((item, i) => {
        const x = (item ?? {}) as Record<string, unknown>;
        const grade = typeof x.grade === 'string' && Object.prototype.hasOwnProperty.call(GRADES, x.grade) ? GRADES[x.grade] : undefined;
        const bad = !isText(x.id) || seen.has(x.id) ? 'id'
            : !isText(x.job) || !jobNames.has(x.job) ? 'job'
            : !grade ? 'grade'
            : !isText(x.title) ? 'title'
            : !isText(x.summary) ? 'summary' : null;
        if (bad) { errors.push(`第 ${i + 1} 筆 ${String(x.id)}：${bad}`); return; }
        seen.add(x.id as string);
        events.push({ id: x.id as string, job: x.job as string, grade: grade!, title: x.title as string, summary: x.summary as string });
    });
    return { events, errors };
}

/** 固定雜湊（FNV-1a） */
function hashOf(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return h;
}

/** 這季這人的工作小事：先固定抽結果，再從該工作該結果裡固定抽一則；沒有就 null */
export function pickWorkEvent(events: readonly WorkEvent[], jobName: string, generalId: string, season: number): WorkEvent | null {
    const roll = hashOf(`grade|${season}|${generalId}`) % 100;
    const grade: WorkEventGrade = roll < GREAT_PERCENT ? 'great' : roll < GREAT_PERCENT + FLOP_PERCENT ? 'flop' : 'ok';
    const pool = events.filter((e) => e.job === jobName && e.grade === grade);
    return pool.length > 0 ? pool[hashOf(`event|${season}|${generalId}`) % pool.length] : null;
}

export const WORK_EVENTS_RAW: unknown = dataJson;
