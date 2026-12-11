// @spec-source → PROG-2-10881 QA 驗收資料：外框 7 階各一張＋缺兵兩張（純資料，不影響正式流程）
/**
 * QaTallyFixture — 虎符卡面驗收用的測試資料（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * 網址參數 `qaTally`（需同時帶 `qaBattle=1`，由 BattleScene 讀取）：
 *   qaTally=1 或 true  → 既有 basic：4 張 R★1 持有卡（PROG-2-10490，行為不變）
 *   qaTally=mixed      → 7 張持有卡，品階／星級涵蓋外框 7 階（白綠藍紫金紅彩）；
 *                        手牌中前兩張不同兵種的卡顯示「缺兵」（灰化＋缺口徽章）
 *
 * 網址參數 `qaTallyPage`（只在 mixed 有效）：手牌只有 TALLY_HAND_SIZE（4）格，七階分兩頁輪播（PROG-2-11007）：
 *   page 0（預設）→ 白綠藍紫；page 1 → 紫金紅彩。兩頁合起來涵蓋七階，每階至少上手牌一次。
 *   給了手牌兵種（handTroopTypes）時，每頁 4 張持有卡的兵種依手牌兵種逐格對齊，才會一格綁一張。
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

export const QA_MIXED_PAGE_SIZE = 4;
/** 兩頁：[0,4) 與 [3,7)，中間 purple 重疊一格；mixed 輪播頁數 */
export const QA_MIXED_PAGE_COUNT = 2;

/** 解析 `qaTallyPage`；不認得或超出範圍一律為 0 */
export function parseQaTallyPage(search: string | null | undefined): number {
    const raw = new URLSearchParams(search ?? '').get('qaTallyPage');
    const n = raw === null || raw === '' ? 0 : Number(raw);
    return Number.isInteger(n) && n >= 0 && n < QA_MIXED_PAGE_COUNT ? n : 0;
}

/** 某頁涵蓋的規格序號（由低到高，最多 4 個）；頁碼取餘數，所以可無限輪播 */
export function qaMixedPageSpecIndexes(page: number): number[] {
    const total = 7;
    const start = (Math.max(0, Math.floor(page)) % QA_MIXED_PAGE_COUNT) * (total - QA_MIXED_PAGE_SIZE);
    return Array.from({ length: QA_MIXED_PAGE_SIZE }, (_, i) => start + i);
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

/**
 * 產生 mixed 模式的持有卡（uid 固定、字典序與陣列順序一致，綁定結果穩定）。
 * 不帶參數＝七張全登記（舊行為）；帶 handTroopTypes 時只登記該頁 4 張，兵種逐格對齊手牌。
 */
export function buildQaMixedTallyCards(handTroopTypes?: readonly string[], page = 0): TigerTallyCard[] {
    const indexes = handTroopTypes && handTroopTypes.length > 0
        ? qaMixedPageSpecIndexes(page).slice(0, handTroopTypes.length)
        : QA_MIXED_TALLY_SPECS.map((_, i) => i);
    return indexes.map((specIndex, slot) => buildOne(QA_MIXED_TALLY_SPECS[specIndex], specIndex, handTroopTypes?.[slot]));
}

function buildOne(spec: QaMixedTallySpec, i: number, troopOverride?: string): TigerTallyCard {
    return {
        uid: `qa-tally-mixed-${i}`,
        templateId: '',
        sourceGeneralUid: 'qa',
        quality: spec.quality,
        score: 0,
        source: 'reward',
        producedSeason: 0,
        troopType: troopOverride ?? spec.troopType,
        stars: spec.stars,
        battleExp: 0,
    };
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
        // 同兵種的虎符品階鍵（type:tier）一併覆寫
        for (const key of [type, ...Object.keys(out).filter((k) => k.startsWith(`${type}:`))]) {
            out[key] = {
                troops: { need: 1500, have: 0, gap: 1500 },
                food: { need: 0, have: 0, gap: 0 },
                fieldFull: false,
                kind: 'troops',
            };
        }
    }
    return out;
}
