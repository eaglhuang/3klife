// PROG-2-11072：兵種攻擊檔案的執行期掛鉤——讀資料檔一次、全戰場共用一個出手規劃器。邏輯都在 TroopAttackProfile.ts（純函式）。
import { services } from '../../core/managers/ServiceLoader';
import { AttackPlan, AttackPlanner, setTroopAttackConfig } from './TroopAttackProfile';

/** 全戰場共用的出手規劃器（記大戟士各自的招式交替狀態）。 */
export const battleAttackPlanner = new AttackPlanner();

let requested = false;
let pending: Promise<void> = Promise.resolve();

/** 讀 data/troop-attack-profiles.json（只讀一次）；讀不到用 TroopAttackProfile.ts 內的預設，失敗也 resolve。 */
export function ensureTroopAttackConfig(): Promise<void> {
  if (requested) return pending;
  requested = true;
  try {
    pending = services().resource.loadJson<unknown>('data/troop-attack-profiles', { tags: ['battle'] })
      .then(raw => { setTroopAttackConfig(raw); })
      .catch(() => { /* 讀不到用預設 */ });
  } catch { /* 資源系統未就緒：用預設 */ }
  return pending;
}

/** 規劃一次出手（會推進大戟士交替狀態，一次出手只能呼叫一次）；同時確保設定已開始載入。 */
export function planUnitAttack(attackerId: string, troopType: string | null | undefined, tallyTemplateId?: string | null, targetTroop?: string | null): AttackPlan {
  void ensureTroopAttackConfig();
  return battleAttackPlanner.plan(attackerId, troopType, tallyTemplateId, targetTroop);
}
