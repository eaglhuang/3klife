// 貼圖上傳 GPU 後丟棄 CPU 端原圖，降低戰場記憶體峰值。
// 必須在任何圖片指派前執行；由 ServiceLoader 第一行 import，確保所有場景都先跑到。
// 副作用：Texture2D.image.data 讀不到（SpineAtlasMerge 會走「不合併」路徑，不拋例外）。
import { dynamicAtlasManager, macro } from 'cc';

if (macro) macro.CLEANUP_IMAGE_CACHE = true;
// 引擎啟動時就依旗標決定要不要開動態合圖；這裡設旗標時已經晚了，合圖仍開著，
// 每幀讀已丟掉的原圖會丟例外（戰鬥全灰），要一起關。
if (dynamicAtlasManager) dynamicAtlasManager.enabled = false;

export {};
