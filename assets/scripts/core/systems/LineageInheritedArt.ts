// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A.2；拆卡 P17-06（PROG-2-10595）
/**
 * LineageInheritedArt — 親生子家學奧義組合解析（不依賴 cc）。
 *
 * 將「主屬性→基礎奧義」對照（LineageDefaultArt）接到「父母同奧義合併 ×2」（LineageCompatAndArtModel）：
 * - 父母奧義池為空時，必定得到一招 1 階基礎奧義（不會因未注入補位而回 null）。
 * - 同一奧義若雙方皆有，合併為單一候選、權重 ×2。
 * 武將屬性與對照表由呼叫端注入，本模組不讀武將資料。
 */

import {
    DEFAULT_SHARED_ART_MUL,
    FamilyArtGrant,
    resolveBirthFamilyArt,
} from './LineageCompatAndArtModel';
import {
    DefaultArtConfig,
    GeneralStats,
    createDefaultArtOf,
} from './LineageDefaultArt';

export interface InheritedArtParams {
    origin: 'biological' | 'orphan' | 'reborn';
    fatherId?: string | null;
    motherId?: string | null;
    fatherPool?: readonly string[];
    motherPool?: readonly string[];
    /** 主屬性對照表（family-default-art.json 經 loadDefaultArtConfig 載入） */
    defaultArtConfig: DefaultArtConfig;
    /** 依武將 id 回傳六大屬性；查不到時回 undefined（退回 attrOrder 首項） */
    statsOf: (generalId: string) => GeneralStats | undefined;
    /** 雙方皆有同一奧義時的權重倍率，預設 2.0 */
    sharedMul?: number;
    /** 回傳 [0,1) 的亂數來源（呼叫端以孩子 id＋父母 id＋incarnation 派生種子） */
    rng: () => number;
}

/**
 * 解析親生子出生時的家學奧義。
 * - 孤兒與再育體回 null（與 resolveBirthFamilyArt 一致）。
 * - 親生子：若父母池皆空，以主屬性對照補一招基礎奧義（確定性）；否則依合併權重抽 1 個。
 */
export function resolveInheritedFamilyArt(params: InheritedArtParams): FamilyArtGrant | null {
    return resolveBirthFamilyArt({
        origin: params.origin,
        fatherId: params.fatherId,
        motherId: params.motherId,
        fatherPool: params.fatherPool,
        motherPool: params.motherPool,
        defaultArtOf: createDefaultArtOf({ config: params.defaultArtConfig, statsOf: params.statsOf }),
        sharedMul: params.sharedMul ?? DEFAULT_SHARED_ART_MUL,
        rng: params.rng,
    });
}
