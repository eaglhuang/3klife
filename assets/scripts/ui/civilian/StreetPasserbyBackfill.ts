/**
 * StreetPasserbyBackfill — 市井大街路人補位人數（純函式，不依賴 cc）
 *
 *  - 進入街道、季度刷新時，用目前畫面上的路人數，套 NpcBackfill 公式算要補幾位路人；
 *  - 公式與上限（maxNpcListings，預設 3）沿用 core/economy/NpcBackfill，數值只來自 npc-backfill.provisional.json；
 *  - 只回傳「要補幾位」，不建節點；節點由 CivilianStreetLayer.addWalkers 負責。
 *
 * 注意：NpcBackfill 原定義是「在城活躍武將數」，這裡只是沿用同一公式套在路人數上（見 PR 描述的待裁決事項）。
 */
import { computeNpcBackfillCount } from '../../core/economy/NpcBackfill';
import type { NpcBackfillConfig } from '../../core/economy/NpcBackfill';

/** 目前路人數 → 本次要補的路人位數（0 ~ maxNpcListings；人數已達門檻回 0） */
export function planPasserbyBackfill(visiblePasserbyCount: number, config: NpcBackfillConfig): number {
    return computeNpcBackfillCount(visiblePasserbyCount, config);
}
