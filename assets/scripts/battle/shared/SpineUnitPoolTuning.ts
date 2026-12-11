/**
 * 戰場 Spine 閒置骨架池上限的調校。
 * 數值在 resources/data/spine-unit-pool.json（桌機／手機各一個 maxPerPath）；讀不到或數值不合法時用這裡的預設。
 * 純函式，不依賴 cc，方便單元測試。
 */

/** 桌機預設：每個骨架路徑最多保留的閒置節點數。 */
export const SPINE_POOL_MAX_DESKTOP = 12;
/** 手機預設（記憶體優先）。 */
export const SPINE_POOL_MAX_MOBILE = 9;
/** 合法範圍：至少留 1 個（否則池形同虛設），最多 64 防止誤寫的大數。 */
const POOL_MAX_MIN = 1;
const POOL_MAX_MAX = 64;

/** 資料檔 data/spine-unit-pool.json 的形狀。 */
export interface SpineUnitPoolConfig {
  version: number;
  desktop?: { maxPerPath?: number };
  mobile?: { maxPerPath?: number };
}

function validMax(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isInteger(v)) return null;
  if (v < POOL_MAX_MIN || v > POOL_MAX_MAX) return null;
  return v;
}

/** 依裝置取每路徑閒置節點上限：手機讀 mobile、桌機讀 desktop；缺漏或不合法就退回預設。 */
export function resolveSpineUnitPoolMax(cfg: SpineUnitPoolConfig | null | undefined, isMobile: boolean): number {
  const fallback = isMobile ? SPINE_POOL_MAX_MOBILE : SPINE_POOL_MAX_DESKTOP;
  if (!cfg) return fallback;
  return validMax(isMobile ? cfg.mobile?.maxPerPath : cfg.desktop?.maxPerPath) ?? fallback;
}
