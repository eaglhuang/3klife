// @spec-source → 大廳「今天三件事」小卡：橫屏收合條放頂列時量空位
import { Node, UITransform } from 'cc';
import type { TodayThreeTopRow } from '../../core/TodayThreeCardFit';

/** 頂列資源膠囊（大廳版面節點名） */
const TOP_ROW_CHIPS = ['LobbyHallScreen_div_12', 'LobbyHallScreen_silver_chip', 'LobbyHallScreen_div_13', 'LobbyHallScreen_div_14', 'LobbyHallScreen_div_15'];

/** 量「幕府大廳」牌右緣到目前看得到的資源膠囊左緣（從畫布左上角量）；量不到回 null */
export function measureTodayThreeTopRow(root: Node): TodayThreeTopRow | null {
    const find = (node: Node, name: string): Node | null => {
        if (node.name === name) return node;
        for (const child of node.children) {
            const hit = find(child, name);
            if (hit) return hit;
        }
        return null;
    };
    const boxOf = (name: string) => {
        const node = find(root, name);
        return node?.activeInHierarchy ? node.getComponent(UITransform)?.getBoundingBoxToWorld?.() ?? null : null;
    };
    const canvas = root.getComponent(UITransform)?.getBoundingBoxToWorld?.();
    const plate = boxOf('LobbyHallScreen_div_8');
    const chips = TOP_ROW_CHIPS.map(boxOf).filter((b): b is NonNullable<typeof b> => b !== null && b.width > 0);
    if (!canvas || !plate || chips.length === 0) return null;
    return {
        left: plate.x + plate.width - canvas.x,
        right: Math.min(...chips.map((b) => b.x)) - canvas.x,
        centerY: canvas.y + canvas.height - (plate.y + plate.height / 2),
    };
}
