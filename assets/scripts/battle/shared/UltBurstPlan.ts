/**
 * UltBurstPlan — 奧義命中爆發：特寫播完後，把演出佇列裡緊接著的命中任務改成「同時播」。
 * 只排畫面順序，不碰結算。同一個單位的任務（受傷→陣亡）維持先後，不同單位之間同時。
 */
const BURST_TASK = /^(unit-damage|unit-death|unit-blocked|status-apply|unit-heal|shield-granted|general-damage):([^:]+)/;

export interface UltBurstPlan {
  /** 佇列前端要一起取出的任務數；0＝沒有可爆的命中，照原本逐一播 */
  count: number;
  /** 每組是同一目標的任務索引，組內依序、組間同時 */
  groups: number[][];
  /** 被打到的小兵（受傷；打向敵方的奧義連只上狀態的也算），呼叫端再濾掉我方 */
  units: string[];
}

export function planUltBurst(labels: ReadonlyArray<string>, hostile = false): UltBurstPlan {
  const byTarget = new Map<string, number[]>();
  const groups: number[][] = [];
  const units: string[] = [];
  let count = 0;
  let damaged = false;
  for (let i = 0; i < labels.length; i++) {
    const m = BURST_TASK.exec(labels[i]);
    if (!m) break;
    const key = m[1] === 'general-damage' ? `general:${m[2]}` : m[2];
    let group = byTarget.get(key);
    if (!group) {
      group = [];
      byTarget.set(key, group);
      groups.push(group);
    }
    group.push(i);
    const hit = m[1] === 'unit-damage' || m[1] === 'general-damage' || (hostile && m[1] === 'status-apply');
    if (hit && m[1] !== 'general-damage' && units.indexOf(m[2]) < 0) units.push(m[2]);
    damaged = damaged || hit;
    count++;
  }
  return damaged ? { count, groups, units } : { count: 0, groups: [], units: [] };
}
