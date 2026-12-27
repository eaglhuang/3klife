# 第一年 16 步貼圖走查（1228-b，e6f776bf6；讀碼＋檔頭尺寸，非實測）

## 結論
- 累計峰值推估 **約 115 MiB**（合理範圍 100–125）：出現在二春-2 上課＋爆發演出；秋-1、冬-3 戰鬥中約 105。淹水關另加 bg_water 16.1。
- 走完 16 步後仍留著約 **95 MiB**，其中約 75 MiB 是「載了就不還」（新開檔路線；讀檔路線沒有開場六立繪，約少 20–30）。
- 沒算進來：Spine（雲端沒有私有美術）、字型與 Label 貼圖、RenderTexture、3D 特效 prefab 依賴、敵將實際人選（假設 2 張立繪 12 MiB）。
- 前提：手機直屏。解碼＝寬×高×4。標「推」的是推定。

## 三種「留著」要分清（以下路徑省略 assets/scripts/）
1. **引擎切場景**：四個 .scene 的 autoReleaseAssets 全是 false（第 59／64 行），resources.load 動態載入的圖切場景不會放。LoadingScene.ts 檔頭寫「releaseUnusedAssets」，全專案沒有任何呼叫。
2. **資源快取持有**：ResourceManager.loadSpriteFrame 每借一次持有數 +1，歸零才 decRef（core/systems/ResourceManager.ts:450-462）。沒帶 tag、也沒呼叫 release 的就是永久。MemoryManager 只清「已歸還」的，救不到。
3. **節點停放**（LobbyScreenRetention，只在大廳→戰鬥）：停的是節點，圖本來就在快取，**不額外佔量**；大廳底圖另在 LobbyScene.onDestroy 歸還（ui/scenes/LobbyScene.ts:1650）。

## 16 步表（MiB；「臨時」＝本步結束即還；「累計」＝離開本步後仍駐留）
| 步 | 本步新載入 | 本步歸還 | 累計 | 內容與歸還時機 |
|---|---|---|---|---|
| 開局進大廳 | 70 | 讀取頁底圖 4 | 70 | 六少年立繪 36、大廳版面佔位圖 13（推）、UI 皮 12（推）、群像 Q 版 1、春直屏底 7.9 |
| 春-1 餅攤 | 臨時 30 | 30 | 70 | 上大街：長街兩張 24、六人大頭約 4、路人頭 ≤2；餅攤面板無圖。離開生活層 decRef |
| 春-2 行會 | 臨時 5 | 5 | 70 | mkt_guild 3.5＋店內小人約 1；換景／離場即還（街上 30 仍在時峰值約 105） |
| 春-3 相遇 | 11 | 0 | 81 | mkt_street_p 8.6＋半身像 2.2（郭嘉、魯肅沒有半身像，改用已常駐立繪）。走 BigImageCache，閒置最多留 3 張 |
| 春-4 春末 | 約 15 | 約 15 | 81 | 半身像 ≤4 張×2.2、夏底 7.9；春底與快取超額張數歸還。稱號卡無圖 |
| 夏-1 手藝 | 臨時 35 | 35 | 81 | 大街 30＋mkt_smithy 3.5＋技能插圖 1.0（LifeSkillPracticePanel 會還） |
| 夏-2 行會 | 臨時 34 | 34 | 81 | 同春-2，無新圖種 |
| 夏-3 交情 | 0 | 0 | 81 | 代走無畫面；若開聊天，立繪已常駐 |
| 秋-1 出征 | 戰鬥中約 28 | 大廳秋底 7.9 | 戰鬥中 約105 | HUD 佔位立繪 guan_yu 6、HUD 頭像與徽章 2.4、特效貼圖約 4（以上常駐，推）；bg_normal_day 4、敵立繪約 12（臨時）。Spine 未計 |
| 秋-2 守住 | 7.9 | 約 16 | 93 | 場景銷毀：releaseByTag('battle-art')（battle/views/BattleScene.ts:903）、SceneBackground scope 歸還；結算大立繪是已常駐那幾張 |
| 秋-3 名帖 | 臨時 2.5 | 2.5 | 93 | 10 張頭像，GeneralArtView 銷毀時 releaseAsset（ui/coreux/AmiLetterBag.ts:115） |
| 秋-4 入冊 | 約 2（推） | 0 | 95 | 新成年人進大廳群像，Q 版圖帶 tag 但沒人還 |
| 冬-1 盤點 | 7.9 | 7.9 | 95 | 只換冬季底圖；卡片無圖 |
| 冬-2 | 0 | 0 | 95 | 沒有實作 |
| 冬-3 夜襲 | 臨時約 16＋祖茂卡 0 | 約 16 | 95（中 104） | bg_normal_night 4＋敵立繪約 12；HUD 那批已常駐不重複 |
| 二春-1 入學 | 3.5＋春底 7.9 | 冬底 7.9、快取舊張 | 95 | edu_academy（BigImageCache）；六人立繪已常駐，切候選不再增加（讀檔路線會在這裡加到 36） |
| 二春-2 上課 | 臨時約 17 | 17 | 96（中 約115） | 場景底 3.5、學員／陪練 Q 版約 1.5、教官立繪約 6、爆發演出約 6；releaseByTag（AcademyMobileLessonScene.ts:760、AcademyBurstScene.ts:708） |

春-4 之後的大廳底圖各季一張，快取上限 1（ui/core/LobbyHallThemeNodeView.ts:27），換季不累積。

## 載了永遠不還：前 10
| # | 圖 | MiB | 原因（檔:行） |
|---|---|---|---|
| 1 | 六少年立繪 1024×1536×6 | 36.0 | 開場亮相預載不帶 tag：LobbyScene.ts:6197 → ui/core/GeneralAvatarLoader.ts:92、190。UxPainter.ts:698-705 註解說「交給 LRU」，實際沒有 LRU |
| 2 | bg_water（僅淹水特效） | 16.1 | battle/views/BoardRenderer.ts:277；battle/shared/VfxAssetRefTracker 用 decRef(false)，等的回收不存在。**條件式** |
| 3 | lobby_hall_spring_bg（橫版，直屏也載） | 10.8 | 版面 skin lobby-hall-screen 寫死；ui/core/UIPreviewBuilder.ts:938、UISkinResolver.ts:125 借了不還（推） |
| 4 | guan_yu_portrait | 6.0 | 戰鬥 HUD skin 佔位（resources/ui-spec/skins/battle-hud-screen.skin.json:3479），同上路徑（推） |
| 5 | recruit_bg | 3.5 | 進大廳就掛招募畫面（LobbyScene `_mountSecondaryMainHubs`，GACHA_SCREEN_ID），第一年沒用到（推） |
| 6 | 特效環／圖示貼圖 | 約 4 | battle/views/effects/BuffGainEffectPool.ts:871 bundle.load 不記引用（推） |
| 7 | 大廳群像 Q 版 | 約 3 | ui/components/HallStageCrowd.ts:655 帶 `lobby-hall-crowd`，全專案沒有 releaseByTag 它；clear() 在 :312-323 只還 Spine |
| 8 | PremiumKit 框件 | ≤2.9 | ui/components/PremiumKit.ts:64 直接 resources.load、無 addRef／release（推） |
| 9 | 大廳版面的成年 Q 版＋頭像佔位 | 2.4 | 同 #3（推） |
| 10 | panel_marble_walnut／general_ring_sheet | 2.0／1.8 | ui/core/MarblePanelSkin.ts:21、ui/components/GeneralRingAvatar.ts:38 模組層快取 |

另：大廳頭像框用整張立繪裁臉（LobbyScene.ts:7817），換誰就多常駐 6 MiB；本路線與 #1 重疊，讀檔路線與長期遊玩會一直長。
做得對的：大街長街／大頭／路人（addRef＋decRef）、戰鬥立繪 tag、底圖 scope、上課與爆發 tag、阿米頭像。

## 建議修法（依省量÷風險）
1. 開場六立繪帶 tag 預載，亮相頁關閉後 releaseByTag（省最多約 36；大廳主將那張另由頭像框持有，不會被拆）。
2. 把 lobby-hall 與 battle-hud 兩個 skin 的佔位圖換成透明小圖（省約 19；改資料即可，需看閃圖）。
3. 頭像框改用 avatars（256²）或 bust，不要載整張立繪裁臉。
4. HallStageCrowd.clear() 補 releaseByTag('lobby-hall-crowd')。
5. 招募、商店畫面改成點了才掛。
6. VfxAssetRefTracker 改成延一幀後 decRef()（會自動釋放）；BuffGain 也走它。
7. 加一個護欄測試：走完大廳→戰鬥→大廳兩輪，ResourceManager 持有清單不得變多。

## 本機量測要看哪幾步
量法：瀏覽器／模擬器記 `director.root.device.memoryStatus.textureSize` 與 `assetManager.assets.count`，每步前後各一次，同時列出持有的路徑。
1. **開局進大廳**：驗 #1、#3、#5（應可直接看到 36＋11）。
2. **春-1 進出大街一次**：離開後應回到原值；沒回去就是生活層漏還。
3. **秋-1→秋-2 一輪**：驗 #2、#4、#6 與停放；回大廳的值比出征前多多少。
4. **冬-3（第二場戰鬥）**：與秋-2 後相比不應再長。
5. **二春-2 上課前中後**：量峰值。
6. 另外用讀檔進大廳量一次（沒有開場預載），確認真正的日常基線。
