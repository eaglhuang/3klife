// @spec-source → 戰場策略相剋與即時將階晉升功能規格書.md (doc_spec_0309) §2.1、§3；PROG-2-11151
/**
 * DeployLaneHint — 部署時的兵種剋制與路線提示（純邏輯，不依賴 cc，只讀不改任何狀態）。
 *
 * 只看「同一路正面最前方」的敵軍（五路對撞：小兵不打旁路，不得暗示旁路）。
 * 判定沿用戰鬥結算的同一套來源：FormulaSystem.getCounterMultiplier 與 evaluateTroopCounter，本檔不另訂數值。
 *
 * Unity 對照：部署 UI 的 Presenter 查詢函式，輸入棋盤快照、輸出每路一筆顯示資料。
 */
import { TerrainType, TroopType } from '../../core/config/Constants';
import { FormulaSystem } from '../../core/systems/FormulaSystem';
import { evaluateTroopCounter, troopRangeBonus } from './TroopCounterTactics';

export type LaneVerdict = 'advantage' | 'disadvantage' | 'even';

/** i18n 鍵尾碼：gain 對我方有利、risk 對我方不利 */
export type LaneMechanicHint =
    | 'pikeWall.gain' | 'pikeWall.risk'
    | 'deepRaid.gain' | 'deepRaid.risk'
    | 'highGround.gain' | 'highGround.range' | 'highGround.risk';

export interface LaneEnemy {
    lane: number;
    depth: number;
    type: TroopType;
    shielded: boolean;
}

export interface LaneHintInput {
    troop: TroopType;
    lanes: number;
    /** 玩家看得到的敵軍（被戰術隱蔽的不要傳進來） */
    enemies: readonly LaneEnemy[];
    terrainAt: (lane: number, depth: number) => TerrainType;
    /** 兵種戰術剋制是否啟用（首戰教學關閉） */
    tacticsEnabled: boolean;
    /** 部署列深度 */
    deployDepth: number;
}

export interface LaneHint {
    lane: number;
    /** 同路最前方敵軍；沒有敵軍時 null */
    enemyType: TroopType | null;
    /** 沒有敵軍時 null */
    verdict: LaneVerdict | null;
    mechanic: LaneMechanicHint | null;
}

const formula = new FormulaSystem();

/** 同一路最靠近我方部署列的敵軍 */
function frontEnemy(enemies: readonly LaneEnemy[], lane: number, deployDepth: number): LaneEnemy | null {
    let best: LaneEnemy | null = null;
    for (const enemy of enemies) {
        if (enemy.lane !== lane) continue;
        if (!best || Math.abs(enemy.depth - deployDepth) < Math.abs(best.depth - deployDepth)) best = enemy;
    }
    return best;
}

function mechanicOf(input: Readonly<LaneHintInput>, lane: number, enemy: LaneEnemy | null): LaneMechanicHint | null {
    if (!input.tacticsEnabled) return null;
    const ownTerrain = input.terrainAt(lane, input.deployDepth);
    if (enemy) {
        const enemyTerrain = input.terrainAt(enemy.lane, enemy.depth);
        // 我打他（衝鋒、正面成立時的情況）
        const attack = evaluateTroopCounter({
            attackerTroop: input.troop, defenderTroop: enemy.type, attackerTerrain: ownTerrain,
            isCharge: true, frontal: true, defenderShielded: enemy.shielded,
        }).mechanic;
        if (attack === 'JUMA_PIKE_WALL') return 'pikeWall.risk';
        if (attack === 'DEEP_RAID') return 'deepRaid.gain';
        if (attack === 'HIGH_GROUND_VOLLEY') return 'highGround.gain';
        // 他打我
        const defend = evaluateTroopCounter({
            attackerTroop: enemy.type, defenderTroop: input.troop, attackerTerrain: enemyTerrain,
            isCharge: true, frontal: true, defenderShielded: false,
        }).mechanic;
        if (defend === 'JUMA_PIKE_WALL') return 'pikeWall.gain';
        if (defend === 'DEEP_RAID') return 'deepRaid.risk';
        if (defend === 'HIGH_GROUND_VOLLEY') return 'highGround.risk';
    }
    return troopRangeBonus(input.troop, ownTerrain) > 0 ? 'highGround.range' : null;
}

function verdictOf(troop: TroopType, enemy: TroopType, mechanic: LaneMechanicHint | null): LaneVerdict {
    if (mechanic?.endsWith('.risk')) return 'disadvantage';
    if (mechanic?.endsWith('.gain')) return 'advantage';
    const mine = formula.getCounterMultiplier(troop, enemy);
    if (mine < 1 || formula.getCounterMultiplier(enemy, troop) > 1) return 'disadvantage';
    return mine > 1 ? 'advantage' : 'even';
}

export function evaluateDeployLanes(input: Readonly<LaneHintInput>): LaneHint[] {
    const hints: LaneHint[] = [];
    for (let lane = 0; lane < input.lanes; lane++) {
        const enemy = frontEnemy(input.enemies, lane, input.deployDepth);
        const mechanic = mechanicOf(input, lane, enemy);
        hints.push({
            lane,
            enemyType: enemy?.type ?? null,
            verdict: enemy ? verdictOf(input.troop, enemy.type, mechanic) : null,
            mechanic,
        });
    }
    return hints;
}

/** 左上角兵種資訊窗在畫面上的左右緣與頂緣（y 向上） */
export interface HintPanelSpan {
    left: number;
    right: number;
    top: number;
}

export interface HintChipBox {
    x: number;
    top: number;
    halfWidth: number;
}

/** 資訊窗底緣最低可到哪（y 向上）才不蓋住路籤；沒有路籤在它正下方時回 null */
export function panelBottomLimit(panel: Readonly<HintPanelSpan>, chips: readonly HintChipBox[]): number | null {
    let limit: number | null = null;
    for (const chip of chips) {
        if (chip.x + chip.halfWidth <= panel.left || chip.x - chip.halfWidth >= panel.right || chip.top >= panel.top) continue;
        limit = limit === null ? chip.top : Math.max(limit, chip.top);
    }
    return limit;
}

/**
 * 拖曳殘影的垂直偏移（畫面像素，向上為正）：殘影整個浮在手指上方，底緣留一小段間距，
 * 不蓋住手指底下那一格與路籤（PROG-2-11190）。ghostHeight 為殘影的實際高度（已含縮放）。
 */
export function deployGhostLiftY(ghostHeight: number): number {
    const h = Math.max(0, ghostHeight);
    return h / 2 + h * DEPLOY_GHOST_GAP_RATIO;
}

/** 殘影底緣與手指之間的間距（占殘影高度的比例） */
const DEPLOY_GHOST_GAP_RATIO = 0.1;

/** 說明框幾何輸入（畫面座標；寬高以設計尺寸給，縮放由本函式依格寬算） */
export interface LaneCalloutLayoutInput {
    /** 懸停格中心（與路籤同一座標系） */
    anchorX: number;
    anchorY: number;
    /** 相鄰兩路格心距離（畫面像素） */
    cellWidth: number;
    /** 說明框設計尺寸 */
    designWidth: number;
    designHeight: number;
    /** 說明框寬占格寬的比例 */
    widthCellRatio: number;
    /** 路籤半高（畫面像素，已含縮放） */
    chipHalfHeight: number;
    /** 說明框與路籤帶之間的間距（占格寬的比例） */
    gapCellRatio: number;
    /** 可視區半寬、半高 */
    halfViewWidth: number;
    halfViewHeight: number;
}

export interface LaneCalloutLayout {
    x: number;
    y: number;
    scale: number;
    /** true = 放在路籤帶上方；上方放不下（短畫面）時改放下方 */
    above: boolean;
}

/**
 * 拖曳說明框的位置（純函式，相對比例）。
 * 說明框的底緣（上方時）或頂緣（下方時）必與路籤帶保留間距，不蓋到鄰路標籤；
 * 橫向夾在可視區內；上方放不下時翻到下方；上下都夾在可視區內。
 */
export function layoutLaneCallout(input: Readonly<LaneCalloutLayoutInput>): LaneCalloutLayout {
    const scale = (input.cellWidth * input.widthCellRatio) / input.designWidth;
    const halfW = (input.designWidth * scale) / 2;
    const halfH = (input.designHeight * scale) / 2;
    const clearance = input.chipHalfHeight + input.gapCellRatio * input.cellWidth + halfH;
    const aboveY = input.anchorY + clearance;
    const above = aboveY + halfH <= input.halfViewHeight;
    const rawY = above ? aboveY : input.anchorY - clearance;
    const maxY = Math.max(-input.halfViewHeight, input.halfViewHeight - halfH);
    const y = Math.max(-input.halfViewHeight + halfH, Math.min(maxY, rawY));
    const limitX = Math.max(0, input.halfViewWidth - halfW);
    const x = Math.max(-limitX, Math.min(limitX, input.anchorX));
    return { x, y, scale, above };
}
