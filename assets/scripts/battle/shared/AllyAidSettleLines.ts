import type { AidSettleResult } from '../../core/systems/diplomacy/AllyAidFlow';

/** 盟軍戰後結算的玩家邦交變化總和（只計 target=player；沒有變化回 0） */
export function allyAidPlayerRelationDelta(settled: Pick<AidSettleResult, 'relationDeltas'>): number {
  return settled.relationDeltas.filter((d) => d.target === 'player').reduce((sum, d) => sum + d.delta, 0);
}

/**
 * 戰後結算彈窗與戰報用的一行：盟軍名 ＋ 與我方邦交增減。
 * 正式流程原本把 settleAllyAidFromBattle 的結果丟掉，結算彈窗完全看不到盟軍（周瑜漏列，QA 12/13）。
 */
export function formatAllyAidSettleLine(
  generalName: string,
  settled: Pick<AidSettleResult, 'relationDeltas'>,
  tr: (key: string, fallback: string, ...args: Array<string | number>) => string,
): string {
  const delta = allyAidPlayerRelationDelta(settled);
  const signed = delta > 0 ? `+${delta}` : `${delta}`;
  return tr('battle.ally.settle_relation', '盟軍{0}戰後：與我方邦交 {1}', generalName, signed);
}
