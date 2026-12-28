# 打聽情報存檔欄位草案（待裁，**先不要套**）

底：r8＋`intel-v2-delta-r8.patch`。裁定通過後套 `docs/patches/intel-save-fields-draft.patch`。

## 欄位（都選填，不改存檔版號）
- `intelBought?: IntelReport[]`：本季買過的情報（不含文字，顯示時依語系重組）。
- `falseIntel?: { ok, nationId, season, believed }[]`：放出去、下一季生效的假消息；信不信在放的當下就定了，重讀檔不會重抽。

舊檔沒有欄位＝空。換季抽完天下事件就清掉兩者；讀檔時季數不是「下一季」的一律丟掉；開新局清空。扣款後立刻存檔。

## 要一起裁的事
- **不上傳伺服器**：伺服器白名單沒有這兩欄，客戶端送出前會濾掉（已在 `SyncServerRoots`、`SaveCompatTotal` 兩個測試登記）。所以換裝置或用雲端存檔蓋回本機時，情報會消失（放過的假消息一樣失效，錢不退）。要跨裝置就得改 `server/schema/sync06-patch-whitelist.ts` 並部署。
- 伺服器重演與銀兩扣款的對帳沒有檢查。

## 驗證
全套 24483 過、1 紅、4 跳；1 紅是上述白名單交叉檢查，登記後只重跑 `SaveCompatTotal`、`SyncServerRoots`、`IntelSave`，未重跑全套。型別無新增錯。沒測真實的存檔→關遊戲→讀檔，也沒實機看。
