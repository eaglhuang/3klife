# v67 草稿：城主字串解不開時保留原字串（未核准併入）

狀態：草稿，未核准併入。版本：v67。分支：cloud/v67-pure-1。
範圍：只寫紅測試與分析；未實作、未改 assets/、未加存檔欄位。
紅測試檔 `tests/WorldOwnerCodePreserve.test.ts` 已本地提交（b5e129763），未推送。

## 問題

- `decodeCityOwners` 解不開（太長、壞字元、版本碼不符）回 null（WorldCityOwnerCode.ts:74-89）。
- 讀檔 gate 關時 `ownerCode` 為 null（WorldCityOwnerCode.ts:100），存檔 `worldCityOwnersField` 走 `startCityOwners`（WorldCityOwnerCode.ts:121-123）。
- 存檔恆寫（GameSession.ts:14391），讀檔接線見 GameSession.ts:15057-15059。
- 結果：壞字串下一次存檔就被開局表覆寫，原字串消失。

## 紅測試結果

| 案例 | 結果 | 說明 |
|---|---|---|
| (a) 正常字串讀→存 | PASS | — |
| (b) 太長字串（64 字，體 62 > 61） | FAIL | 存檔後被開局表覆寫 |
| (c) `W1:z…` 不認得字元 | FAIL | 同上 |
| (d) (c) 兩輪讀→存 | FAIL | 第一輪即被覆寫，第二輪同 |
| (e) 占城後存讀 | PASS | — |

守門與檢查：tsc 0 錯；IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard 皆 exit 0。

## 修法分析（不實作）

1. 只在記憶體保留 raw：解碼失敗時把原字串存在 GameSession 記憶體欄位（旁邊於 `_cityOwnerCode`，GameSession.ts:14374 附近），不改解碼規則。
2. 存檔時寫回：`createSnapshot` 組 `worldCityOwners` 時（GameSession.ts:14391），若 raw 存在且城主表來源是備援（無 worldCities、無玩家變動），直接寫 raw；否則照常 `worldCityOwnersField`。
3. 不加存檔欄位：沿用既有 `worldCityOwners` 欄。
4. gate 開的路徑：`materialize` 只在 decoded 非 null 時發生（WorldCityOwnerCode.ts:101）；raw 需在 decoded 為 null 時同樣記住，否則 gate 開時存檔仍會覆寫（WorldCityOwnerCode.ts:51-53 的 fallback）。
5. 待 T 裁：壞字串存在時，玩家打下一城（captureOwnerOnly，WorldCityOwnerCode.ts:106）無法寫進壞字串。候選：(i) 保留 raw、占城不寫入（玩家占城丟失）；(ii) 占城時放棄 raw、寫新字串（壞字串被覆寫，但由玩家行為造成）。屬規則取捨。
6. 若修法被判定必須新增存檔欄位：停，回報「需 T 裁」，不實作。目前分析不需要新欄位。

## 玩家占城合併做法：候選點（只列位置）

- WorldCityOwnerCode.ts:106-112 `captureOwnerOnly`：占城的城主寫入點。
- WorldCityOwnerCode.ts:51-53 `cityOwnersForSave`：存檔城主來源選擇。
- WorldCityOwnerCode.ts:121-123 `worldCityOwnersField`：存檔欄位組裝。
- WorldCityOwnerCode.ts:98-103 `resolveCityOwnersOnLoad`：讀檔分流。
- GameSession.ts:14374 `_cityOwnerCode`：記憶體城主欄位。
- GameSession.ts:14391：存檔寫入點。
- GameSession.ts:15057-15059：讀檔解碼與接線點。

## 需 T 裁

- 第 5 點：壞字串時占城的優先序（保留 raw 或覆寫）。
