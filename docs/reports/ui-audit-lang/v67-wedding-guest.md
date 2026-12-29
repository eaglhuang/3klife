# v67 婚禮賓客開關 LIFE_NEW_WEDDING_GUEST：只讀查證

底：cloud/v66-r59 = c1282c30。只讀，未改程式、未跑遊戲。
查詢方式：`git log c1282c30 -S 'LIFE_NEW_WEDDING_GUEST' -- assets/scripts/ui/life/cocos/LifeProtoScene.ts`（單一檔路徑，無全歷史掃描）。

## 1. 哪個提交加的、為何關著

- 提交：`d07f168715aa4546014518d46d51eb732055b6a3`（Eagl Huang，2026-12-29 07:35 +0800）
- 提交說明：`feat: the hall offers a city upgrade as soon as it is ready (preview)`。說明本身與這個旗標無關，旗標是在這個提交裡一併加入的。
- 只見一次加入（-S 只回一個提交），沒有後續修改紀錄。
- 關著的原因（註解原文，LifeProtoScene.ts:18–20）：
  - `/** 新版「走過去聊」換掉現有聊天入口（預設關，PM 12/17） */`
  - `/** 新版「賓客互動」小窗接在喜酒入口前（預設關，PM 12/17） */`
  - `const LIFE_NEW_WEDDING_GUEST = false;`
  - 註解註明「預設關，PM 12/17」，即 PM 在 12/17 裁示預設關。第一段註解原本描述的是「走過去聊」，位置與第二段相鄰，疑似是註解錯位，未確認。

## 2. 旗標使用點

- LifeProtoScene.ts:492（宣告）
- LifeProtoScene.ts:3617：喜酒結果後 `if (joined && LIFE_NEW_WEDDING_GUEST) this.openWeddingGuest(...)`，否則直接 `showResult()`。
- 旗標為 false 時，`openWeddingGuest`（LifeProtoScene.ts:3626）不會被呼叫，玩家看不到賓客小窗。

## 3. 打開還缺什麼（逐項）

| 項目 | 狀態 | 檔:行 |
|---|---|---|
| 畫面（賓客小窗版面） | 已有 | `ui/coreux/WeddingGuestLayout.ts`（`weddingGuestWindow`、`weddingGuestActions`，LifeProtoScene.ts:348 匯入） |
| Q 版頭像素材 | 已有（4 張 png） | `assets/resources/life/wedding/guest_qheads/*.png`；常數 LifeProtoScene.ts:517 |
| 文字（i18n） | 鍵已存在於四種語言 | `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json` 含 `life.wedding_guest.*`；未逐鍵核對是否齊全 |
| 喜酒台詞 | 已有 | `assets/resources/data/antigravity-1217/wedding-lines.json`；LifeProtoScene.ts:3588 `banquetLines` |
| 少年界線 | 已有閘門 | LifeProtoScene.ts:3535、3549 以 `isAdultHousehold()` 判斷；`weddingGuestActions(..., isAdultHousehold())` 於 3642 傳入 |
| 測試 | 已有兩份 | `tests/StreetChatAndWeddingGuest.test.ts`、`tests/WeddingGuestQHeads.test.ts`；未跑 |
| 存檔 | 本功能不寫新欄位 | 未查：`openWeddingGuest` 內只有 UI 與 onDone，未見存檔寫入 |

## 4. 結論與未決

- 程式、素材、文字鍵、測試都已在 c1282c30 內，旗標是唯一的開關。翻成 true 前，需要：
  1. 跑 `WeddingGuestQHeads` 與 `StreetChatAndWeddingGuest` 兩份測試（未跑）。
  2. 核對四語 `life.wedding_guest.*` 鍵是否齊全（未核）。
  3. 實機看一次（未做）：小窗版面、少年家戶的按鈕呈現。
- 與「走過去聊」（第一段註解）是否共用入口，註解疑似錯位，需 PM 確認。
- 開旗標屬功能決策，不由我改；本報告不建議直接翻 true。
