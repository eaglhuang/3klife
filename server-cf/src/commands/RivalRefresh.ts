/**
 * 通商節鉞刷新令的玉璧（gems）扣款（PROG-2-12550；Duet 12/20 錢莊兌換檢查第 5 點）。
 * 純函式部分：驗參數、依伺服器時鐘算當日免費次數與價格（使用者裁決第 19 項：每日免費 1 次、超過每次 60 gems）、
 * 檢查同季同國只能刷新一次。扣款與寫入由 PlayerAuthority 做。
 *
 * 「本季是否和該國交易過」屬遊戲狀態，伺服器要等 PROG-2-12551 通商命令上傳後才知道，目前由客戶端先擋。
 *
 * Unity 對照：按鈕只送「我要刷新哪國、哪一季」，價格和免費次數由伺服器的計數器決定，客戶端只照回傳結果更新畫面。
 */
import { API_ERRORS, type ApiErrorDef } from '../../../assets/scripts/shared/api/ApiErrors';
import {
    consumePaidFeatureUse,
    PAID_FEATURE_EXTRA_GEM_COST,
    QUOTA_FEATURE_OFC_REFRESH,
    type PaidFeatureQuotaState,
} from '../../../assets/scripts/core/systems/PaidFeatureQuota';

const ALLOWED_ARGS = ['nationId', 'season'];

export const RIVAL_REFRESH_GEM_COST = PAID_FEATURE_EXTRA_GEM_COST;

export interface RivalRefreshPlan {
    nationId: string;
    season: number;
    cost: number;
    free: boolean;
    quotaAfter: PaidFeatureQuotaState;
}

export type RivalRefreshDecision = { ok: true; plan: RivalRefreshPlan } | { ok: false; err: ApiErrorDef; message: string };

export function planRivalRefresh(
    args: Record<string, unknown>,
    quota: Readonly<PaidFeatureQuotaState>,
    alreadyRefreshed: (nationId: string, season: number) => boolean,
    nowMs: number,
    gems: number,
): RivalRefreshDecision {
    const fail = (err: ApiErrorDef, message: string): RivalRefreshDecision => ({ ok: false, err, message });
    const extra = Object.keys(args).filter(k => !ALLOWED_ARGS.includes(k));
    if (extra.length > 0) return fail(API_ERRORS.FORBIDDEN_FIELD, `rival.refreshTrade 不收 ${extra.join('、')}（價格與免費次數由伺服器決定）`);
    const nationId = typeof args.nationId === 'string' && args.nationId.length > 0 && args.nationId.length <= 64 ? args.nationId : '';
    const season = args.season;
    if (!nationId || typeof season !== 'number' || !Number.isInteger(season) || season < 0) {
        return fail(API_ERRORS.INVALID_SCHEMA, 'rival.refreshTrade 需要 nationId 與非負整數 season');
    }
    if (alreadyRefreshed(nationId, season)) return fail(API_ERRORS.INVALID_SCHEMA, '本季已刷新過與該國的通商');
    const used = consumePaidFeatureUse(quota, QUOTA_FEATURE_OFC_REFRESH, nowMs, gems);
    if (!used.ok) return fail(API_ERRORS.INSUFFICIENT_BALANCE, `gems 不足，需要 ${RIVAL_REFRESH_GEM_COST}`);
    return { ok: true, plan: { nationId, season, cost: used.gemsSpent, free: used.free, quotaAfter: used.state } };
}
