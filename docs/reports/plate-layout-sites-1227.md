# 材質底板 x Layout 盤點（靜態閱讀，未跑引擎）

底：1227-b = wt-a 6e08c3aaa；1228-a = wt-b 04cf047988。路徑省略 `assets/scripts/ui/`，行號取自 1227-b（1228-a 僅新增列取 1228-a，其餘可能位移）。
MaterialPlate.ts、UIPreviewLayoutBuilder.ts 兩底相同。

## 機制

1. `_strip`（components/MaterialPlate.ts:170-177）只在目標節點自己的 Layout `enabled` 時 `updateLayout()` 後關掉，而且要等 `PremiumKit.load()`（非 board 還要 `materialFrame`）之後、底板加入之前。關掉後加底板，引擎不會自動重排。重複 refresh 時因已 disabled 而跳過。
2. **引擎以外另有一條自家排版**：`core/UIPreviewLayoutBuilder.ts` 的 `_alignContainer`。`justifyContent` 非 start 的容器建版後被「凍結」（enabled=false），但容器 SIZE_CHANGED 時（:235-248）仍重排。`_isFlowLayoutChild`（:251-255）只排除 `skinLayer_`，所以 `MaterialPlate`／`MaterialBoard`／`*_PlateRow`／`ResourceIcon` 全被算成一格。這條路 `_strip` 擋不到。
3. 推定（沒有引擎原始碼可驗）：引擎 `updateLayout()` 不看 enabled；無參數版只在 layout dirty 時動作（例如改了 padding），`updateLayout(true)` 一定動作。

## 清單（高風險在前）

「高」指機制在程式上成立；都需要「底板已在之後，容器尺寸再變」才觸發（視窗縮放、橫屏尺寸重算）。沒有實機重現，也不確定實拍那顆鈕是哪一顆。

| 檔:行 | 頁面 | 目標節點 | Layout 從哪來 | 之後誰重排 | 風險 | 哪個底有 |
|---|---|---|---|---|---|---|
| core/LobbyMaterialSkin.ts:61 | 大廳 | `lobby-hall-screen.back`（div_16，推進一季），kind main | 版面 JSON 三份：horizontal、align/justify center → 凍結 | SIZE_CHANGED → `_alignContainer`。橫屏 `_applyLandscapeText` 會改 div_16 尺寸（core/LobbyHallScreenBinder.ts:299；系統表 core/systems/HallLandscapeChrome.ts）。`mountPortraitIcons`（Binder:479）也會先套皮 | 高（底板算一格，字被推出鈕外，與回報症狀同型） | 兩底 |
| core/LobbyMaterialSkin.ts:67 | 大廳頂列 | 資源 chip：div_12／silver_chip／div_13／14／15，kind bare | JSON：horizontal、justify center → 凍結；`padChip`（:142）再關一次 | 橫屏把 150x52 改 196x60（首次多半早於底板加入；之後視窗再變才中）。重排會蓋掉 padChip 的手排位置，MaterialBoard 與 ResourceIcon 都算格 | 高 | 兩底 |
| core/LobbyMaterialSkin.ts:64（PlateRow.ts:119-133） | 大廳頂列（橫屏） | `resource-row` 的兄弟底板 `LobbyHallScreen_div_11_PlateRow`，插在 **div_3** 底下 | 父節點 div_3：JSON horizontal、space-between → 凍結（直屏版 div_3 無 Layout） | div_3 尺寸變動 → 底板佔一格，頂列各區塊位移。PlateRow 自己的 setPosition 之後可能又拉回底板，但其他區塊不會拉回 | 高 | 兩底 |
| core/LobbyMaterialSkin.ts:63 | 大廳頂列 | div_4（官銜名牌）、div_8（`hall-title`），kind info | JSON：div_4 horizontal（start）、div_8 vertical；不凍結，靠 `_strip` 關 | 矮橫屏改 div_8 `paddingTop`（Binder:315-329）後 `updateLayout()`；首次在底板前，之後同值不 dirty。直屏另由 core/LobbyPortraitHud.ts:157 先關 div_8 | 中（時序） | 兩底 |
| components/MaterialPlate.ts:175 | 所有目標自帶 Layout 者 | 任意 | `_strip` 內的 `updateLayout()` | 引擎版不排除 `skinLayer_`／背景子節點，關 Layout 前那一次可能把裝飾子節點算格（同型問題；上列節點是否有 skinLayer 子節點未逐一驗） | 中 | 兩底 |
| core/UIPreviewBuilder.ts:1052-1060（呼叫端 core/CompositePanel.ts:293、components/UIScreenPreviewHost.ts:164,728） | UCUF 版面頁 | 建版子樹內的所有 Layout | `updateLayout(true)` 全樹強排，disabled 也排（推定） | 只有對「已套過底板」的子樹重跑才中；看起來是建新子樹時呼叫 | 中（未證實有重跑） | 兩底 |
| components/GeneralListComposite.ts:1023-1041 | 武將列表（退役工具列） | 背景容器 `RetirementButtonBacks` 插進 `controls`；其下 back 掛 sub 底板 | `controls` 程式 addComponent(Layout)（:964），排位前 disabled（:1020） | 目前沒看到對 controls 的 updateLayout；一旦有人強排，Backs 容器會算一格 | 低（同型隱患） | 兩底 |
| components/GeneralListComposite.ts:778,781 | 武將列表表頭 | `SortButtonBacks/SortBg*` | 父 `SortButtonBacks` 有 Layout，`updateLayout(true)`（:684） | SortBg 本身就是格子，底板是它的子節點，不多佔格 | 低 | 兩底 |

## 已查、低風險（目標無 Layout，父層 Layout 不受子底板影響）

| 檔:行 | 頁面 | 目標 | 依據 | 底 |
|---|---|---|---|---|
| core/LobbyMaterialSkin.ts:54,60 | 大廳底欄 | dock-* 五鈕；dock 的 PlateRow 插在 `LobbyHallScreen_body` | 鈕與 body 皆無 layout；nav_1 不多子節點 | 兩底 |
| core/LobbyMaterialSkin.ts:73,74 | 大廳直屏側鈕 | Medal／Tag | 程式建節點 | 兩底 |
| core/LobbyMaterialSkin.ts:92,93（scenes/LobbyScene.ts:3295） | 城務子選單 | SubMenu、BtnSub0-6 | JSON 無 layout | 兩底 |
| core/LobbyMaterialSkin.ts:99,110 | 元年目標 | Year1GoalsCard、BtnY1Next | JSON 無 layout | 兩底 |
| core/LobbyPortraitMenu.ts:92；scenes/lobby/LobbyMoreButton.ts:63 | 大廳更多鈕 | root | 程式建節點 | 兩底 |
| core/BattlePopupMaterialSkin.ts:13（LobbyScene:2186,8333,8385,8656） | 快速出征／偵察／俘虜處置 | 卡片與按鈕 | JSON 目標與卡片父節點皆無 layout | 兩底 |
| scenes/LobbyScene.ts:8163 | 求親小窗 | mpCard、五鈕 | JSON 無 layout | 兩底 |
| core/OnboardingCardSkin.ts:63,64 | 新手引導 | TutorialCard、按鈕 | JSON 無 layout | 兩底 |
| core/PremiumSortieSkin.ts:443（及 dressPremiumPlate） | 出征設定 | sortie 各鈕 | JSON 無 layout | 兩底 |
| components/PremiumPlaque.ts:90；SortieSheets.ts:139,140；SortieDeckSheet.ts:80 | 出征 | plaque／鈕 | 程式建節點 | 兩底 |
| components/GeneralListComposite.ts:474,526,1041 | 武將列表 | BtnBack、CardPlate、Back | 無 layout | 兩底 |
| components/YearReportPage.ts:126,150；season-wrap/SeasonWrapPage.ts:68,100 | 年報／季末 | cell、鈕、板 | 程式建節點 | 兩底 |
| components/LordInteractionPanel.ts:72,78；SkillExplainCard.ts:225；TodayThreeTasksCard.ts:251；ToastMessage.ts:226 | 主公互動／技能說明／今日三事／Toast | panel、分頁、列、ToastRoot | 未見 Layout | 兩底 |
| core/DetailSubWindow.ts:99-101；core/RewardScreen.ts:309 | 詳情子窗／領獎 | panel、標題、關閉、板 | 程式建節點 | 兩底 |
| components/BattlePhoneHud.ts:796；BattlePhoneStatusPanel.ts:157；battle/views/DuelStage.ts:286（assets/scripts 下） | 戰鬥 | Back／Back2、格子、box | 程式建節點 | 兩底 |
| components/lineage/LineageTreePageView.ts:72（呼叫端 :121、LineagePagesView.ts:174,264,410,503） | 世家 | 節點、卡、sheet | 世家檔未 import Layout | 兩底 |
| coreux/UxPainter.ts:202,788；coreux/MoreMenuPage.ts:45；life/cocos/LifeStreetStory.ts:135 | UxPage 各頁 | painter 子節點 | 程式建節點 | 兩底 |
| kit/UiPopup.ts:82,179；UiButton.ts:96；UiTenPull.ts:149,151,267,299；UiSpeech.ts:108,132；UiStatus.ts:88；UiSceneHub.ts:307,351,388 | 共用元件 | 各板／鈕 | kit 不掛 Layout（UiTalkDialog 只關）。若放進有凍結 Layout 的版面節點，父層不受影響（底板是其子節點） | 兩底 |
| loading/LoadingHeroPage.ts:121；general-detail/TallySlotPanel.ts:69,99；world/WorldMapPanel.ts:906 | 載入／虎符／天下圖 | panel、空槽、鈕 | 程式建節點 | 兩底 |
| life/cocos/：LifeStreetEntry:276、LifeStreetEncounter:157、LifeDuo100Player:99、LifeListingBoardPanel:70、LifeFestivalGame:122、LifeProtoScene:2542,2586,2706,2707,4253,4259、LifeRadialMenuHost:108、LifeCityMapPanel:585 | 人生模式 | 鈕／卡 | 未見 Layout | 兩底 |
| components/BattlePhoneHud.ts:548（TextShade） | 戰鬥大招字牌 | plate | 程式建節點 | 僅 1228-a |
| components/NurtureHubPage.ts；coreux/LineageComparePopup.ts；coreux/SupportExchangePage.ts；kit/UiSceneHub.ts（新增 node／tab） | 培育中心／世家比較／支援交換／hub | 各板 | 檔內無 Layout | 僅 1228-a |

「未見 Layout／程式建節點」是依檔案沒有掛 Layout 判斷，未逐節點追父鏈到根。

## 建議的單一修法位置（未改碼）

`assets/scripts/ui/core/UIPreviewLayoutBuilder.ts:251-255` 的 `_isFlowLayoutChild`：除 `skinLayer_` 外，也排除 `MaterialPlate`、`MaterialBoard`、`*_PlateRow`、`*_CssShadow`、`ResourceIcon`（最好抽成 `isDecorChild()`，core/UIPreviewBuilder.ts:738,1128 的量測也共用）。這一處蓋住三個高風險列。

限制：它管不到引擎自己的 Layout（`_strip` 的 updateLayout、`updateLayout(true)`）。Cocos 3.8 沒有內建「忽略排版」旗標（推定）。若實機證實引擎路徑也擠字，再讓目標節點的 Layout 在 `attach` 當下就排完並移除，或把底板改成不在該節點底下。

建議實機驗證：大廳橫屏，套皮後縮放視窗，看 back、資源 chip、頂列位置。
