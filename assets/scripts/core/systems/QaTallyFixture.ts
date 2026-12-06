// @spec-source → PROG-2-10881 QA 驗收資料：外框 7 階各一張＋缺兵兩張（純資料，不影響正式流程）
/**
 * QaTallyFixture — 虎符卡面驗收用的測試資料（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * 網址參數 `qaTally`（需同時帶 `qaBattle=1`，由 BattleScene 讀取）：
 *   qaTally=1 或 true  → 既有 basic：4 張 R★1 持有卡（PROG-2-10490，行為不變）
 *   qaTally=mixed      → 7 張持有卡，品階／星級涵蓋外框 7 階（白綠藍紫金紅彩）；
 *                        手牌中前兩張不同兵種的卡顯示「缺兵」（灰化＋缺口徽章）
 *
 * 限制：手牌槽位固定 TALLY_HAND_SIZE（4 張），所以 7 階不會同時上手牌；7 張持有卡會登記到帳上，
 * 手牌綁定到其中的 4 張。要看全部 7 階，請用 unit test（TallyPanelUi.test.ts）或逐張檢查。
 * 缺兵覆寫只改卡面顯示（DeployShortfall），不改 checkDeploy，出陣判定不變。
 */
import type { TigerTallyCard, TigerTallyQuality } from '../models/TigerTallyCard';
import type { DeployShortfall } from './SortieDeployScripts';

export type QaTallyMode = 'off' | 'basic' | 'mixed';

/** 解析 `qaTally` 參數；未帶或不認得的值一律視為 off（不擋進戰場） */
export function parseQaTallyMode(search: string | null | undefined): QaTallyMode {
    const flag = new URLSearchParams(search ?? '').get('qaTally');
    if (flag === '1' || flag === 'true') return 'basic';
    if (flag === 'mixed') return 'mixed';
    return 'off';
}

export interface QaMixedTallySpec {
    /** 預期外框階（白綠藍紫金紅彩）；單元測試會以 frameTierRules 驗證映射一致 */
    frameTier: 'white' | 'green' | 'blue' | 'purple' | 'gold' | 'red' | 'rainbow';
    quality: TigerTallyQuality;
    stars: number;
    troopType: string;
}

/** 七階各一張（由低到高）。兵種刻意交錯，讓手牌前兩張不同兵種即可各顯示一張缺兵 */
export const QA_MIXED_TALLY_SPECS: readonly QaMixedTallySpec[] = [
    { frameTier: 'white', quality: 'R', stars: 1, troopType: 'cavalry' },
    { frameTier: 'green', quality: 'R', stars: 3, troopType: 'infantry' },
    { frameTier: 'blue', quality: 'SR', stars: 1, troopType: 'shield' },
    { frameTier: 'purple', quality: 'SR', stars: 3, troopType: 'archer' },
    { frameTier: 'gold', quality: 'SSR', stars: 1, troopType: 'pikeman' },
    { frameTier: 'red', quality: 'UR', stars: 1, troopType: 'cavalry' },
    { frameTier: 'rainbow', quality: 'UR', stars: 5, troopType: 'infantry' },
];

/** 產生 mixed 模式的持有卡（uid 固定、字典序與陣列順序一致，綁定結果穩定） */
export function buildQaMixedTallyCards(): TigerTallyCard[] {
    return QA_MIXED_TALLY_SPECS.map((spec, i) => ({
        uid: `qa-tally-mixed-${i}`,
        templateId: '',
        sourceGeneralUid: 'qa',
        quality: spec.quality,
        score: 0,
        source: 'reward',
        producedSeason: 0,
        troopType: spec.troopType,
        stars: spec.stars,
        battleExp: 0,
    }));
}

/** 手牌裡要顯示缺兵的兩個兵種：取前兩張「不同兵種」的卡（不足兩種就只取有的） */
export function qaMixedShortTroopTypes(handTroopTypes: readonly string[]): string[] {
    const picked: string[] = [];
    for (const type of handTroopTypes) {
        if (!type || picked.includes(type)) continue;
        picked.push(type);
        if (picked.length === 2) break;
    }
    return picked;
}

/**
 * mixed 模式下把缺兵覆寫進兵種缺口表（只給卡面用）。非 mixed 模式原樣回傳。
 * 缺口值固定一個明顯的數字，讓驗收時能看到灰化遮罩與缺口徽章。
 */
export function applyQaMixedShortfall(
    mode: QaTallyMode,
    status: Readonly<Record<string, DeployShortfall>>,
    handTroopTypes: readonly string[],
): Record<string, DeployShortfall> {
    const out: Record<string, DeployShortfall> = { ...status };
    if (mode !== 'mixed') return out;
    for (const type of qaMixedShortTroopTypes(handTroopTypes)) {
        out[type] = {
            troops: { need: 1500, have: 0, gap: 1500 },
            food: { need: 0, have: 0, gap: 0 },
            fieldFull: false,
            kind: 'troops',
        };
    }
    return out;
}
