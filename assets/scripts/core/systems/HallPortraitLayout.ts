/**
 * HallPortraitLayout — 大廳小人的尺寸與站位。純函式。
 * 直拿原本放大 1.4 倍（使用者 iPhone 實機回報 1226）；1227 再整體放大 1.35 倍（直拿、橫拿同比例）。
 */
import type { HallWanderData } from '../../shared/lobby/wanderSupport';

/** 直拿、橫拿共用的再放大倍率 */
export const HALL_ACTOR_BOOST = 1.35;
export const HALL_PORTRAIT_ACTOR_SCALE = 1.4 * HALL_ACTOR_BOOST;
export const HALL_PORTRAIT_TAG_FONT = 48;
/** 小人圖寬上限（放大前） */
export const HALL_ACTOR_MAX_WIDTH = 140;
/**
 * 直拿各點位的舞台 x。大廳預設 4 人：前四個進場點位（spot-2、4、5、1）左右排開、彼此 260；
 * 左右邊別照原點位（面向不變）。第 5 人以上排不下，會重疊。
 */
const PORTRAIT_X: Readonly<Record<string, number>> = {
    'spot-1': -390, 'spot-4': -130, 'spot-2': 130, 'spot-5': 390, 'spot-3': 0, 'spot-6': -390, 'spot-7': 390,
};
const SPREAD_X = 1.75;
const MAX_STAGE_X = 390;
const MIN_DISTANCE = 260;
const FLOOR_X0 = 560;
const FLOOR_X1 = 1360;
const LANDSCAPE_MAX_STAGE_X = 480;
/** 對話泡泡：原字級與最寬 */
const BUBBLE_FONT = 24;
const BUBBLE_MAX_WIDTH = 420;

type Placed = { height: number; stageX: number };

function place<T extends Placed>(p: T, scale: number, spread: number, maxX: number): T {
    return { ...p, height: p.height * scale, stageX: Math.max(-maxX, Math.min(maxX, p.stageX * spread)) };
}

/** 直拿的站位：身高放大，左右拉開但不出畫面 */
export function hallPortraitPlacement<T extends Placed & { spotId?: string }>(p: T): T {
    const out = place(p, HALL_PORTRAIT_ACTOR_SCALE, SPREAD_X, MAX_STAGE_X);
    const x = p.spotId === undefined ? undefined : PORTRAIT_X[p.spotId];
    return x === undefined ? out : { ...out, stageX: x };
}

/** 橫拿的站位：身高與左右間距同比例放大 */
export function hallLandscapePlacement<T extends Placed>(p: T): T {
    return place(p, HALL_ACTOR_BOOST, HALL_ACTOR_BOOST, LANDSCAPE_MAX_STAGE_X);
}

export function hallActorSize(origW: number, origH: number, height: number, portrait: boolean): { width: number; height: number } {
    const cap = HALL_ACTOR_MAX_WIDTH * (portrait ? HALL_PORTRAIT_ACTOR_SCALE : HALL_ACTOR_BOOST);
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

/** 橫拿走動：只放大骨架；彼此距離與地板不變（拉開會讓走動中的互聊碰不到） */
export function hallLandscapeWander(data: HallWanderData): HallWanderData {
    return { ...data, generalScale: data.generalScale * HALL_ACTOR_BOOST };
}

/** 對話泡泡：錨點是大廳小人名牌（節點名 `tag-<武將 id>`）時字級與寬度跟著放大，其他泡泡不變 */
export function hallBubbleStyle(anchorName: string | undefined): { fontSize: number; maxWidth: number } {
    const scale = anchorName?.startsWith('tag-') ? HALL_ACTOR_BOOST : 1;
    return { fontSize: Math.floor(BUBBLE_FONT * scale), maxWidth: Math.floor(BUBBLE_MAX_WIDTH * scale) };
}
