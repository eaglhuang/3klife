// 貼圖上傳 GPU 後丟棄 CPU 端原圖，降低戰場記憶體峰值。
// 必須在任何圖片指派前執行；由 ServiceLoader 第一行 import，確保所有場景都先跑到。
// 副作用（只在 DISCARD_SOURCE_IMAGES 為 true 時）：Texture2D.image.data 讀不到（SpineAtlasMerge 走「不合併」路徑，不拋例外）。
import { dynamicAtlasManager, macro } from 'cc';

/** 丟原圖開關：預設關（總PM 決定）。只有它為 true 時才同時關動態合圖，兩者一定綁在一起。 */
const DISCARD_SOURCE_IMAGES = false;
/** 動態合圖張數上限：引擎預設 5，每張 2048² 約 16MB；戰場改成 1。 */
const DYNAMIC_ATLAS_MAX_COUNT = 1;

if (DISCARD_SOURCE_IMAGES) {
  if (macro) macro.CLEANUP_IMAGE_CACHE = true;
  // 引擎啟動時就依旗標決定要不要開動態合圖；這裡設旗標時已經晚了，合圖仍開著，
  // 每幀讀已丟掉的原圖會丟例外（戰鬥全灰），所以丟原圖與關合圖只能一起開關，不可只開旗標。
  if (dynamicAtlasManager) dynamicAtlasManager.enabled = false;
}
if (dynamicAtlasManager) dynamicAtlasManager.maxAtlasCount = DYNAMIC_ATLAS_MAX_COUNT;
console.log('[mem] dynamicAtlas maxAtlasCount=', dynamicAtlasManager?.maxAtlasCount, 'enabled=', dynamicAtlasManager?.enabled, 'discardSource=', DISCARD_SOURCE_IMAGES);

export {};
