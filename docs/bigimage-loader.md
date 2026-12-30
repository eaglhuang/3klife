<!-- doc_id: doc_other_4277 -->
# 共用大圖載入器（BigImageCache）

PROG-2-12215。場景大圖（生活圈場景、天下地圖底圖、立繪）離開畫面不卸載會讓手機記憶體爆掉閃退。本框架提供：引用計數、LRU（預設 3 張）、記憶體預算（預設 64MB，寬×高×4 估算）、縮圖先行、預載。生活圈與天下地圖共用同一個實例，不依賴 life 專屬型別。

## 檔案
- `assets/scripts/core/bigimage/BigImageCache.ts`：純邏輯，不 import cc，可單測（注入 `BigImageLoader`）。
- `assets/scripts/core/bigimage/BigImageLoaderCc.ts`：Cocos 3.8 載入器（SpriteFrame），`getBigImageCache()` 取得全域共用實例。
- `assets/scripts/core/bigimage/BigImageProbe.ts`、`BigImageDevFlag.ts`：記憶體實測。
- 測試：`tests/BigImageCache.test.ts`。

## 用法
```ts
const cache = getBigImageCache();
// 進場景
this.handle = cache.acquire('life/scenes/edu_academy', {
  thumbPath: 'life/scenes/thumb/edu_academy',   // 可選：先顯示縮圖
  onThumb: (sf) => { sprite.spriteFrame = sf; },
  onFull:  (sf) => { sprite.spriteFrame = sf; }, // 大圖到手後切換（縮圖自動放手）
});
cache.preload('life/scenes/edu_chess');          // 相鄰場景先載（受同一套 LRU／預算管）
// 離開場景（onDisable／onDestroy）
sprite.spriteFrame = null;   // 必須先清掉 Sprite 的引用，貼圖才會真的釋放
this.handle?.release();
this.handle = null;
cache.stats();               // { entries, loading, bytes, hits, misses, evictions, maxEntries, budgetBytes }
cache.configure({ maxEntries: 2, budgetBytes: 48 * 1024 * 1024 });
```
- 路徑不含 `/spriteFrame`、不含副檔名，由載入器補上。
- 大圖已在快取時 `onFull` 在 `acquire` 內同步回呼。
- handle 提早 `release()`（呼叫端已離開）：之後不回呼；載入仍會完成並落入快取（引用數 0），由 LRU 回收，不洩漏。
- 載入失敗不進快取，下次 acquire 重試，`onError` 通知。
- `purgeUnreferenced()`：切換大區域時清掉所有無人引用項。

## Cocos 3.8 引用語意
- `resources.load` 回來的資產 refCount 為 0；載完立即 `addRef()` 由快取持有，淘汰時 `decRef()`。歸零時引擎呼叫 `assetManager.releaseAsset`，連同依賴的 Texture2D／ImageAsset 一起釋放。
- Sprite 設定 spriteFrame 時自己也會 addRef，所以離開前要先把 `sprite.spriteFrame = null`（或銷毀節點），否則 decRef 後貼圖仍被持有。
- 被引用中（refs>0）與載入中的項目不淘汰，暫時可超過上限，放手後立即補淘汰。

## 記憶體實測（只在預覽模式且網址帶 ?lifeProto）
`http://localhost:7456/?lifeProto=street&open=bigimage[&imgs=路徑1,路徑2][&rounds=20]`，或 console 呼叫 `__bigImageProbe(paths, 20)`。
連續進出 20 個場景大圖，每輪 console.warn 一行 `[BigImageProbe] i= path= entries= bytes= hits= misses= evictions= heap=`；完整紀錄在 `window.__bigImageLog`。`entries` 不應超過 3、`bytes` 不應超過 64MB 且不隨輪數上漲。

## 目前直接 resources.load 的大圖點（不遷移，另案）
| 位置 | 內容 |
|---|---|
| assets/scripts/ui/life/cocos/LifeProtoScene.ts:840 | 場景貼圖（Texture2D） |
| assets/scripts/ui/life/cocos/LifeProtoScene.ts:1640 | 場景／建築圖（SpriteFrame） |
| assets/scripts/ui/life/cocos/LifeCityMapPanel.ts:243 | 城市地圖底圖 |
| assets/scripts/ui/life/cocos/LifeSkillPlayView.ts:95 | 技能玩法場景圖 |
| assets/scripts/ui/life/cocos/LifeSkillPracticePanel.ts:389 | 技能練習插圖 |
| assets/scripts/ui/life/cocos/StreetQHeadProto.ts:257, :270 | 街頭 Q 頭圖 |
| assets/scripts/ui/life/cocos/LifeStreetCivilianLayer.ts:172 | 街頭市民 Q 頭貼圖 |
| assets/scripts/ui/world/WorldMapPanel.ts:272, :276 | 天下地圖地形圖與遮罩 |
| assets/scripts/ui/core/LobbyHallThemeNodeView.ts:19 | 大廳主題節點圖 |
| assets/scripts/ui/components/DomesticOutcomeView.ts:159 | 內政結果圖 |
| assets/scripts/ui/components/GeneralPortraitPanel.ts:110 | 武將立繪貼圖 |
| assets/scripts/ui/components/DeployPanel.ts:467 | 兵種圖示（小圖，低優先） |
| assets/scripts/battle/views/SceneBackground.ts:243 | 戰場背景（ImageAsset） |
| assets/scripts/battle/views/BoardRenderer.ts:749, :754 | 戰場棋盤貼圖（戰場專家負責，不動） |
| assets/scripts/core/systems/ResourceManager.ts:184, :221, :252 | 通用載入（loadDir／Texture2D／SpriteFrame） |
| assets/scripts/ui/components/HallStageCrowd.ts:392 | 大廳人群 Spine 骨架（SkeletonData） |
| assets/scripts/ui/scenes/LobbyScene.ts（凍結） | 大廳場景內的圖片載入多經 ResourceManager／LobbyHallThemeNodeView；此檔目前被 ATM 凍結，列為凍結，遷移待解凍；其 :11070 只載 JSON，不屬大圖 |
