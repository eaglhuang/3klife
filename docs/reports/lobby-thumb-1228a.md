# 大廳拇指區（lobby-thumb-1228a.patch，底 pkg/1228-a3 08e92593e）

## 改了什麼
- 底欄由左到右：商城、培育、任務、武將、出征（直拿、橫拿同序）。
- 直拿：「推進一季」靠右、「出去逛逛」靠左（含上鎖「打贏首戰開放」狀態，同一顆鈕）。
- 橫拿：兩顆大鈕不動（推進一季本來就在右下，逛逛在其上方）。
- 白瓷材質、任務紅點、出征主鈕樣式都是跟著節點走，沒改。

## 全庫指到底欄或兩顆大鈕的地方
| 位置 | 怎麼指 | 要不要改 |
|---|---|---|
| lobby-hall-screen.json／.layout.json／.layout.portrait.json | 子節點順序＝畫面順序 | 已改 |
| LobbyHallScreenBinder.ts LOBBY_HALL_DOCK_IDS | 清單順序 | 已改 |
| NurtureHubPage.ts 底欄 | 依清單索引排位置 | 隨清單自動改 |
| LifeStreetEntry.ts | Widget 左右邊距（座標） | 直拿已改左 20 |
| LobbyHallScreenBinder（點擊、尺寸、紅點、getDockButtonCenterX 子選單置中） | 用 id | 不用 |
| LobbyMaterialSkin.ts、OnboardingTargetResolver.ts、LobbyScene.ts 出征提示 | 用 id | 不用 |
| LobbyEntryLayout.ts／LobbyOverlayRules.ts 的矩形 | 橫拿座標；直拿榮譽牆避讓用同一組矩形 | 沒改，見下 |
| MindRequestPanel 信箱入口 | 右下錨點 | 沒改；直拿在大鈕上一排 |
| tools_node/playtest-*.js | 用 id | 不用 |
| tests/LobbyHallLayout、OnboardingTargetResolver | 用 id；新增順序檢查 | 已加 |

## 沒驗
- 沒在遊戲引擎或手機上看過任何畫面。
- LobbyEntryLayout 的直拿避讓矩形沿用橫拿常數，本來就不是照直拿鈕算的；沒動。
