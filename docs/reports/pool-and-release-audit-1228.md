# 沒走物件池／沒歸還圖片盤點（底 cloud/stack-1230-a 3afd2d32f3，未含 r6）

子代理靜態閱讀，我只抽查了幾處行號；次數、解碼後記憶體都沒量。不含虎符與按鈕樣式本機檔。路徑省略 `assets/scripts/`。

## 大量建立、沒重用
| # | 檔案:行 | 何時 | 修法 |
|---|---|---|---|
| 1 | ui/components/GeneralListComposite.ts:501 | 排序、篩選、掛載：整排名冊清掉重建 | 依武將 id 保留列，只換順序與顯示 |
| 2 | ui/core/UIPreviewBuilder.ts:311 | 所有經此列表刷新，每列整棵樹 | 依樣板做列池（可一併解第 1） |
| 3 | ui/life/work/WorkMiniGame.ts:250、TeaMiniGameView.ts:208、HerbMiniGameView.ts:198 | 小遊戲每回合重建場景 | 建一次，回合間更新 |
| 4 | battle/views/BoardRenderer.ts:1120 | 棋盤版本變動整盤重建（頻率未確認） | 依格座標沿用 |
| 5 | ui/components/ResultPopupComposite.ts:874 | 每次結算的明細列（是否已快取未確認） | 快取列 |
| 6 | ui/components/BattleSupportRowComposite.ts:527 | 點開支援卡（快取未確認） | 快取卡根節點 |
| 7 | ui/platform/cocos/CocosCompositeRenderer.ts:188 | 雷達圖重畫的軸標籤 | 依軸數沿用 |
| 8 | ui/components/GeneralListComposite.ts:1249 | NPC 對話選單 10～20 節點 | 固定數量重用 |

受擊特效（BoardRenderer.ts:1359）此底仍每次新建，先前的 impact-fx-pool-1231b 已修，故不列。只找到這 8 項夠格的，沒有湊到十。

## 開頁借圖、關頁沒還
| # | 檔案:行 | 圖 | 修法 |
|---|---|---|---|
| 1 | ui/life/cocos/LifeProfilePage.ts:331 | 場景底圖（檔案約 2.4MB） | 改 `resource.scope`，`destroyPage` dispose |
| 2 | ui/life/cocos/LifeProfilePage.ts:314 | 全身圖 | 同上 |
| 3 | ui/components/TallyDetailPortraitPage.ts:57／144 | 卡面立繪 | `close()` 釋放 |
| 4 | ui/components/character-ds3/GeneralDetailChromePresenter.ts:99 | 全螢幕底圖 | 換圖時放掉舊的 |
| 5 | 同檔:127 | 武將立繪 | 同上 |
| 6 | ui/coreux/UxPainter.ts:507 | 學府圖示（合計約 1.6MB） | slot 記住借的路徑，換鍵與 clear 時還 |
| 7 | ui/life/cocos/LifeFindPage.ts:315 | 城市地圖（約 0.8MB，與另一面板共用、後者刻意常駐） | 低優先 |
| 8 | ui/components/DomesticOutcomeView.ts:146 | 內政產出圖 | dismiss 時清掉、dispose 歸還 |
| 9 | ui/components/TallyCardPainter.ts:198 | 卡面 | 持有 scope |
| 10 | ui/components/GeneralListComposite.ts:1601 | 五維小圖示（只累計次數） | 低優先 |

第 1、2、7、8 用 `resources.load` 沒有加參照，引擎換場時會不會自己回收沒有確認。
