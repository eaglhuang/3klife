# 物件池與貼圖借還盤查（大廳、大街、學府、領獎／轉蛋）

只讀碼，沒改、沒跑、沒實機量。底 `cloud/stack-1228-b` 38041ad09。戰場不在範圍。路徑省略 `assets/scripts/`。貼圖＝寬×高×4。

## 結論

- 這幾類畫面**沒有任何一處**走 `services().pool` 或 `services().floatText`。
- 節點最後都有 destroy 或隨父節點銷毀，問題是反覆建了又拆，不是留著不放。
- 貼圖有幾處借了沒還，大廳底圖最大。

## 現有池能不能直接用

| 池 | 限制 |
|---|---|
| `core/systems/PoolSystem.ts` | 只吃 Prefab／模板；`acquire` 不設回 active；`release` 不停 tween；只能整池清；目前只有戰場登記 |
| `core/systems/FloatTextSystem.ts` | 只有戰場 `setup` 過，其他頁呼叫直接 return |
| `shared/presentation/anim/QActorPool.ts` | 泛型、不依賴引擎，**最適合程式建的節點**（大街 Q 頭已在用） |
| `ui/core/UINodePool.ts` | 版面片段用，每桶最多 3 |
| `CeremonyRibbonPool`、`VictoryConfettiPool` | 彩帶專用，已正確重用 |

## 先做的前置

1. 以 `QActorPool<Node>` 包一個畫面用的節點池：用工廠登記；取出時設 active 並重置縮放／透明度／角度；歸還時停 tween、解除觸控事件（泡泡有掛 TOUCH，不解會疊監聽）；可按頁清。掛在角色節點下的東西要在角色銷毀前先歸還。
2. `FloatTextSystem` 加一個不需要鏡頭的 `showLocal(parent, x, y, 樣式)`。

## A. 反覆建節點（派工清單）

| # | 嚴重度 | 檔案:行 | 每次節點 | 頻率 | 離頁清 | 接哪裡 |
|---|---|---|---|---|---|---|
| A1 | 高 | `ui/life/cocos/LifeHeadBubble.ts:95,170,177` | 2～3 | 大街閒聊、招呼常態 | 隨角色銷毀 | 泡泡池（一次修好所有呼叫端） |
| A2 | 高 | `ui/life/cocos/LifeStoryHost.ts:1269-1275,749,796-798,1094,1218` | 1～3 | 每場小劇場多次 | 有 | 泡泡池＋`showLocal` |
| A3 | 高 | `ui/life/work/TeaMiniGameView.ts:396-419`、`HerbMiniGameView.ts:374-396`、`WorkMiniGame.ts:415-437` | 1～2 | 小遊戲每次判定，最密 | 有 | 三份飄字合一並池化 |
| A4 | 中高 | `ui/life/cocos/LifeVenueFigureLayer.ts:692-709` | 2 | 店內閒聊循環 | 有 | 泡泡池 |
| A5 | 中 | `LifeVenueFigureLayer.ts:441-481` | 約 6～10 | 每次雙人演出 | 有 | 桌、碗、劍分 key 入池 |
| A6 | 中 | `LifeStreetSocialHost.ts:252-255` | 2 | 社交事件 | 有 | 泡泡池 |
| A7 | 中 | `LifeMiniPlayer.ts:165-167` | 每人 2、每拍重建 | 互動演出 | 有 | 泡泡池 |
| A8 | 中 | `LifeDailyActIcons.ts:15,37,44` | 1～2 | 換日常動作 | 有 | 表情節點入池 |
| A9 | 中 | `ui/components/HallStageCrowd.ts:298,638` | 在場人數×1 | 大廳集體反應 | 有 | 飄字池 |
| A10 | 中 | `ui/components/HallMissionReportStack.ts:227-246` | 星星 10 | 大成功卡 | 有 | 星星池 |
| A11 | 中 | `ui/core/RewardScreen.ts:479` | 每列 1 | 每次領獎 | 有 | 停用重用 |
| A12 | 中低 | `ui/core/GachaFlowCoordinator.ts:587-591,657` | 整套十連版面 | 每次再抽 | 有 | 保留版面只換資料 |
| A13 | 中低 | `HallStageCrowd.ts:341` | 每位最多 3 | 進退場 | 有 | 小人節點池 |
| A14～A16 | 低 | `GachaTenPortraitFx.ts:120`、`LifeSkillPlayView.ts:214-228`、`LifeDuo100Player.ts:96,133` | 1～3 | 偶發／每句 | 有 | 常駐切 active、只換圖、泡泡池 |

不用改：`AvatarTalkBubble`、`FunStageView`、`LifeStreetCivilianLayer` 泡泡、`LifeCommandMarker`、兩個彩帶池。

## B. 貼圖借了沒還（派工清單）

| # | 嚴重度 | 檔案:行 | 大小 | 修法 |
|---|---|---|---|---|
| B1 | 高 | `ui/core/LobbyHallThemeNodeView.ts:22-24`（`LobbyBackdrop.ts:82,93` 使用） | 橫式 10.8MB、直式 7.9MB；四季輪完橫式最多約 43MB | `LobbyBackdrop` 改走自己的持有者／`BigImageCache`，換圖還上一張、銷毀時釋放；`:100` 的 `clone()` 舊份也要 destroy |
| B1a | 高（**推測**，需實機） | 同上 | — | 這條沒 addRef 卻可能和另一持有者共用同一資產，對方歸零會放掉仍在顯示的圖；兩邊走同一快取 |
| B2 | 低（可能刻意） | 同檔 `:26-32` | 1 張 | 模組層持有者離開大廳不放；要歸零就在大廳 onDestroy 釋放 |
| B3 | 中 | `ui/life/cocos/LifeProfilePage.ts:336` | 最大 8.6MB，看幾人累積幾張 | 比照 `LifeUiKit.ts:28` 的 `holdFrame` |
| B4 | 中 | 同檔 `:316,532` | 未量 | `holdTexture` |
| B5 | 中 | `LifeFindPage.ts:319` | 4.6～4.9MB | `holdFrame` |
| B6 | 中 | `HallStageCrowd.ts:655`（tag `lobby-hall-crowd` 沒人 `releaseByTag`） | 每位一張 | `clear()` 後 `releaseByTag` |
| B7 | 低中 | `RewardScreen.ts:410` | 未量 | 加 tag、destroy 時還 |
| B8～B10 | 低 | `LifeStoryHost.ts:718`、`LifeDailyActIcons.ts:19`、`LifeProtoScene.ts:1429` | 後者每張 1MB | `holdTexture`／`holdFrame` |

注意：不要用 `resources.release`，會把別人正在用的圖一起銷毀（`LifeUiKit.ts:33`）。

## 建議派工順序

B1（含 B1a 實機確認）→ 前置節點池 → A1（連 A6、A7）→ A3 → A2、A4 → B3～B6 → 其餘。

## C. 學府補讀（底 `cloud/stack-1228-b` 48fb73563）

整檔讀：AcademyMobileFx、AcademyMobileLessonScene、AcademyFestivalPage、AcademyRivalPage、AcademyFestivalReward、AcademyResonanceReward、AcademyGoddessPrayerFxAdapter。其餘 Academy 檔（合計約 2.8 萬行）只做關鍵字掃描、讀可疑段落，**沒有逐行讀完**。

### C-A 反覆建節點

| # | 嚴重度 | 檔案:行 | 每次節點 | 頻率 | 接法 |
|---|---|---|---|---|---|
| C1 | 高 | `ui/coreux/AcademyMobileLessonScene.ts:236-611`（銷毀 `:751-761`） | 整個上課蓋層，推測約 100～180 | 每次修習 | 場景保留重用；退一步只把角色 rig 與數字池化 |
| C2 | 高 | `AcademyMobileFx.ts:206-281`（LessonActRig） | 每角色約 7～15 | 手機版每次上課 | `QActorPool`；重用前 `g.clear()` |
| C3 | 中 | `AcademyBurstScene.ts:311-400`（銷毀 `:707`） | 推測約 30～45 | 有彩圈教官那次 | 場景保留重用或大頭、數字進池 |
| C4 | 中 | `AcademyMobileFx.ts:109-131,133-169` | 1～2（含一個新 UxPainter） | 結算、休息、錨點改變 | `QActorPool`；歸還停 tween、復位、`painter.clear()` |
| C5 | 中低 | `AcademySessionPage.ts:230-245`（清除 `:170-173`） | 1～5 | 非手機版每次修習 | `QActorPool` |
| C6 | 低（推測沒掛上） | `ui/core/AcademyAchievementChildPanel.ts:88-100` | 每列 1 | 重畫 | `removeAllChildren` 沒 destroy，**舊節點留在記憶體**；改 `destroyAllChildren` |

不用改：`AcademyTrainFxLayer`、教官格、`AcademyGoddessPrayerFx` 是固定節點重用。

### C-B 貼圖借了沒還

| # | 嚴重度 | 位置 | 大小 | 修法 |
|---|---|---|---|---|
| C7 | 中高 | 圖還沒載完就離開：`AcademyMobileLessonScene.ts:250-262`、`AcademyBurstScene.ts:312-318`，根因在 `core/systems/ResourceManager.ts:434-453` | 場景圖最大約 3.5MB | 載完時若該 tag 的借用已撤銷就直接放掉（一次修好所有呼叫端） |
| C8 | 中 | `UxPage.ts:19-30` 被直接 `destroy` 時不呼叫 `painter.clear()`（`AcademyEnrollPage.ts:57`、`FormationPage.ts:54`、`ProgressReviewPage.ts:26`、`ReplacePage.ts:24`） | 依頁面 | `UxPage` 加 `NODE_DESTROYED` 時 `clear()`（需實測銷毀順序） |
| C9 | 中 | `LobbyScene.ts:2630`→`AcademyStageHost.ts:60-75` 載圖沒 tag | 半身像每張最大 2.2MB，上限粗估 79MB | 給 tag、`onDestroy` 時 `releaseByTag` |
| C10 | 低 | `UxPainter.ts:502` 圖示沒 tag | 上限約 4.5MB | 加 tag 或視為常駐 |

建議順序：C7、C8 → C1、C2 → 其餘。

## 沒涵蓋

學府多數檔案沒逐行讀（見上）；非 Academy 檔名的血脈／培育畫面沒查；`GeneralAvatarLoader` 快取是不是刻意常駐沒判定。
