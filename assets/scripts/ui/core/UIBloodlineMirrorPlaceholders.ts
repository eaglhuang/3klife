/**
 * UIBloodlineMirrorPlaceholders — 命鏡結果頁（升星／覺醒／灌注）的空位不顯示。
 *
 * 版型和轉場頁共用，結果頁沒人填圖的節點會露出純色佔位塊與空白劇情格。
 * 規則只看節點現在有沒有內容：有正式圖（或劇情格有字）就顯示，之後補圖不用改程式。
 */
import { Label, Node, Sprite } from 'cc';
import { SolidBackground } from '../components/SolidBackground';
import type { UITemplateBinder } from './UITemplateBinder';
import { fillMirrorRow } from './UIBloodlineMirrorTransitionLayout';

/** 只在有正式圖時顯示 */
export const MIRROR_ART_SLOTS: readonly string[] = [
    'PublicHero', 'SpiritHero', 'SigilField', 'MirrorGate', 'VesselCore', 'CrestBadge', 'StateBadgeIcon',
];
export const MIRROR_STORY_CELLS: readonly string[] = [
    'StoryCellOrigin', 'StoryCellBloodline', 'StoryCellTrial', 'StoryCellAwakening', 'StoryCellFuture',
];

/** 正式圖＝有 SpriteFrame 的 Sprite；SolidBackground 是純色佔位，它的 SpriteFrame 不算 */
function hasArt(node: Node): boolean {
    if (!node.getComponent(SolidBackground) && node.getComponent(Sprite)?.spriteFrame) return true;
    return node.children.some(hasArt);
}

function hasText(node: Node): boolean {
    if (node.getComponent(Label)?.string.trim()) return true;
    return node.children.some(hasText);
}

/** 每次填完文字後呼叫（含轉向重建後） */
export function hideEmptyMirrorPlaceholders(binder: UITemplateBinder): void {
    for (const name of MIRROR_ART_SLOTS) {
        const node = binder.getNode(name);
        if (node) node.active = hasArt(node);
    }
    let anyCell = false;
    for (const name of MIRROR_STORY_CELLS) {
        const cell = binder.getNode(name);
        if (!cell) continue;
        cell.active = hasText(cell) || hasArt(cell);
        anyCell = anyCell || cell.active;
    }
    const rail = binder.getNode('StoryRail');
    if (rail) rail.active = anyCell || hasArt(rail);
    const crest = binder.getNode('CrestLabel')?.getComponent(Label);
    if (crest) fillMirrorRow(binder, crest.string);
}
