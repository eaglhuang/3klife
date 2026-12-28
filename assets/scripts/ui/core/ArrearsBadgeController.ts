/**
 * ArrearsBadgeController — 武將名冊與詳情的欠薪徽章連線層（PROG-2-10838）。
 *
 * 門檻與發薪參數只讀 JSON（data/payroll-status-ui、data/season-payroll）；讀取失敗就整個不掛徽章，不靜默補值。
 * 判定在 core/economy/PayrollStatusView（buildArrearsBadgeViews），這裡只取資料與掛到節點上。
 */
import { UITransform, type Node } from 'cc';
import { buildArrearsBadgeViews, parsePayrollStatusUiParams, type ArrearsBadgeView, type PayrollStatusUiParams } from '../../core/economy/PayrollStatusView';
import { parseSeasonPayrollConfig, type SeasonPayrollConfig } from '../../core/economy/SeasonPayrollRule';
import { services } from '../../core/managers/ServiceLoader';
import { SalaryArrearsBadge } from '../components/SalaryArrearsBadge';

interface BadgeParams {
    config: SeasonPayrollConfig;
    params: PayrollStatusUiParams;
}

let cached: BadgeParams | null | undefined;

/** 讀一次 JSON 並快取；失敗回 null（之後不再重試，避免每列都讀檔）。 */
export async function loadArrearsBadgeParams(): Promise<BadgeParams | null> {
    if (cached !== undefined) return cached;
    try {
        const config = parseSeasonPayrollConfig(await services().resource.loadJson<unknown>('data/season-payroll.provisional'));
        const params = parsePayrollStatusUiParams(await services().resource.loadJson<unknown>('data/payroll-status-ui.provisional'));
        cached = config && params ? { config, params } : null;
    } catch {
        cached = null;
    }
    return cached;
}

/** 目前所有需要顯示徽章的武將（id → view）；參數未就緒時回傳空 Map。 */
export async function currentArrearsBadgeViews(): Promise<Map<string, ArrearsBadgeView>> {
    const loaded = await loadArrearsBadgeParams();
    if (!loaded) return new Map();
    return buildArrearsBadgeViews(services().session.payrollPayees, loaded.config, loaded.params);
}

/**
 * 把徽章掛在姓名節點下、接在姓名右側，高度不超過 maxHeight（等比縮小）。
 * view 為 null 或不需顯示時，若先前有掛過就隱藏；從未掛過則不建節點（沒事不佔位）。
 */
export function attachArrearsBadgeBesideName(nameNode: Node, view: ArrearsBadgeView | null | undefined, maxHeight: number): void {
    if (!view && !nameNode.getChildByName('SalaryArrearsBadge')) return;
    const badge = SalaryArrearsBadge.create(nameNode);
    badge.setView(view ?? null);
    if (!view) return;
    const nameTf = nameNode.getComponent(UITransform);
    const nameWidth = nameTf?.width ?? 0;
    const nameAnchorX = nameTf?.anchorX ?? 0.5;
    const badgeTf = badge.node.getComponent(UITransform);
    const scale = Math.min(1, (maxHeight * 0.6) / (badgeTf?.height || 30));
    badge.node.setScale(scale, scale, 1);
    const halfBadge = ((badgeTf?.width ?? 124) * scale) / 2;
    badge.node.setPosition(nameWidth * (1 - nameAnchorX) + 4 + halfBadge, 0, 0);
}
