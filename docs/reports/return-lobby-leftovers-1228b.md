# 回大廳後貼圖殘留（1228-b）

## 怎麼量（實機或瀏覽器）
網址加 `?leftoverQa=1`。進戰鬥、大街、學府、培育、出征各走一趟，每次回大廳約 2 秒後主控台印 `[殘留檢查] 過／不過`：離開前與回來後的貼圖總量、多出來的貼圖與借用者。回來超過離開前 1.1 倍算不過。主控台打 `__textureTop()` 印現在最大的 20 張。沒帶旗標時不做任何事。

雲端沒有 Cocos 引擎，**這支檢查沒有在實機跑過**，目前只有比對邏輯的單元測試；下面的清單是讀程式推估，不是量出來的。

## 更正（12/27 晚）
原本列第 1 的兵種圖（約 20MB，DeployPanel.ts）與第 8 的武將立繪面板（約 6MB，GeneralPortraitPanel.ts）已移除：這兩個元件沒有掛在任何場景、也沒有執行中的程式引用，實際不會載入。原清單只看載入寫法、沒查是否用得到。

另移除內政結果插圖（原列 11.2MB）：圖路徑全是空字串，實際一張都不載。

## 目前會留著的前 17 名（估計，解碼＝寬×高×4）
來源：D 線第一年 16 步走查、本線直接載入清單（resource-direct-loads-1228b.md）。開場六立繪（約 36MB）已由 opening-portrait-release 修掉，不列。

| # | 圖 | 估 MB | 什麼時候留下 | 位置 |
|---|---|---|---|---|
| 1 | bg_water | 16.1 | 打過淹水特效 | BoardRenderer.ts:277 |
| 2 | 武將詳情整套皮膚 | 11.2 | 開過詳情頁 | GeneralDetailScreen.ts:932 |
| 3 | 大廳春季橫版底圖（直屏也載） | 10.8 | 進大廳 | lobby-hall-screen 版面 skin |
| 4 | 人物頁場景圖 | 8.6 | 開過人物頁 | LifeProfilePage.ts:336 |
| 5 | HUD 佔位立繪 guan_yu | 6.0 | 打過仗 | battle-hud-screen.skin.json |
| 6 | 整備頁皮膚 | 6.0 | 開過整備頁 | GearPageDs3Skin.ts:27 |
| 7 | 人物全身圖（每張） | 6.0 | 開過人物頁 | LifeProfilePage.ts:316 |
| 8 | 大廳頭像框用的整張立繪（換一位多一張） | 6.0 | 換主將 | LobbyScene.ts 頭像框 |
| 9 | 尋人頁地圖 | 4.9 | 開過尋人 | LifeFindPage.ts:319 |
| 10 | 特效環／圖示貼圖 | 約 4 | 打過仗 | BuffGainEffectPool.ts:871 |
| 11 | recruit_bg | 3.5 | 進大廳就掛招募畫面 | LobbyScene `_mountSecondaryMainHubs` |
| 12 | 大廳群像 Q 版 | 約 3 | 進大廳 | HallStageCrowd.ts:655 |
| 13 | PremiumKit 框件與 atlas | 約 2.9 | 開過用到的頁 | PremiumKit.ts:64 |
| 14 | 大廳版面成年 Q 版與頭像佔位 | 2.4 | 進大廳 | lobby-hall 版面 skin |
| 15 | panel_marble_walnut | 2.0 | 開過大理石面板 | MarblePanelSkin.ts:21 |
| 16 | general_ring_sheet | 1.8 | 顯示過頭像環 | GeneralRingAvatar.ts:38 |
| 17 | 剪影頭像 | 1.0 | 開過人物頁 | LifeProfilePage.ts:532 |

## 還沒做
- 只做檢查與清單，上面各項沒有在本次修。
- 四個場景 `autoReleaseAssets` 都是 false、全專案沒有呼叫 `releaseUnusedAssets`：切場景本身不會放掉任何圖。
- 省量最大又簡單的：版面 skin 的佔位大圖（大廳與戰鬥版面的佔位大圖（已另出 layout-placeholder 補丁），約 19MB）換成小圖；詳情皮膚改走資源管理器、關頁歸還。
