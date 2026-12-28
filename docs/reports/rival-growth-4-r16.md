# 成長吃城數、霸主傾向預設空白、大地圖交給大地圖組

`rival-growth-4-city-growth-r16.patch`，疊在 rival-growth-1～3 之上。

## 改了什麼
1. 各家每季兵、糧隨城數成長（`growth`：每城兵 400、糧 300，占城 65% 停）。
2. 原本指定魏／袁紹／董卓改成 `tendency.candidates: []`（**預設空白**）。
3. 退回 `WorldMapPanel.ts`、`WorldMapEntry.ts` 的改動（大地圖歸天下大地圖組）。

## 20 種子占比（玩家不出征，最強諸侯占城中位 %）
| 設定 | 第3年 | 第5年 | 第8年 | 第10年 | 第5～8年過半 |
|---|---|---|---|---|---|
| 城數成長 0 | 11 | 15 | 18 | 19 | 0／20 |
| 每城 400（預設） | 15 | 16 | 18 | 20 | 0／20 |
| 每城 1500 | 13 | 15 | 16 | 20 | 0／20 |
| 每城 6000 | 12 | 13 | 20 | 23 | 0／20 |
| 平方項 500／2000 | 13 | 16／13 | 19／13 | 21／14 | 0／20 |
| 每城 400＋固定曹操 | 21 | 48 | 67 | 66 | **20／20** |
| 每城 400＋三家隨機 | 19 | 46 | 64 | 66 | 13／20 |
| 不吃城數＋三家隨機 | 22 | 47 | 66 | 63 | 15／20 |

**結論：單靠城數成長出不了過半霸主。預設（空白）下，使用者要的「有人坐大」不會發生，需要裁傾向。**

## 請裁（改一行資料即可）
- 固定曹操：`"candidates": ["wei"]`。最穩（20／20）。
- 隨機一家：`["wei","yuan","dongzhuo"]`，`pick: "seed"`。
- 看開局兵力：同上名單加 `pick: "troops"`。開局兵力是固定表，實際上就是曹操。

## 大地圖接線說明（請大地圖組接；行號是本包套完後的檔）
資料：`services().session.peekPlayerSieges()`、`peekCitiesLost()`（沒開旗標都是空陣列）。
文字與狀態：`core/systems/SiegeText.ts` 的 `siegeMapView(sieges, lost, tr)` → `{ state, title, cardLines }`，`tr=(key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)`。
- `ui/world/WorldMapEntry.ts:147`（開圖時 `_pushRecentEvents()` 之後；189、196 行重推時一併呼叫）：算出 view 傳給面板。
- `ui/world/WorldMapPanel.ts:352、1467`（標題）：`view.title || tr('world.map.title', …)`。
- `ui/world/WorldMapPanel.ts:1417`（城卡頁 `lines`）與 `:1447`（小卡 `lines`）：最前面加 `view.cardLines[city.id] ?? []`。

## 只列不改
「出征輸了敵方反而少 10% 兵」：`assets/scripts/core/systems/RivalNations.ts:415`（`nation.troops * (win ? 0.3 : 0.1)`）。

## 測試
12 個相關套件綠、型別 TS2304/2552 = 0；開關全關 60 局 2400 季雜湊與前版相同；全開 2400 季 0 錯 0 重置（預設空白下丟城 21 次）。全套與實看沒做。
