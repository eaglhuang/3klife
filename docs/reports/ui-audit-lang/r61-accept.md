# r61 驗收：讀存 roundtrip（服務層 ServiceLoader store）

- 驗收對象：cloud/v66-r61 = 07517b2378dd3b13b68aadb82f581c610937e354（底 r60 = 4285f195）
- 對照：r60 = 4285f195cdd07eb4c4d9a56bec9ad336ef5f5dcf
- 原始輸出：docs/reports/ui-audit-lang/r61-accept-roundtrip.out.txt

## 結論

兩份樣本、A（雙向）、B（單向）皆綠。非 pristine 差異數為 0。唯一差異是 B2 樣本讀入時新增 `pristine` 一鍵，屬允許項；sample2 無新增。卡組、兵符（tallyHoldings／tallyCards／tallyLoyalty）、裝備（inventory）、坐騎（stable）、學府（academy）、roster、mercenaries、nurture 皆逐值相同。commandOutbox 每段記錄逐筆與前版相同。bak 三條各段皆綠。

與 r60 結果一致（r60 驗收亦為差異 0、B2 新增 pristine 一鍵）。

## 段落與結果

| 段 | 流程 | B2 真實存檔 | sample2 |
|---|---|---|---|
| A-1 | r60 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| A-2 | r61 讀 A-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| A-3 | r60 讀 A-2 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| B-1 | r60 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| B-2 | r61 讀 B-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |

每段判準一（讀入）綠、判準二（第 1 輪僅允許 pristine 新增）綠、判準四（第 2、3 輪差異 0）綠、判準五（bak 三條）綠。

計數：B2 deck 4、roster 17、inventory 5（無 tallyHoldings、無 stable、無 academy）、commandOutbox 394 筆。sample2 deck 4、tallyHoldings 18、tallyCards 18、stable 1、academy 有、roster 14、inventory 2、commandOutbox 1 筆。各段末存檔計數與樣本相同。

## 段流程說明

- A 與 B 都以接力檔實作：每段一個 ROOT，讀入上段存檔後存 3 輪，輸出的 raw 作為下段輸入。
- A 的段次依派工單為：r60 存 → r61 讀存 → r60 讀存（對應 A-1、A-2、A-3）。
- B 為 r60 存 → r61 讀，各跑一次，與 A 的前兩段同法但獨立重跑、獨立產物。
- 三段版本的 ROOT、HEAD、`git status --porcelain` 啟動前後皆為 0 行（乾淨）。

## 限制與偏差（照實記）

1. 派工單指定的 `docs/reports/ui-audit-lang/r60-cmp.js` 在本機任何位置都找不到。改用本次另寫的逐鍵比對（規則同 r59／r60：扣 savedAt、rev、progressSeq.at／n、bak*；commandOutbox 另列；pristine 新增僅允許）。比對腳本不在產物內。
2. 腳本來源為 r43-wt 磁碟上的未追蹤檔 `r59-b2-roundtrip-svc.ts`，未改動。以副本在 scratchpad 執行，ROOT 由環境變數指定。
3. 派工單寫的 B2 路徑 `docs/unseen-screens-b2/y3-spring-save.json` 不存在於 288f7151，正確路徑為 `docs/reports/unseen-screens-b2/y3-spring-save.json`，已用 `git show 288f7151:<該路徑>` 取出，寫入 /dev/shm（未寫進工作樹）。
4. sample2 取 `r59-sample2.json` 的 `kv["player.save"]` 作為 S0（以 R_IN 餵入）。
5. 腳本橫幅寫死「工作樹：r86-wt-r58」，這只是字串標籤，實際 ROOT 以段頭為準。
6. 執行時 stderr 有環境警告（Node 無 indexedDB，回退 legacy storage；未傳入 hostNode，音效停用）。屬 Node 測試環境限制，不影響存檔比對，與 r60 同。
7. 本次 r43-wt 主倉的 gc 曾回報「磁碟空間不足」（pack 寫入失敗），加上 worktree 新增時的 gc 警告。磁碟剩餘約 8.5G。主倉未動，但建議另行檢查。

## 未完成項

無。
