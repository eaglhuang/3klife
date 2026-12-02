// @spec-source → 戰場武將單挑對決與斬將功能規格書.md §6 R1（PROG-2-10578：單挑改站棋盤格內）
/**
 * BattleDuelArena — 單挑演出站位的純邏輯（不依賴 Cocos，可單測）。
 *
 * 舊版（PROG-2-9719）把單挑放在「棋盤外側場邊」：取兩軍中線往最外側那路再延伸 1.1 路、畫面上方那側。
 * 棋盤上移（PROG-2-10567）後那個點正好落在 HUD 血條與資源列後面、也在格子外，雙方被蓋住、看不到。
 * 改成站在棋盤格內：以「路／深度」的相對比例（0~1）指定，預設棋盤正中央；比例走資料檔、與解析度無關。
 * 回傳小數格座標，呼叫端對相鄰四格的世界座標雙線性內插即可得到站位。
 */

export const BATTLE_DUEL_ARENA_PATH = 'data/battle-duel-arena';

export interface BattleDuelArenaConfig {
    /** 站位在路方向的比例：0=第一路、1=最後一路 */
    laneRatio: number;
    /** 站位在深度方向的比例：0=我方出兵口、1=敵方底線 */
    depthRatio: number;
}

export const DEFAULT_BATTLE_DUEL_ARENA: BattleDuelArenaConfig = { laneRatio: 0.5, depthRatio: 0.5 };

const ratio = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** 壞欄位逐欄退回預設，並夾在 0~1 */
export function parseBattleDuelArenaConfig(raw: unknown): BattleDuelArenaConfig {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
        laneRatio: ratio(r.laneRatio, DEFAULT_BATTLE_DUEL_ARENA.laneRatio),
        depthRatio: ratio(r.depthRatio, DEFAULT_BATTLE_DUEL_ARENA.depthRatio),
    };
}

export interface DuelArenaGridPoint {
    /** 小數路號，落在 [0, lanes-1] */
    lane: number;
    /** 小數深度，落在 [0, depth-1] */
    depth: number;
}

/** 單挑站位的小數格座標；一定落在棋盤格範圍內 */
export function resolveDuelArenaGridPoint(lanes: number, depth: number, cfg: BattleDuelArenaConfig = DEFAULT_BATTLE_DUEL_ARENA): DuelArenaGridPoint {
    return {
        lane: Math.max(0, lanes - 1) * cfg.laneRatio,
        depth: Math.max(0, depth - 1) * cfg.depthRatio,
    };
}
