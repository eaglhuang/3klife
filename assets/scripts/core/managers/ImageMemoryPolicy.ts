// 貼圖上傳 GPU 後丟棄 CPU 端原圖，降低戰場記憶體峰值。
// 必須在任何圖片指派前執行；由 ServiceLoader 第一行 import，確保所有場景都先跑到。
// 副作用：Texture2D.image.data 讀不到（SpineAtlasMerge 會走「不合併」路徑，不拋例外）。
import { macro } from 'cc';

if (macro) macro.CLEANUP_IMAGE_CACHE = true;

export {};
