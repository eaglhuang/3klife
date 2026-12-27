# 戰鬥記憶體盤查（iPhone 13 打幾回合後整頁重載）

只讀碼，沒改程式、沒跑測試、**沒有任何實機量測**。底：`cloud/stack-1227-b`；`cloud/stack-1228-a` 只抽對，沒逐行讀。
路徑省略 `assets/scripts/`。MB＝寬×高×4（GPU 解碼後估值）。

## 結論

- **沒找到「每回合無上限增長」的確定漏點。** 飄字、戰報（限 80 行）、程式特效、Spine 節點池、事件監聽、延後排程、Tween 查到都有上限或清理。
- 整頁重載比較像**一進戰鬥峰值就偏高**，再加上幾項跨場累積。這是推測，要在手機上量才能定。
- 最大的未知是 Spine 圖集：素材不在公開倉庫，量不到，很可能是大宗。

## 前五大（依建議處理順序）

| # | 位置 | 增量／大小 | 上限、離場 | 嚴重度／信心 | 最小修法 |
|---|---|---|---|---|---|
| 1 | 動態合圖＋BITMAP Label：`battle/views/UnitRenderer.ts:3335,3552,3576`、`BattleLabelBatcher.ts:68-69`、`UnitStatusIconBar.ts:306,330,370` | 血量、攻擊等字每次變成新字串就可能再佔一塊；**唯一看起來會隨回合長的項目** | 上限依引擎預設（推測 5 張 2048²，約 80 MB）；換場景才清 | 中高／推測（沒確認合圖是否啟用、沒讀引擎碼） | 手機上每回合印 `dynamicAtlasManager.atlasCount`；會長就把常變數字改 BMFont，或限制 `maxAtlasCount=2` |
| 2 | 底圖不放：`battle/views/BoardRenderer.ts:200,279`（`textures/bg_water.png` 2752×1536）、`SceneBackground.ts:369`（日、夜底圖 1376×768） | 水面 16.1 MB；日、夜各 4.0 MB | `decRef(false)` 後留在快取；沒有任何地方呼叫 `releaseUnusedAssets` | 中高／讀碼確認（1228-a 底圖改用 lease，水面那份沒確認） | 戰場專用圖 `addRef`、離場 `decRef()`；另把水面圖縮成一半（約省 12 MB） |
| 3 | 大廳底圖帶進戰鬥：`ui/core/LobbyHallThemeNodeView.ts:22` | 每張 7.9～10.8 MB（季節×直橫共 8 張） | 直接 `resources.load`、沒 release | 中／載入路徑讀碼確認，實際殘留張數推測 | 換圖與離開大廳時 `addRef`／`decRef` 成對 |
| 4 | 非預載 Spine 骨架不放：`SpineSharedAtlas.ts:45-49`（只有預載批在 `SpineGeneralOverlay.ts:279` 借、`:692` 還） | 每種戰中才出現的武將／援軍一份圖集，大小量不到 | 上限＝出現過的種類；離場不放 | 中／讀碼確認缺配對 | 單位載入路徑也記進同一持有表，`clear()` 一起還 |
| 5 | 斬擊／飛箭貼圖不銷毀：`battle/views/SlashShotView.ts:98-108`、`ArrowShotView.ts:84-93`；`UnitRenderer.ts:2567` 沒處理 | 每場最多約 1.5～2.5 MB，跨場累加 | 無上限（跨場） | 中／讀碼確認 | 兩類各加 `destroy()`（frame＋texture），`onDestroy` 呼叫 |

## 其他

| 位置 | 內容 | 嚴重度／信心 |
|---|---|---|
| `ui/core/GeneralAvatarLoader.ts`（`firstLoadable` 不帶 tag）、`ui/core/UISkinResolver.ts:125` | 頭像借了不還，每位約 0.33 MB，全看過約 78 MB；戰鬥呼叫端傳 `BATTLE_ART_TAG` | 低中／讀碼確認 |
| `core/managers/ResourceManager.ts:236,434` | 立繪還在載就離場，載完沒人還 | 低／讀碼確認 |
| `battle/views/effects/BuffGainEffectPool.ts:632,853` | `new Material()` 不銷毀（每場數十個，估） | 低／讀碼確認沒銷毀 |
| `UnitRenderer.ts:598-620`（綁定在 `:2906,2914`，只有 `:1018-1019` 釋放） | 非正常陣亡移除時每隊漏 2 個材質實例；跨場大致重用同一批 key | 低／讀碼確認 |
| `core/systems/PoolSystem.ts` `release` | 特效節點池不設上限（大小＝同時播放峰值） | 低／讀碼確認 |

## 一進戰鬥就佔很多：前十大貼圖

| # | 素材 | 尺寸／MB | 載入處 | 離場放掉？ |
|---|---|---|---|---|
| 1 | `textures/bg_water.png`（只有水攻戰法） | 2752×1536／16.1 | `BoardRenderer.ts:279` | 否 |
| 2 | 主將站牌立繪（只在沒有 Spine 時）`sprites/generals/*_battle`／`_portrait` | 1024×1536／每張 6.0 | `GeneralPortraitStandee.ts:76` | 是 |
| 3 | 戰法閃圖立繪 | 6.0 | `ui/core/BattleArtController.ts:44` | 是 |
| 4 | HUD 皮膚寫死的 `guan_yu_portrait` | 1024×1536／6.0 | `resources/ui-spec/skins/battle-hud-screen.skin.json:3479` | 否（是否真的掛上節點＝推測） |
| 5 | 傷害字圖 5 張 | 500×500／共 4.75 | `BattleSceneLoader.ts:134` 起 | 否（固定不增長） |
| 6 | 戰場底圖日／夜 | 1376×768／4.0 | `SceneBackground.ts:369` | 部分（ImageAsset 沒放） |
| 7 | 奧義半身像（沒半身像退立繪） | 720×800／2.2（立繪 6.0） | `UltCutinDirector.ts:243`、`BattleUIBridge.ts:694` 預抓 | 是 |
| 8 | 加攻／加命光環圖 | 約 1.77、1.65 | `UnitRenderer.ts:2092-2094` | 否（固定） |
| 9 | 衝鋒煙 | 512×512／1.0 | `SlashShotView.ts:95` | 否 |
| 10 | 徽章圖集、兵種底圖、頭像 | 0.37、0.25、每張約 0.33 | `BattleHUD.ts:406` 等 | 頭像否 |

整場（不含 Spine）約 40～60 MB；水戰再加約 16 MB；另有大廳殘留底圖。

## 建議下一步

1. 手機上每回合記 `dynamicAtlasManager.atlasCount`、`assetManager.assets.count`、場景節點數——一次就能分辨「回合累積」還是「峰值太高」。
2. 先做第 2、5 項（改動小、確定），再看量測決定第 1 項。

## 沒涵蓋

單挑畫面（`DuelStage` 等）只粗查；音效只看呼叫端（4 個 `AudioSource`）；引擎內部行為沒查。
