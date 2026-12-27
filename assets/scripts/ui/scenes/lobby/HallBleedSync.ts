// @spec-source → 總PM 12/27 15:50 第 1 項
import { UITransform, view, type Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { peekOrientation } from '../../core/OrientationManager';
import { findUcufNode } from '../../core/UcufNodeLookup';
import { hallBleedState, sendHallBleed } from '../../core/HallBleed';

/** 大廳本頁、直拿、沒有整頁或大街蓋著時接出背景；其他情況收掉 */
export function syncHallBleed(hall: Node | null | undefined, covered: boolean): void {
    if (!(globalThis as { window?: { __uiFrame?: unknown } }).window?.__uiFrame) return;
    const bg = hall?.isValid && hall.activeInHierarchy ? findUcufNode(hall, 'lobby-hall-screen.hall-bg') : null;
    const size = bg?.getComponent(UITransform)?.contentSize;
    if (!bg || !size || covered || peekOrientation() !== 'portrait') { sendHallBleed(null); return; }
    const night = !!findUcufNode(hall!, 'lobby-hall-screen.night-tint')?.activeInHierarchy;
    sendHallBleed(hallBleedState(view.getVisibleSize(), { width: size.width, height: size.height, y: bg.position.y },
        services().session.gameTime.currentSeason, night));
}
