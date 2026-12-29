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
| 文字（i18n） | 四語齊全 | `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json` 各含 8 個 `life.wedding_guest.*` 鍵（title、bless、bless_line、toast、toast_line、chat、chat_line、leave），與程式用到的 8 鍵逐一相符 |
| 喜酒台詞 | 已有 | `assets/resources/data/antigravity-1217/wedding-lines.json`；LifeProtoScene.ts:3588 `banquetLines` |
| 少年界線 | 已有閘門 | LifeProtoScene.ts:3535、3549 以 `isAdultHousehold()` 判斷；`weddingGuestActions(..., isAdultHousehold())` 於 3642 傳入 |
| 測試 | 已有兩份 | `tests/StreetChatAndWeddingGuest.test.ts`、`tests/WeddingGuestQHeads.test.ts`；未跑 |
| 存檔 | 無寫入 | `openWeddingGuest`（LifeProtoScene.ts:3626–3654）只改自身文字並重繪，沒有任何 session 呼叫、存檔寫入或獎勵入帳；三個動作（祝賀、敬酒、聊天）只換台詞 |

## 4. 測試與驗證結果

- 基準（旗標 false）：`WeddingGuestQHeads` 1/1 通過；`StreetChatAndWeddingGuest` 2/2 通過，共 3 過 0 敗。
- 旗標臨時改 true（僅一次性工作樹，未提交）：同樣 3 過 0 敗。
- **注意：這個結果沒有證明功能可用。** 兩份測試都不引用 LifeProtoScene，旗標對它們沒有影響，綠燈等於沒測到賓客小窗本身。要驗證需要新測試，直接驅動 LifeProtoScene 的喜酒流程。
- 測試檔只匯出 suite 工廠、不能直接執行，本次以一次性 runner 註冊後執行，runner 已刪，未入庫。
- 工作樹已還原（checkout 後乾淨）並移除。

## 5. 結論與未決

- 程式、素材、文字鍵、測試都已在 c1282c30 內，旗標是唯一的開關。
- 歷史：本機為淺層複製（shallow），d07f1687 是本地歷史的最底端（根提交）。它是否為整包合併提交、真正加入時間可能更早，**查不到**。
- 與「走過去聊」（第一段註解）是否共用入口，註解疑似錯位，需 PM 確認。
- 翻 true 前還需要：實機看一次（未做）：小窗版面、少年家戶的按鈕呈現；以及能真正驅動喜酒流程的測試（目前沒有）。
- 開旗標屬功能決策，不由我改；本報告不建議直接翻 true。
