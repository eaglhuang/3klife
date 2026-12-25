/**
 * GeneralWorkStory — 武將自己上班的小事：點當班的人看一句、季末戰報每人一行。
 * 依季／日／武將固定抽（不存檔、不發錢）；工作名與行格式在 life-general-work.json。
 */
import { GENERAL_WORK, seasonWorkLineOf, type ShiftAway } from './GeneralShift';
import { parseWorkEvents, pickWorkEvent, WORK_EVENTS_RAW, type WorkEvent } from './WorkEvents';

const EVENTS = parseWorkEvents(WORK_EVENTS_RAW, new Set(Object.values(GENERAL_WORK.jobNames))).events;

/** day 有給＝當班那一天的小事；沒給＝整季的代表一則 */
export function jobEventOf(jobId: string, generalId: string, season: number, day?: number): WorkEvent | null {
    const who = day === undefined ? generalId : `${generalId}|${day}`;
    return pickWorkEvent(EVENTS, GENERAL_WORK.jobNames[jobId] ?? '', who, season);
}

export interface SeasonWorker { readonly id: string; readonly name: string; readonly away: ShiftAway; readonly age: number }

/** 剛結束那一季的上班紀事；名冊外與在外的人不列 */
export function seasonWorkStoryLines(workers: readonly SeasonWorker[], season: number): string[] {
    const lines: string[] = [];
    for (const w of workers) {
        const work = seasonWorkLineOf(w.id, { away: w.away, quarrel: false, age: w.age });
        if (!work || work.note === 'away') continue;
        const event = jobEventOf(work.jobId, w.id, season);
        if (!event) continue;
        lines.push(GENERAL_WORK.reportLine.replace('{0}', w.name).replace('{1}', event.title).replace('{2}', event.summary));
    }
    return lines;
}
