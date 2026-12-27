/**
 * LifeShiftView — 打工表接到畫面：這個時段誰去哪家店當班、誰剛下班、掛哪張工作圖。
 * 純邏輯（不依賴 cc、不發錢、不存檔）。排班規則在 core/life/work/GeneralShift。
 */
import { shiftOf, type ShiftContext } from '../../core/life/work/GeneralShift';

export interface DutyPerson { readonly lifeId: string; readonly realId: string }

export interface DutyPost { readonly sceneId: string; readonly skillId: string; readonly jobId: string }

export interface DutyBoard {
    /** lifeId → 正在當班的店 */
    readonly on: ReadonlyMap<string, DutyPost>;
    /** lifeId → 上一輪當班、這輪下班了的店 */
    readonly left: ReadonlyMap<string, string>;
}

export const EMPTY_DUTY: DutyBoard = { on: new Map(), left: new Map() };

/** canHost：這個場景現在站得了人（街上有這家店且沒打烊）；站不了的班不改動原本去向 */
export function planDuty(people: readonly DutyPerson[], ctx: ShiftContext, canHost: (sceneId: string) => boolean, previous: DutyBoard): DutyBoard {
    const on = new Map<string, DutyPost>();
    const left = new Map<string, string>();
    for (const p of people) {
        const s = shiftOf(p.realId, ctx);
        if (s && s.state === 'working' && canHost(s.sceneId)) {
            on.set(p.lifeId, { sceneId: s.sceneId, skillId: s.skillId, jobId: s.jobId });
            continue;
        }
        const was = previous.on.get(p.lifeId);
        if (was) left.set(p.lifeId, was.sceneId);
    }
    return { on, left };
}

/** 剛下班的人若原本行程還是同一家店，改去大街（下班就離開） */
export function offDutyScene(board: DutyBoard, lifeId: string, scheduled: string | undefined, street: string): string | undefined {
    return scheduled !== undefined && board.left.get(lifeId) === scheduled ? street : scheduled;
}

/** 工作圖用現成的技能圖（resources 路徑，不含 /texture） */
export function shiftIconPath(skillId: string): string {
    return `life/skill-art/${skillId}`;
}
