# 藏著舊節點清理（wt-l，基準 cb0b319058）

依據為靜態搜尋（名稱／id 字串、screens 直版覆寫、tests、tools_node）與單元測試；沒有跑引擎看畫面。

## 已刪除
| 檔 : 節點 | 理由與查證 | 一併清掉的程式／資料 |
|---|---|---|
| scenes/LoginScene.scene : Button、TitleLabel、SubtitleLabel | Button 無 click event、兩條路徑都藏；兩個 Label 只在載入失敗時露出、無互動。BtnStart（文字「開始遊戲」、handler onClickStart）保留為最小備援 | LoginScene.ts 的 LEGACY_TITLE_NODES／_hideNamed 改為單一 FALLBACK_TITLE_NODE |
| scenes/LobbyScene.scene : GeneralListPanel 與 GeneralDetailComposite 的全部靜態子節點（父節點保留） | 第一次 show 前父節點停用，mount 時即 destroy；元件沒有 @property 指向子節點；隨子節點移除兩個舊 click event | 無（_clearLegacySceneChildren 保留，重掛仍用） |
| title-screen(.layout).json : TitleScreen_span_2／5／7 | active:false，程式／直版覆寫無人開 | 無（skin 槽與翻譯 key 留著） |
| gacha-ds3(.layout).json : GachaDs3_div_24（含 div_25、PoolNameStripValue） | active:false，無人打開；但 API 文字仍寫入 PoolNameStripValue | GACHA_NODES.poolNameStrip、GachaApiTexts 兩處 |
| action-command-main.json : UltimatePopup | 空容器、無任何程式讀取（奧義選單是 UltimateSelectPopup） | interactions 說明文字 |
| deploy-panel-main.json : InfoRow（含 CostLabel、HintLabel） | 掛載後固定 false | DeployComposite 的 infoRow／costLabel／hintLabel／updateSelectionLabels；content schema 的 currentDp、selectedLane |
| UnitRenderer.ts : 3D 方塊 Body／Accent（小兵與主將） | 建立即藏或每次刷新藏，無設 true | 材質綁定／配色／釋放、死亡消融、後備白邊閃光、hitRimFlashMs |
| build-templates/web-desktop/boot-bg.jpg（總PM 已裁） | index.ejs／style.css 已改鋪純色 #0d0a06，程式、場景、tools_node 無引用；release-web-build.js 的 WEB_FILES 不含它 | docs/web-release-build.md 驗檢清單移除該檔名（docs/agent-briefs/tasks/PROG/PROG-2-2240.md 是歷史任務書，未改） |

### 舊測試移除的斷言
- tests/ucuf/architectureGovernance.test.ts：`assert.contains(content, '"component": "GeneralDetailComposite"')`（只驗已刪舊 BtnClose 的 click event）；測試名同步改。
- tests/NewcomerUiRegression.test.ts：`assert.contains(fallback, "_hideNamed(this.node, 'Button')")`（Button 已不存在）。另兩條跟著改名（LEGACY 常數與函式），條件強度不變。
- tests/GachaPoolSwitcher.test.ts：fromSource 清單移掉 poolNameStrip（非斷言）。
- tests/TitleScreenLayout.test.ts（兩個版面各一）：「生存版三段文字存在且 active=false」改為「版面裡沒有這三段文字」；傳承版應顯示的斷言不變。

守門測試：tests/HiddenNodesRemoved.test.ts。

## 只列不刪
- battle-hud 全部（div_5、StageSubtitleLabel、div_10/11/13、aside_1/2、舊操作列 div_122／div_142／button_1 與其 binder）、battle-hud-main。
- 舊修業畫面 sessionHost／AcademySession／Academy*。
- 大廳世家卡 div_67。
- lobby-hall-screen*：npc-sample-1..5、sunrays、直版藏著的 div_9／silver_chip／任務牆等。
- UltCutinOverlay、主翻譯檔、存檔欄位、RuleVersion、戰鬥規則。

## 保留待確認
- general-detail-screen 舊頁與收藏／鎖定／比較／分享鈕：是 `?ui=legacy` 仍可進的完整畫面，上面掛著功能，刪除等於拿掉一個路由，需裁定。
- 新人物頁底下的 DS3 舊頁（裝備仍借用）、CharacterDs3Host、LobbyMainHost。
- support-card-main LockOverlay、character-ds3 div_5（整組是否淘汰）。
- BattleScene gridDebugLabel（除錯用）。
- skin 內已無節點使用的槽位（title-screen、gacha-ds3、deploy-panel）未清；若由 HTML 原稿重轉版面，gacha-ds3／title-screen 的節點會再長回來（守門測試會擋下），原稿未改。
- BattleShaderWarmup 對 unit-base 的預熱在方塊移除後可能已無用途，未動。
