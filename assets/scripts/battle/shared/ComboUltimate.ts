// @spec-source → 奧義系統.md (doc_spec_0030) E-10 組合奧義（P2）：特定武將搭配施放聯合奧義（如周瑜+諸葛亮=赤壁大火）（PROG-2-1588，暫定）
import data from '../../../resources/data/combo-ultimates.json';

export interface ComboUltimatePair {
  /** 顯示名四語鍵 combo.name.<id> 用 */
  readonly id: string;
  readonly name: string;
  readonly generals: readonly [string, string];
}

/** 組合奧義表（資料檔 combo-ultimates.json，PROG-2-11201）；完整名單待組合奧義子系統母規格 */
export const COMBO_ULTIMATE_PAIRS: readonly ComboUltimatePair[] = data.pairs as unknown as ComboUltimatePair[];
/** 組合奧義的奧義攻擊倍率 */
export const COMBO_ULTIMATE_MULTIPLIER = 1.5;

/** 組合奧義的戰報句（四語系 combo.log／combo.name.<id>）；語系表未載入時 lookup 回傳 key，改用 zh-TW 與資料檔名稱 */
export function comboUltimateLogLine(pair: ComboUltimatePair, lookup: (key: string, ...args: string[]) => string): string {
  const nameKey = `combo.name.${pair.id}`;
  const localizedName = lookup(nameKey);
  const name = localizedName === nameKey ? pair.name : localizedName;
  const multiplier = String(COMBO_ULTIMATE_MULTIPLIER);
  const line = lookup('combo.log', name, multiplier);
  return line === 'combo.log' ? `組合奧義：${name}（威力 ×${multiplier}）` : line;
}

/** 主將施放奧義時，己方場上部隊的來源武將有組合搭檔 → 回傳組合；否則 null */
export function findComboUltimate(casterGeneralId: string, allySourceGeneralIds: Iterable<string | null>): ComboUltimatePair | null {
  const allies = new Set<string>();
  for (const id of allySourceGeneralIds) if (id) allies.add(id);
  for (const pair of COMBO_ULTIMATE_PAIRS) {
    const [a, b] = pair.generals;
    if ((casterGeneralId === a && allies.has(b)) || (casterGeneralId === b && allies.has(a))) return pair;
  }
  return null;
}
