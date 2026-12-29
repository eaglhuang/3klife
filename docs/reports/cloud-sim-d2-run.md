# 換存檔驗收重跑（D2）

基底：d07f168715aa4546014518d46d51eb732055b6a3（r41）。腳本：tools_node/cloud-sim/accept.sh（以 bash 呼叫）。

## 兩次結果

| 項目 | 乾淨 r41 | 套 r41-swapacc-fix.patch 後 |
|---|---|---|
| ①舊存檔讀入 | 綠（6/6） | 綠（6/6） |
| ②存→讀→存往返 | 綠（6/6，差 0） | 綠（6/6，差 0） |
| ③換局／換存檔／換帳號 | 綠（但只跑到同局配對，見下） | 綠（同上） |
| ④新存檔給舊版讀 | 綠（6/6，丟欄 0） | 綠（6/6，丟欄 0） |
| ⑤送雲端前拿掉欄位 | 綠（未拿掉 0 鍵） | 綠（未拿掉 0 鍵） |
| 結束碼 | 0 | 0 |
| 耗時 | 72 秒（含 cp -al 與舊版工作樹） | 60 秒 |

## 樣本（重產，seed=1，36 季，mode=active）

| 版本 | 檔 | 耗時 | 大小 |
|---|---|---|---|
| d485a21e5e | Y3S1.json | 約 41 秒（整批） | 823,799 B |
| d485a21e5e | Y10S1.json | 同上 | 2,669,261 B |
| 131458dc39 | Y3S1.json | 約 40 秒（整批） | 864,671 B |
| 131458dc39 | Y10S1.json | 同上 | 2,791,187 B |

重產會覆寫已追蹤的 fresh.json，已還原；新樣本為未追蹤檔，未入庫。

## 與交接檔預期不符的地方

- 交接檔預期乾淨 r41 的 ③ 應紅（首戰旗標殘留）。本次兩次皆綠。
- 原因：accept 配對只跑到同局（g131-fresh↔Y10S1、gold-fresh↔Y10S1）。跨局配對需要 LONG_SAVES、UB_SAVES 的真實存檔，這兩批不在倉庫，也不在本機。
- 因此本次驗收無法區分修前與修後，結果不能作為補丁有效的證據。補丁的有效性仍依 docs/reports/swapacc-verdicts.md 的修前紅測試（tests/StreetUnlockAfterFirstBattle.test.ts）。
- 需要：真實存檔的來源，或在驗收中加入不靠真實存檔的跨局配對。

## 其他

- tools_node/cloud-sim/accept.sh 在倉庫為 100644，無法直接執行。
- 型別檢查 `npx tsc -p tsconfig.test.json --noEmit`：在 r41 工作樹為 0 錯（但 r41 工作樹的依賴來自 r41 的 lock，與 D-quality 的 package.json 不同，D-quality 的 package.json 少了幾個 script）。
