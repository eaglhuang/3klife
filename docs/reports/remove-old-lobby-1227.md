# 刪舊大廳（1227-b）

## 功能對照
| 舊大廳上的東西 | 現在在哪 |
|---|---|
| 出征編組／出戰／訓練（底部三鈕） | 原本就被藏起來；新大廳底欄分類 |
| 武將／戰鬥／商城／招募／支援卡／水攻（導覽列） | 原本就被藏起來；新大廳底欄分類與城池子選單 |
| 世家總覽入口 | 新大廳 clan 面板、☰ 道場總覽 |
| 待處置俘虜縮圖（頭像＋人數） | **沒有對應的縮圖**；☰ 監獄有紅點。舊縮圖原本就被新大廳蓋住 |
| 主將立繪（點了會說話） | **沒有立繪**；新大廳只有名牌。原本也被新大廳蓋住 |
| 頂列金、玉 | 新大廳頂列 |
| 世家巡檢／今日總覽等固定文字 | 不保留 |

## 另外改的
- 掛面板期間大廳整個不顯示並擋住點擊（黑底＋進度條百分比），大廳開好才亮出；45 秒沒好或載入失敗，停在載入頁並出現「重新載入」鈕，不露半成品。開場故事（新玩家）不蓋。
- 「準備中：已完成 N 項」改成百分比。
- 大廳地圖改讀 `lobby_hall_map_preview_lite`（圖在 art/lite-lobby-1227，**不在本補丁**，要一起疊；沒疊到時地圖格是空的，其餘照常）。
- LoadingScene 預覽改到新大廳，順手刪掉只有舊大廳用的預覽程式，縮短中文註解。

## 沒做／保留
- `guan_yu_portrait` 保留：戰鬥 HUD、招募畫面、依 id 載立繪仍在用；縮小版關羽這次沒接。
- 主翻譯檔裡 `auto.lobby-main-screen.*` 的舊鍵沒動。
- 空節點 `LobbyMainHost` 保留，當季節 HUD、城池底欄的開關。

## 量測（靜態估算，不是實機量）
進大廳少抓：舊大廳 5 個 JSON（146 KB）＋它引用的 guan_yu 立繪（2.1 MB）等圖；地圖 1.32 MB→0.46 MB。秒數沒量（雲端沒有 Cocos）。

## 刪掉的檔

- assets/resources/sprites/ui_bg/lobby_hall_map_preview.png
- assets/resources/sprites/ui_bg/lobby_hall_map_preview.png.meta
- assets/resources/ui-spec/content/lobby-main-states-v1.json
- assets/resources/ui-spec/content/lobby-main-states-v1.json.meta
- assets/resources/ui-spec/contracts/lobby-main-content.schema.json
- assets/resources/ui-spec/contracts/lobby-main-content.schema.json.meta
- assets/resources/ui-spec/layouts/lobby-main-main.json
- assets/resources/ui-spec/layouts/lobby-main-main.json.meta
- assets/resources/ui-spec/layouts/lobby-main-screen.json
- assets/resources/ui-spec/layouts/lobby-main-screen.json.meta
- assets/resources/ui-spec/layouts/lobby-main-screen.layout.json
- assets/resources/ui-spec/layouts/lobby-main-screen.layout.json.meta
- assets/resources/ui-spec/layouts/lobby-main-screen.layout.portrait.json
- assets/resources/ui-spec/layouts/lobby-main-screen.layout.portrait.json.meta
- assets/resources/ui-spec/screens/lobby-main-screen.interaction.json
- assets/resources/ui-spec/screens/lobby-main-screen.interaction.json.meta
- assets/resources/ui-spec/screens/lobby-main-screen.json
- assets/resources/ui-spec/screens/lobby-main-screen.json.meta
- assets/resources/ui-spec/screens/lobby-main-screen.local-tokens.json
- assets/resources/ui-spec/screens/lobby-main-screen.local-tokens.json.meta
- assets/resources/ui-spec/screens/lobby-main-screen.runtime-version.json
- assets/resources/ui-spec/screens/lobby-main-screen.runtime-version.json.meta
- assets/resources/ui-spec/skins/lobby-main-default.json
- assets/resources/ui-spec/skins/lobby-main-default.json.meta
- assets/resources/ui-spec/skins/lobby-main-screen.skin.json
- assets/resources/ui-spec/skins/lobby-main-screen.skin.json.meta
- assets/scripts/ui/core/LobbyLeadPresentation.ts
- assets/scripts/ui/core/LobbyLeadPresentation.ts.meta
- assets/scripts/ui/core/PendingPrisonerBadge.ts
- assets/scripts/ui/core/PendingPrisonerBadge.ts.meta
- tests/LobbyLeadFrameGuard.test.ts
- tests/LobbyPortraitContract.test.ts
- tests/lobby-navigation.test.cjs
- ui-spec-evidence/layouts/lobby-main-screen.layout.bake-manifest.json
- ui-spec-evidence/screens/lobby-main-screen.bundle-suggestion.json
- ui-spec-evidence/screens/lobby-main-screen.final-capture-protocol.json
- ui-spec-evidence/screens/lobby-main-screen.fragment-routes.json
- ui-spec-evidence/screens/lobby-main-screen.logic-inventory.json
- ui-spec-evidence/screens/lobby-main-screen.motion.json
- ui-spec-evidence/screens/lobby-main-screen.performance.json
- ui-spec-evidence/screens/lobby-main-screen.preload.json
- ui-spec-evidence/screens/lobby-main-screen.r-guard.json
- ui-spec-evidence/screens/lobby-main-screen.readiness.json
- ui-spec-evidence/screens/lobby-main-screen.screen.json
- ui-spec-evidence/screens/lobby-main-screen.visual-review.json
