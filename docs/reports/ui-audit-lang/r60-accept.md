# r60 驗收：讀存 roundtrip（服務層 ServiceLoader store）

- 驗收對象：cloud/v66-r60 = 4285f195cdd07eb4c4d9a56bec9ad336ef5f5dcf（底 r59 = c1282c30）
- 對照：r59 = c1282c30f80061fa4745c001a8025c6c51ad5afd；r58 = 447e590adcbc683c59f3b6e4c69f3d27c75580a8
- 原始輸出：docs/reports/ui-audit-lang/r60-accept-roundtrip.out.txt

## 結論

兩份樣本、三段版本（A 雙向、B 單向）皆綠。存檔欄位逐鍵差異扣除規則後為 0；唯一差異是 B2 與 sample2 讀入時各新增 `pristine` 一鍵，屬允許項。卡組、兵符（tallyHoldings／tallyCards／tallyLoyalty）、裝備（inventory）、坐騎（stable）、學府（academy）、roster、mercenaries、nurture 皆逐值相同。commandOutbox 記錄逐筆相同。bak 三條各段皆綠。

## 段落與結果

| 段 | 流程 | B2 真實存檔 | sample2 |
|---|---|---|---|
| A-1 | r59 讀 S0、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| A-2 | r60 讀 A-1 結果、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| A-3 | r59 讀 A-2 結果、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| B-1 | r58 讀 S0、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| B-2 | r60 讀 B-1 結果、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |

每段都有：判準一（讀入）綠、判準二（第 1 輪只允許 pristine 新增）綠、判準四（第 2、3 輪差異 0）綠、判準五（bak 三條）綠。

計數：B2 樣本 deck 4、roster 17、inventory 5（無 tallyHoldings、無 stable、無 academy）；sample2 deck 4、tallyHoldings 18、tallyCards 18、stable 1、academy 有、roster 14、inventory 2。各段最終存檔計數與樣本相同。commandOutbox：B2 394 筆、sample2 1 筆，皆不變。

## 版本段資訊

三段啟動時的 ROOT、HEAD、status 皆記在輸出檔。r60、r59、r58 的 `git status --porcelain` 啟動前後皆為 0 行（乾淨）。

## 限制與偏差（照實記）

1. 派工單指定的 `git show 4285f195:docs/reports/ui-audit-lang/r59-b2-roundtrip-svc.ts` 與 `r59-sample2.json` 不存在。兩檔在 r43-wt 工作樹是未追蹤檔（`??`），不在任何 SHA。本次改用 r43-wt 磁碟上的同名檔，腳本未改動。
2. 派工單寫的 B2 路徑 `docs/unseen-screens-b2/y3-spring-save.json` 不存在於 288f7151。正確路徑為 `docs/reports/unseen-screens-b2/y3-spring-save.json`，已用 `git show 288f7151:<該路徑>` 取出，寫入 /dev/shm（未寫進工作樹）。
3. 腳本的 SAMPLE 寫死為 /dev/shm/b2y3.json，S0 可用 R_IN 覆寫。sample2 以 R_IN 餵入（取 kv["player.save"]）。
4. 腳本橫幅文字寫死「工作樹：r86-wt-r58」，這只是字串標籤，實際 ROOT 以啟動時印出的 ROOT 為準（r94-wt-*）。
5. 「雙向」以三段接力實作：每段一個 ROOT 讀入上段存檔、再存 3 輪、輸出作為下段輸入。腳本本身讀與存都在同一 ROOT 內，跨版本靠接力檔。
6. 逐鍵比對為本次另寫的 cmp.js（規則同 r59：扣 savedAt、rev、progressSeq.at/n、bak*，commandOutbox 另列），非腳本內建。

## 未完成項

無。
