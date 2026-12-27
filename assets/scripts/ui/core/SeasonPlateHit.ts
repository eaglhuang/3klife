// @spec-source → UI 觸控下限 44×44 css：大廳季節牌的點擊區
/**
 * SeasonPlateHit — 季節牌外觀只有 74 高（橫屏），手指點不準。掛一塊看不見的子節點當點擊區，牌子畫面不變。
 *
 * Unity 對照：像在小圖示底下放一個透明、比較大的 Button RectTransform。
 */
import { Layout, Node, UITransform } from 'cc';

export const SEASON_PLATE_HIT_NODE = 'SeasonPlateHit';
/** 375 寬手機上的 44 css px，換成設計單位（與 LobbyMaterialSkin 的 MIN_TOUCH 相同） */
export const SEASON_PLATE_MIN_TOUCH = 128;

export function seasonPlateHitSize(width: number, height: number): { width: number; height: number } {
    return { width: Math.max(width, SEASON_PLATE_MIN_TOUCH), height: Math.max(height, SEASON_PLATE_MIN_TOUCH) };
}

/** 重複呼叫不會疊出第二塊；回傳點擊區節點，點擊由呼叫端接 */
export function mountSeasonPlateHit(plate: Node): Node | null {
    const size = plate.getComponent(UITransform);
    if (!size) return null;
    let hit = plate.getChildByName(SEASON_PLATE_HIT_NODE);
    if (!hit) {
        // 牌子裡是直向排版：先排好再關掉，點擊區才不會把年季字擠走
        const layout = plate.getComponent(Layout);
        if (layout?.enabled) {
            layout.updateLayout();
            layout.enabled = false;
        }
        hit = new Node(SEASON_PLATE_HIT_NODE);
        hit.layer = plate.layer;
        hit.addComponent(UITransform);
        plate.addChild(hit);
    }
    const next = seasonPlateHitSize(size.width, size.height);
    hit.getComponent(UITransform)!.setContentSize(next.width, next.height);
    hit.setPosition((0.5 - size.anchorX) * size.width, (0.5 - size.anchorY) * size.height, 0);
    return hit;
}
