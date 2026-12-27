// @spec-source → 短劇手動入口（有戲泡泡）
/**
 * LifeTheaterBadge — 可以點的「有戲」泡泡，掛在大街武將頭上與全市圖人頭上。
 * 觸控不往上傳，點泡泡不會變成抓人或點人。
 */
import { EventTouch, Node } from 'cc';
import { plateText, roundPlate } from './LifeLayerUi';

export const THEATER_BADGE_NODE = 'LifeTheaterBadge';

/** u＝畫布短邊／390；y＝泡泡中心高度（父節點座標） */
export function theaterBadge(parent: Node, text: string, y: number, u: number, onTap: () => void, scale = 1): Node {
    const w = 88 * u * scale;
    const h = 46 * u * scale;
    const n = roundPlate(parent, THEATER_BADGE_NODE, w, h, 'lifeCoral', 'lifeWhite');
    n.setPosition(0, y, 0);
    plateText(n, text, Math.round(h * 0.46), 'lifeWhite', 0, 0, w * 0.86, h);
    const stop = (e: EventTouch): void => { e.propagationStopped = true; };
    n.on(Node.EventType.TOUCH_START, stop);
    n.on(Node.EventType.TOUCH_MOVE, stop);
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => { stop(e); onTap(); });
    return n;
}
