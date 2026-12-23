// @spec-source → 感情加成試算-1223.md（甲案，總PM 2026-12-23 核准）
/**
 * BondMoraleBonus — 出戰名單內武將好感（配對友誼 friendshipPairs，-100~100）換算成部隊士氣的純邏輯（不依賴 cc）。
 *
 * 規則：好感 ≥ 40 → 士氣 +1；≥ 80 → +2。整份出戰名單只取「最高那一對」，不相加，最多 +2。
 * 缺資料（沒有配對、值非數字）視為 0。排行、競技戰不套用。
 * 與義兄弟同陣下限（SWORN_DEPLOY_MORALE）取較大者，不疊加（見 BattleController.applyDeployMorale）。
 * 不新增存檔欄位：好感值沿用既有 friendshipPairs，由場景注入查詢函式。
 */

export const BOND_MORALE_TIER1_AT = 40;
export const BOND_MORALE_TIER2_AT = 80;
export const BOND_MORALE_MAX = 2;

/** 不套用感情加成的戰場類型（排行、競技）；目前 battleKind 只有 field／siege／defense／duel，保留名稱供日後排行／競技入口使用 */
export const BOND_MORALE_EXCLUDED_KINDS: ReadonlyArray<string> = ['ranked', 'ranking', 'arena', 'competitive'];

/** 這種戰場類型要不要套用感情加成 */
export function isBondMoraleBattle(battleKind: string | null | undefined): boolean {
  return !battleKind || !BOND_MORALE_EXCLUDED_KINDS.includes(battleKind);
}

/** 單一配對好感 → 士氣加成（0／1／2） */
export function bondMoraleForValue(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  if (value >= BOND_MORALE_TIER2_AT) return 2;
  if (value >= BOND_MORALE_TIER1_AT) return 1;
  return 0;
}

export interface BondPairResult {
  /** 士氣加成 0～2 */
  bonus: number;
  /** 好感最高的那一對武將 id；沒有加成時為 null */
  pair: [string, string] | null;
  value: number;
}

/** 在出戰名單內找好感最高的一對並換算加成；名單重複 id 只算一次。 */
export function bestBondPairOf(lineupIds: Iterable<string>, pairValue: (a: string, b: string) => number): BondPairResult {
  const ids = Array.from(new Set(Array.from(lineupIds).filter((id) => !!id)));
  let bestValue = 0;
  let best: [string, string] | null = null;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const v = pairValue(ids[i], ids[j]);
      if (typeof v === 'number' && Number.isFinite(v) && v > bestValue) {
        bestValue = v;
        best = [ids[i], ids[j]];
      }
    }
  }
  const bonus = Math.min(BOND_MORALE_MAX, bondMoraleForValue(bestValue));
  return bonus > 0 ? { bonus, pair: best, value: bestValue } : { bonus: 0, pair: null, value: 0 };
}
