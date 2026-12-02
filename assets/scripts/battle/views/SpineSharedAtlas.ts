/**
 * SpineSharedAtlas — 小兵共用圖集載入（PROG-2-10566）
 *
 * 離線腳本 tools_node/pack-soldier-shared-atlas.js 把所有單頁小兵骨架的 region 緊密排進一張共用圖集，輸出到
 * assets/resources/spine-shared/soldiers/<name>.json + .atlas，全部骨架指向同一張 soldiers_sheet.png。
 * 執行期這裡只負責「先試共用版、失敗退回原骨架」：同屏所有小兵共用一張貼圖，Spine 批次可跨兵種合併。
 * 共用素材是私有美術（與原 Spine 同樣 gitignore），缺檔時直接退回原路徑，行為與合併前完全一樣。
 * 網址 ?spineShared=0 可關閉（QA 對照用）；setSpineSharedAtlasEnabled 可程式切換。
 */
import { resources, sp } from 'cc';

const SOLDIER_PATH = /^spine\/soldiers\/([^/]+)\/\1$/;
/** 騎兵／騎乘骨架（多頁、騎兵骨架另案處理）不走共用圖集。 */
const EXCLUDED = /cavalry|mount/;

/** 純函式：原骨架路徑 → 共用版路徑；不適用（武將、騎兵、非小兵路徑）回傳 null。 */
export function sharedSoldierPath(path: string): string | null {
  const m = SOLDIER_PATH.exec(path);
  if (!m || EXCLUDED.test(m[1])) return null;
  return `spine-shared/soldiers/${m[1]}`;
}

let override: boolean | null = null;
export function setSpineSharedAtlasEnabled(enabled: boolean | null): void { override = enabled; }
export function isSpineSharedAtlasEnabled(): boolean {
  if (override !== null) return override;
  try {
    const q = typeof location !== 'undefined' ? /[?&]spineShared=([01])/.exec(location.search) : null;
    if (q) return q[1] === '1';
  } catch { /* 無 location 環境 */ }
  return true;
}

/** 載不到共用版的路徑（缺檔）：整個執行期只試一次，之後直接走原路徑。 */
const missingShared = new Set<string>();
export function resetSpineSharedAtlasMisses(): void { missingShared.clear(); }

/**
 * 載入骨架資料：優先共用圖集版，載不到（或功能關閉、路徑不適用）就載原骨架。
 * 回呼語意與 resources.load 相同；錯誤只回報原骨架那一次的結果。
 */
export function loadSkeletonData(path: string, onDone: (err: Error | null, data: sp.SkeletonData | null) => void): void {
  const shared = isSpineSharedAtlasEnabled() ? sharedSoldierPath(path) : null;
  if (shared && !missingShared.has(path) && typeof resources.getInfoWithPath === 'function' && !resources.getInfoWithPath(shared, sp.SkeletonData)) missingShared.add(path); // 打包裡沒有共用版：不發載入請求，避免無謂的錯誤紀錄
  if (!shared || missingShared.has(path)) { resources.load(path, sp.SkeletonData, onDone); return; }
  resources.load(shared, sp.SkeletonData, (err, data) => {
    if (!err && data) { onDone(null, data); return; }
    missingShared.add(path);
    resources.load(path, sp.SkeletonData, onDone);
  });
}
