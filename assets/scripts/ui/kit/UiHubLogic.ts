// @spec-source → docs/ui-ux/ui-scene-hub-interface.md (doc_other_4294) v0.2
/** UiHubLogic — 據點的段落位置、目前段判定、載圖範圍、可按範圍（純函式，不依賴 cc）。 */
import type { UiBox } from './UiKitLogic';
import type { UiText } from './UiKitTypes';
import type { HubEntrance, HubGate, HubPoint, HubRect, HubSection } from './UiHubTypes';

export type HubOrientation = 'portrait' | 'landscape';
/** 停在哪：第幾段、該段捲過多少（0～1） */
// 直拿往下捲、橫拿往右捲：top／height 是捲動方向上的起點與長度
export interface HubAnchor { section: string; ratio: number }
export interface HubSlot { id: string; top: number; height: number }

const MIN_ASPECT = 0.3;

/** 培育院據點頁的版面固定值（比例以場景圖左上角為原點；尺寸是 css px） */
export const NURTURE_HUB_LAYOUT = {
    portraitWidth: 375,
    /** 每段固定高（含銜接，不另外加高） */
    sectionHeight: 312,
    /** 直拿：第一段上面留白、最後一段下面留地面 */
    pad: 96,
    /** 直拿跳段時段上緣離安全區的距離（css px）：頂列 44 ＋暗幕到 104 的範圍，掛牌（段內 y 80、半高 26）落在暗幕之下 */
    topClear: 56,
    /** 橫拿：段寬 340、整條高＝螢幕高（設計值 375），段寬 ÷ 375 */
    landscapeWidth: 340,
    landscapeCross: 375,
    landscapeAspect: 340 / 375,
    /** 段內位置（312 高裡的 px） */
    signY: 80,
    /** 腳位離段底 84（312 高裡），高於直拿月門收矮後的牆（約 75）＋留白，人物站在牆前不被吃掉 */
    feetY: 228,
    /** 橫拿腳位離底欄上緣的距離（css px，腳落在底欄之上） */
    landscapeFeetGap: 12,
    personHeight: 104,
    /** 籤筒等道具高度（312 高裡的 px） */
    propHeight: 56,
    hit: { x: 0.1, y: 0.15, width: 0.8, height: 0.75 },
    /** 一人站中間；兩人左右對稱 */
    solo: [0.5],
    duo: [0.34, 0.66],
    top: { height: 36, gap: 4, edge: 12, title: 56, resource: 62, menu: 44 },
    dock: { height: 48, gap: 6, edge: 8, maxWidth: 440 },
} as const;

/** 直拿每段滿寬（cross＝寬）、橫拿每段滿高（cross＝高），另一邊依圖比例；lead 是第一段前面的留白 */
export function hubSlots(sections: readonly HubSection[], cross: number, side: HubOrientation, lead = 0): HubSlot[] {
    let top = lead;
    return sections.map((section) => {
        const aspect = Math.max(MIN_ASPECT, section.art[side].aspect);
        const height = side === 'portrait' ? cross / aspect : cross * aspect;
        const slot = { id: section.id, top, height };
        top += height;
        return slot;
    });
}

/** 整條長度＝最後一段下緣＋尾端留白（tail） */
export const hubLength = (slots: readonly HubSlot[], tail = 0): number => (slots.length > 0 ? slots[slots.length - 1].top + slots[slots.length - 1].height + tail : 0);

/** 可視範圍中線落在哪一段 */
export function hubCurrent(slots: readonly HubSlot[], offset: number, viewHeight: number): number {
    const middle = offset + viewHeight / 2;
    const hit = slots.findIndex((slot) => middle < slot.top + slot.height);
    return hit < 0 ? slots.length - 1 : hit;
}

/** 目前段先載，再載前後各一段；離兩段以上才歸還，來回滑不會一直重載 */
export function hubArtPlan(current: number, count: number, held: ReadonlySet<number>): { load: number[]; drop: number[] } {
    const near = [current, current + 1, current - 1].filter((i) => i >= 0 && i < count);
    return {
        load: near.filter((i) => !held.has(i)),
        drop: Array.from(held).filter((i) => i >= count || Math.abs(i - current) > 2),
    };
}

export function hubAnchorOf(slots: readonly HubSlot[], offset: number, viewHeight: number): HubAnchor | null {
    const slot = slots[hubCurrent(slots, offset, viewHeight)];
    return slot ? { section: slot.id, ratio: (offset + viewHeight / 2 - slot.top) / slot.height } : null;
}

const clampOffset = (offset: number, slots: readonly HubSlot[], viewHeight: number, tail: number): number =>
    Math.max(0, Math.min(Math.max(0, hubLength(slots, tail) - viewHeight), offset));

/** 資料更新或轉向後回到同一個地方；那段不見了就停在原順位最近的一段 */
export function hubRestore(slots: readonly HubSlot[], viewHeight: number, anchor: HubAnchor, oldIds: readonly string[], tail = 0): number {
    const same = slots.find((slot) => slot.id === anchor.section);
    const slot = same ?? slots[Math.min(slots.length - 1, Math.max(0, oldIds.indexOf(anchor.section)))];
    if (!slot) return 0;
    return clampOffset(slot.top + slot.height * (same ? anchor.ratio : 0.5) - viewHeight / 2, slots, viewHeight, tail);
}

/** 跳到某段：段的上緣對齊畫面上緣（留出安全區）；給了點就把那個點放到畫面中間 */
export function hubJump(slots: readonly HubSlot[], index: number, viewHeight: number, safeTop: number, focusY?: number, tail = 0): number {
    const slot = slots[index];
    const wanted = focusY === undefined ? slot.top - safeTop : slot.top + slot.height * focusY - viewHeight / 2;
    return clampOffset(wanted, slots, viewHeight, tail);
}

/** 以段中心為原點、y 向上；不足 44 css px 的往外補，並留在段內 */
export function hubHitBox(rect: HubRect, width: number, height: number, touch: number): UiBox {
    const w = Math.min(width, Math.max(touch, rect.width * width));
    const h = Math.min(height, Math.max(touch, rect.height * height));
    const point = hubPoint({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }, width, height);
    const keep = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));
    return { x: keep(point.x, (width - w) / 2), y: keep(point.y, (height - h) / 2), w, h };
}

export const hubPoint = (at: HubPoint, width: number, height: number): { x: number; y: number } => ({ x: (at.x - 0.5) * width, y: (0.5 - at.y) * height });

/** 整段鎖優先於入口自己的鎖；開放回傳 null */
export function hubLock(section: HubSection, entrance?: HubEntrance): { condition: UiText; progress?: { now: number; goal: number } } | null {
    const locked = [section.gate, entrance?.gate].find((gate): gate is Extract<HubGate, { kind: 'locked' }> => gate?.kind === 'locked');
    return locked ? { condition: locked.condition, progress: locked.progress } : null;
}

export const hubHasBadge = (section: HubSection): boolean => section.entrances.some((entrance) => !!entrance.badge);

/** 補到 44 之後互相重疊的入口；測試與展示頁用來提醒擺位置的人 */
export function hubOverlaps(section: HubSection, side: HubOrientation, cross: number, touch: number): string[] {
    const length = hubSlots([section], cross, side)[0].height;
    const width = side === 'portrait' ? cross : length;
    const height = side === 'portrait' ? length : cross;
    const boxes = section.entrances.map((entrance) => ({ id: entrance.id, box: hubHitBox(entrance.hit[side], width, height, touch) }));
    return boxes.flatMap((a, i) => boxes.slice(i + 1)
        .filter((b) => Math.abs(a.box.x - b.box.x) * 2 < a.box.w + b.box.w && Math.abs(a.box.y - b.box.y) * 2 < a.box.h + b.box.h)
        .map((b) => `${a.id}×${b.id}`));
}
