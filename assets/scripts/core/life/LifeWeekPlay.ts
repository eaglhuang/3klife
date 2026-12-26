// @spec-source → 一週劇情資料格式（1226-f）；spec-1228a
/**
 * LifeWeekPlay — 一週劇情的「一次看完」播放狀態（純 TS，不 import cc、不放中文）。
 * 進度只留在記憶體：中途離開就從第 1 天重看；看完只記結局旗標（story.trigger 寫進既有 storyMeta）。
 *
 * Unity 對照：像劇情播放器的狀態機，畫面只問「現在這一幕是什麼」與「按了什麼」。
 */
import {
    isLifeWeekOpen, lifeWeekDayView, lifeWeekEnding,
    type LifeWeek, type LifeWeekDayView, type LifeWeekEndingView, type LifeWeekPicks, type LifeWeekRoster,
} from './LifeWeek';

export interface LifeWeekPlay {
    readonly day: number;
    readonly picks: LifeWeekPicks;
}

export type LifeWeekScene =
    | { readonly kind: 'day'; readonly view: LifeWeekDayView }
    | { readonly kind: 'ending'; readonly view: LifeWeekEndingView };

export const LIFE_WEEK_PICK = 'pick:';
export const LIFE_WEEK_NEXT = 'next';

export const startLifeWeek = (): LifeWeekPlay => ({ day: 1, picks: {} });

export function lifeWeekScene(week: LifeWeek, play: LifeWeekPlay): LifeWeekScene | null {
    const view = lifeWeekDayView(week, play.picks, play.day);
    if (view) return { kind: 'day', view };
    const ending = lifeWeekEnding(week, play.picks);
    return ending ? { kind: 'ending', view: ending } : null;
}

/** 按了一顆鈕之後的狀態；不合目前這一幕的動作回原狀態 */
export function lifeWeekAct(week: LifeWeek, play: LifeWeekPlay, action: string): LifeWeekPlay {
    const scene = lifeWeekScene(week, play);
    if (scene?.kind !== 'day') return play;
    const { options } = scene.view;
    if (action === LIFE_WEEK_NEXT) return options.length ? play : { ...play, day: play.day + 1 };
    if (action.indexOf(LIFE_WEEK_PICK) !== 0) return play;
    const id = action.slice(LIFE_WEEK_PICK.length);
    return options.some((o) => o.id === id) ? { day: play.day + 1, picks: { ...play.picks, [play.day]: id } } : play;
}

/** 結局紀錄劇本的 id（story-config.json 每個結局一筆） */
export const lifeWeekStoryId = (weekId: string, endingId: string): string => `LIFE_WEEK_${weekId}_${endingId}`;
export const lifeWeekEndFlag = (weekId: string, endingId: string): string => `life.week.${weekId}.end.${endingId}`;

export function isLifeWeekSeen(week: LifeWeek, flags: Readonly<Record<string, unknown>>): boolean {
    return week.endings.some((e) => !!flags[lifeWeekEndFlag(week.id, e.id)]);
}

/** 依清單順序挑第一則「條件合、還沒看過」的故事 */
export function nextLifeWeek(weeks: readonly LifeWeek[], roster: LifeWeekRoster, flags: Readonly<Record<string, unknown>>): LifeWeek | null {
    return weeks.find((w) => !isLifeWeekSeen(w, flags) && isLifeWeekOpen(w, roster)) ?? null;
}
