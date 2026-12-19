/**
 * 練習熱點套用技能既有 icon（PRACTICE_SPOT_ICON 旗標開時使用）。
 *
 * 讀不到 icon（無檔、載入錯誤、或 frame 為空）時保留原本的色塊，不拋錯、不改節點。
 * loader 由呼叫端注入（正式版為 resources.load），方便測試。
 */
import { Color, Node, Sprite, SpriteFrame } from 'cc';

export type SkillArtLoader = (path: string, cb: (err: unknown, frame: SpriteFrame | null) => void) => void;

export function applyPracticeSpotIcon(node: Node, skillId: string, load: SkillArtLoader): void {
    load(`life/skill-art/${skillId}/spriteFrame`, (err, frame) => {
        if (err || !frame || !node.isValid) return;
        const sp = node.getComponent(Sprite);
        if (sp) { sp.spriteFrame = frame; sp.color = new Color(255, 255, 255, 255); }
    });
}
