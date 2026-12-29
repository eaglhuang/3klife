# r62 驗收：讀存 roundtrip（服務層 ServiceLoader store）

- 驗收對象：cloud/v66-r62 = 4863f12e54252b4c27dc92c6dbe334dcb854af06（底 r61 = 07517b23）
- 對照：r61 = 07517b2378dd3b13b68aadb82f581c610937e354
- 原始輸出：docs/reports/ui-audit-lang/r62-accept-roundtrip.out.txt

## 結論

兩份樣本、A（雙向）、B（單向）皆綠。紅數為 0，非 pristine 差異數為 0。唯一差異是 B2 樣本讀入時新增 `pristine` 一鍵，屬允許項；sample2 無新增。卡組、兵符（tallyHoldings／tallyCards／tallyLoyalty）、虎符（tallyLoyalty，見限制 4）、裝備（inventory）、坐騎（stable）、學府（academy）、roster、mercenaries、nurture、commandOutbox 皆逐值相同。bak 三條各段皆綠。

與 r61 結果一致（r61 驗收亦為差異 0、B2 新增 pristine 一鍵）。

## 段落與結果

| 段 | 流程 | B2 真實存檔 | sample2 |
|---|---|---|---|
| A-1 | r61 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| A-2 | r62 讀 A-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| A-3 | r61 讀 A-2 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| B-1 | r61 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| B-2 | r62 讀 B-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |

每段判準一（讀入）綠、判準二（第 1 輪僅允許 pristine 新增）綠、判準四（第 2、3 輪差異 0）綠、判準五（bak 三條）綠。

key-compare（自寫，扣 savedAt、rev、progressSeq.at／n、bak*）：每段「前版→後版」皆僅 pristine 新增，其餘 0 筆。群組計數與逐值比對皆相同。B2 的 `pristine` 值為 false，屬新增一鍵。

計數（樣本）：B2 deck 4、roster 17、inventory 5、tallyLoyalty 11、startingTalisman 4、mercenaries 4、commandOutbox 394 筆，無 academy、無 stable、無 tallyHoldings、tallyCards。sample2 deck 4、tallyHoldings 18、tallyCards 18、stable 1、academy 7 鍵、roster 14、inventory 2、mercenaries 3、commandOutbox 1 筆。各段末存檔計數與樣本相同。

## 段流程說明

- A 為三段接力，各段 = 讀入上段存檔後存 3 輪。A-2 即「r62 讀」加「r62 存」。
- B 為兩段接力（B-1 r61、B-2 r62），與 A 的前兩段同法但獨立重跑、獨立產物。
- 各段啟動前後 ROOT 的 `git status --porcelain` 皆為 0 行，HEAD 與派工單一致。

## 限制與偏差（照實記）

1. 比對用 key-compare 為本次另寫，不入產物。規則同 r61，並另列群組計數與逐值比對。
2. 腳本來源為 r43-wt 磁碟上的未追蹤檔 `r59-b2-roundtrip-svc.ts`，未改動。以副本在 scratchpad 執行，ROOT、R_IN、R_OUT、R_RAW_OUT 由環境變數指定。
3. 腳本橫幅寫死「樣本：/dev/shm/b2y3.json」與「工作樹：r86-wt-r58」，兩樣本段皆顯示此字樣。實際樣本與 ROOT 以段頭與該段 R_IN 為準。sample2 段仍跑在 r61／r62 的 ROOT 上。
4. 「虎符」依 T 指示，對應 GameSession 寫入存檔的 tally 鍵，本次以 tallyLoyalty 列為虎符。樣本內容：B2 有 tallyLoyalty 11 鍵（前後逐值相同）；sample2 的 tallyLoyalty 為空（0 鍵），其 tallyHoldings 18、tallyCards 18 鍵逐值相同。tallyHoldings／tallyCards 與上方「兵符」所列同一組鍵，在本報告中指同一組，未另拆。startingTalisman 是開局傳承靈符，不是虎符，另列：B2 有 4 鍵、sample2 無此鍵，前後逐值相同。
5. B2 樣本取自 288f7151 的 `docs/reports/unseen-screens-b2/y3-spring-save.json`，以 git show 寫入 /dev/shm，未寫進工作樹。sample2 取 `r59-sample2.json` 的 `kv["player.save"]` 作為 S0。
6. 執行時 stderr 有環境警告（Node 無 indexedDB，回退 legacy storage；未傳入 hostNode，音效停用）。屬 Node 測試環境限制，不影響存檔比對，與 r61 同。
7. 兩棵驗收工作樹以 cp -al 硬連結 node_modules，未用 symlink。
8. r43-wt 主倉帶有既存未提交變更（非本次產生），本次未動。本報告與產物為新增的未追蹤檔。

## 未完成項

無。
