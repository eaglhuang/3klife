/**
 * DenseSquad — 密集小隊的表現層計算（PROG-2-10978，純函式、不依賴 cc，可直接單元測試）。
 *
 * 問題：騎兵等隊員站位會把人推出自己的格子，相鄰多隊疊在一起糊成一塊。
 * 做法：某隊與別隊的腳點距離小於 overlapDistancePx 時，把隊員站位往帶頭者收縮、並把顯示人數降到上限；
 * 離開擁擠後平滑回彈。只改畫面站位與顯示人數，不碰五路對撞、傷害與移動邏輯，也不新增節點或貼圖。
 * 參數放在 UnitPresentationConfig 的 DENSE_SQUAD_TUNING，這裡只收參數、不寫死數值。
 */

export interface DenseSquadTuning {
  /** 兩隊腳點距離小於此值（畫面像素）視為互相壓到；約 0.9 格寬（格寬約 144 像素）。 */
  overlapDistancePx: number;
  /** 擁擠時隊員站位（x、y）縮到的比例；1 = 不縮。 */
  crowdedScale: number;
  /** 擁擠時顯示人數上限（含帶頭者）。 */
  crowdedMaxMembers: number;
  /** 顯示人數下限（含帶頭者）；血量縮減與擁擠都不會低於此值。 */
  minMembers: number;
  /** 至少要有幾隊壓到才算擁擠。 */
  minNeighbors: number;
  /** 收縮速度（比例／秒）。 */
  shrinkPerSec: number;
  /** 回彈速度（比例／秒），比收縮慢才不會一離開就彈開。 */
  recoverPerSec: number;
}

export interface FootPoint { id: string; x: number; y: number }

/** 數值夾在 [lo, hi]；非有限數字回傳 lo。 */
function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}

/**
 * 數出壓到自己的鄰隊數量：腳點距離（歐氏）小於 overlapDistancePx，且 id 不同。
 * feet 只取前 count 筆，呼叫端可重用同一個陣列避免每幀配置。
 */
export function countCrowdingNeighbors(selfId: string, x: number, y: number, feet: ReadonlyArray<FootPoint>, count: number, tuning: DenseSquadTuning): number {
  const limit2 = tuning.overlapDistancePx * tuning.overlapDistancePx;
  const n = Math.min(count, feet.length);
  let neighbors = 0;
  for (let i = 0; i < n; i += 1) {
    const f = feet[i];
    if (f.id === selfId) continue;
    const dx = f.x - x;
    const dy = f.y - y;
    if (dx * dx + dy * dy < limit2) neighbors += 1;
  }
  return neighbors;
}

/** 目標站位縮放：有足夠鄰隊壓到 → crowdedScale，否則 1（單獨一隊不縮）。 */
export function denseSquadTargetScale(neighbors: number, tuning: DenseSquadTuning): number {
  return neighbors >= tuning.minNeighbors ? clamp(tuning.crowdedScale, 0.1, 1) : 1;
}

/** 站位縮放往目標靠近：縮小用 shrinkPerSec、回彈用 recoverPerSec，不會越過目標。 */
export function stepSquadScale(current: number, target: number, dt: number, tuning: DenseSquadTuning): number {
  const cur = clamp(current, 0.1, 1);
  if (!(dt > 0) || cur === target) return cur;
  if (target < cur) return Math.max(target, cur - tuning.shrinkPerSec * dt);
  return Math.min(target, cur + tuning.recoverPerSec * dt);
}

/** 縮放已過「收縮到回彈」的中點才算擁擠；用平滑後的縮放判斷，人數切換就不會在門檻邊緣閃爍。 */
export function isSquadCrowded(scale: number, tuning: DenseSquadTuning): boolean {
  return scale <= (1 + clamp(tuning.crowdedScale, 0.1, 1)) / 2 && tuning.crowdedScale < 1;
}

/**
 * 實際顯示人數（含帶頭者）：baseCount 是血量決定的人數（squadMemberCount）。
 * 擁擠時取 min(baseCount, 上限)；永遠不超過 baseCount（不會把殘血隊變多）、不低於 minMembers。
 */
export function computeSquadDisplayCount(baseCount: number, crowded: boolean, tuning: DenseSquadTuning): number {
  const floor = Math.max(1, Math.floor(tuning.minMembers));
  const base = Math.max(floor, Math.floor(Number.isFinite(baseCount) ? baseCount : 1));
  if (!crowded) return base;
  return Math.max(floor, Math.min(base, Math.floor(tuning.crowdedMaxMembers)));
}

/** 範圍外或缺欄位的 JSON 用預設補齊；回傳新物件。 */
export function parseDenseSquadTuning(raw: unknown, fallback: DenseSquadTuning): DenseSquadTuning {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (key: keyof DenseSquadTuning, lo: number, hi: number): number => {
    const v = r[key];
    return typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback[key];
  };
  return {
    overlapDistancePx: num('overlapDistancePx', 1, 1000),
    crowdedScale: num('crowdedScale', 0.1, 1),
    crowdedMaxMembers: num('crowdedMaxMembers', 1, 3),
    minMembers: num('minMembers', 1, 3),
    minNeighbors: num('minNeighbors', 1, 8),
    shrinkPerSec: num('shrinkPerSec', 0.1, 20),
    recoverPerSec: num('recoverPerSec', 0.1, 20),
  };
}
