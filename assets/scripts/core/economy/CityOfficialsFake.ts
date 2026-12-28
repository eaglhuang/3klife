/**
 * CityOfficialsFake — 城況頁「官員」分頁的官職定義與開放規則（v66，純資料與純函式，不接雲端）。
 *
 * 規則：
 *   - 每個官職有「最低開放階級」openAt；城的規模到了才開放。
 *   - 官員頁只顯示「目前已開放」的位子，加上「下一階會開放」的位子（標「升為 X 後開放」）。
 *   - 再上一階（下一階的下一階）開放幾個，收成一行「{階名}再開放 N 個」；N 依階級計算。
 * TODO(cloud-calc)：官員名單與任命結果之後由雲端給值；這裡只給空位與開放規則。
 * 畫面不自己算數字，一律由 officialsView() 取值。
 */
import { TIER_ORDER, TIER_NAME_ZH, type CityTier } from './CityStatusFake';

export type OfficeBranch = 'civil' | 'military';

export interface OfficeDef {
    readonly id: string;
    readonly title: string;
    readonly branch: OfficeBranch;
    /** 管的兩項，顯示用文字（如「人口・建設」） */
    readonly attrs: string;
    /** 最低開放階級 */
    readonly openAt: CityTier;
}

/** 官職定案（派工單）。文官／武官分組為本輪假設：都尉、兵曹、賊曹、督郵、尉曹為武官。 */
export const OFFICES: readonly OfficeDef[] = [
    { id: 'taishou', title: '太守', branch: 'civil', attrs: '人口・建設', openAt: 'ruin' },
    { id: 'junchen', title: '郡丞', branch: 'civil', attrs: '建設・商業', openAt: 'large' },
    { id: 'gongcao', title: '功曹', branch: 'civil', attrs: '教育・治安', openAt: 'mid' },
    { id: 'hucao', title: '戶曹', branch: 'civil', attrs: '人口・土地', openAt: 'small' },
    { id: 'cangcao', title: '倉曹', branch: 'civil', attrs: '土地・餐飲', openAt: 'mid' },
    { id: 'jincao', title: '金曹', branch: 'civil', attrs: '商業・工具', openAt: 'small' },
    { id: 'tieguan', title: '鐵官', branch: 'civil', attrs: '工具・建設', openAt: 'capital' },
    { id: 'shuiguan', title: '水官', branch: 'civil', attrs: '漁業・土地', openAt: 'capital' },
    { id: 'tiancao', title: '田曹', branch: 'civil', attrs: '土地・畜牧', openAt: 'large' },
    { id: 'shiyuan', title: '市掾', branch: 'civil', attrs: '餐飲・漁業', openAt: 'large' },
    { id: 'wenxueyuan', title: '文學掾', branch: 'civil', attrs: '教育・人口', openAt: 'capital' },
    { id: 'duwei', title: '都尉', branch: 'military', attrs: '治安・畜牧', openAt: 'small' },
    { id: 'bingcao', title: '兵曹', branch: 'military', attrs: '治安・人口', openAt: 'capital' },
    { id: 'zeicao', title: '賊曹', branch: 'military', attrs: '治安・商業', openAt: 'capital' },
    { id: 'duyou', title: '督郵', branch: 'military', attrs: '治安・建設', openAt: 'mid' },
    { id: 'weicao', title: '尉曹', branch: 'military', attrs: '建設・畜牧', openAt: 'capital' },
];

function rank(tier: CityTier): number {
    return TIER_ORDER.indexOf(tier);
}

/** 目前階級已開放的官職（依 OFFICES 順序） */
export function officesOpenAt(tier: CityTier): OfficeDef[] {
    return OFFICES.filter((o) => rank(o.openAt) <= rank(tier));
}

/** 恰好在該階級新開放的官職數 */
export function addedAt(tier: CityTier): number {
    return OFFICES.filter((o) => o.openAt === tier).length;
}

/** 下一階；都城回 null */
export function nextTierOf(tier: CityTier): CityTier | null {
    const i = rank(tier);
    return i >= 0 && i < TIER_ORDER.length - 1 ? TIER_ORDER[i + 1] : null;
}

export interface OfficialCell {
    readonly id: string;
    readonly title: string;
    readonly branch: OfficeBranch;
    readonly attrs: string;
    readonly state: 'open' | 'locked';
    /** 鎖定格：「升為 X 後開放」的 X（階名） */
    readonly lockedBy: string | null;
    /** 已任命者姓名；null 時畫面顯示「當地官吏」 */
    readonly name: string | null;
}

export interface OfficialsView {
    readonly tier: CityTier;
    readonly civil: OfficialCell[];
    readonly military: OfficialCell[];
    /** 「都城再開放 6 個」之類的一行；沒有則 null */
    readonly summary: string | null;
}

/**
 * 官員頁資料：已開放的格子＋下一階會開放的格子（鎖定）；再上一階收成一行。
 * occupants：官職 id → 姓名（沒有就是當地官吏）。
 */
export function officialsView(tier: CityTier, occupants: Readonly<Record<string, string>> = {}): OfficialsView {
    const next = nextTierOf(tier);
    const afterNext = next ? nextTierOf(next) : null;
    const visible = OFFICES.filter((o) => rank(o.openAt) <= rank(tier) || (next !== null && o.openAt === next));
    const cells: OfficialCell[] = visible.map((o) => {
        const locked = rank(o.openAt) > rank(tier);
        return {
            id: o.id,
            title: o.title,
            branch: o.branch,
            attrs: o.attrs,
            state: locked ? 'locked' : 'open',
            lockedBy: locked ? TIER_NAME_ZH[o.openAt] : null,
            name: locked ? null : (occupants[o.id] ?? null),
        };
    });
    const summary = afterNext ? `${TIER_NAME_ZH[afterNext]}再開放 ${addedAt(afterNext)} 個` : null;
    return {
        tier,
        civil: cells.filter((c) => c.branch === 'civil'),
        military: cells.filter((c) => c.branch === 'military'),
        summary,
    };
}
