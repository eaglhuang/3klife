/**
 * HallPortraitLayout — 直拿大廳的小人尺寸與站位（使用者 iPhone 實機回報 1226）。
 * 純函式：放大 1.4 倍、名字跟著放大、兩人不重疊；橫拿原樣。
 */
import type { HallWanderData } from '../../shared/lobby/wanderSupport';

export const HALL_PORTRAIT_ACTOR_SCALE = 1.4;
export const HALL_PORTRAIT_TAG_FONT = 48;
/** 小人圖寬上限（放大前） */
export const HALL_ACTOR_MAX_WIDTH = 140;
const SPREAD_X = 1.25;
const MAX_STAGE_X = 430;
const MIN_DISTANCE = 260;
const FLOOR_X0 = 540;
const FLOOR_X1 = 1380;

/** 直拿的站位：身高放大，左右拉開一些但不出畫面 */
export function hallPortraitPlacement<T extends { height: number; stageX: number }>(p: T): T {
    return {
        ...p,
        height: p.height * HALL_PORTRAIT_ACTOR_SCALE,
        stageX: Math.max(-MAX_STAGE_X, Math.min(MAX_STAGE_X, p.stageX * SPREAD_X)),
    };
}

export function hallActorSize(origW: number, origH: number, height: number, portrait: boolean): { width: number; height: number } {
    const cap = HALL_ACTOR_MAX_WIDTH * (portrait ? HALL_PORTRAIT_ACTOR_SCALE : 1);
    return { width: Math.min(origW * (height / Math.max(1, origH)), cap), height };
}

/** 直拿走動：骨架跟著放大、彼此目標拉開、地板左右收窄（放大後不走出畫面） */
export function hallPortraitWander(data: HallWanderData): HallWanderData {
    const clampX = (x: number): number => Math.max(FLOOR_X0, Math.min(FLOOR_X1, x));
    return {
        ...data,
        generalScale: data.generalScale * HALL_PORTRAIT_ACTOR_SCALE,
        minDistance: Math.max(data.minDistance, MIN_DISTANCE),
        floor: { ...data.floor, x0: clampX(data.floor.x0), x1: clampX(data.floor.x1) },
        floorPolygon: data.floorPolygon?.map((p) => ({ x: clampX(p.x), y: p.y })),
    };
}
