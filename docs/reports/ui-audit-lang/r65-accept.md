# r65 驗收：讀存 roundtrip（服務層 ServiceLoader store）

- 驗收對象：cloud/v66-r65 = 91ee303954606e800b0fb2f4f18e082df7130c89（底 r64 = dba523706791a09c2ffb8588ffb7a08f096e9997）
- 原始輸出：docs/reports/ui-audit-lang/r65-accept-roundtrip.out.txt

## 結論

兩份樣本、A（雙向）、B（單向）皆綠。紅數為 0。非 pristine 差異數為 0。唯一差異是 B2 樣本第一輪讀入後新增 `pristine` 一鍵（值 false），屬允許項；sample2 無新增。卡組（deck）、兵符（tallyHoldings／tallyCards）、虎符（tallyLoyalty）、startingTalisman（另列）、裝備（inventory）、坐騎（stable）、學府（academy）、roster、mercenaries、nurture、commandOutbox 皆逐值相同。bak 三條各段皆綠。

與 r64 結果一致。預期「無存檔欄位異動、僅 pristine 允許差異」成立。

seasonPass（通行證）：兩份樣本皆無此欄，記為「樣本無此欄」。讀入前後與每段存檔前後、讀回後共 14 個觀察點，全部為 ABSENT（無此鍵），未出現新增、移除或值變動。

## 段落與結果

| 段 | 流程 | B2 真實存檔 | sample2 |
|---|---|---|---|
| A-1 | r64 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| A-2 | r65 讀 A-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| A-3 | r64 讀 A-2 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| B-1 | r64 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| B-2 | r65 讀 B-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |

每段判準一（讀入）綠、判準二（第 1 輪僅允許 pristine 新增）綠、判準四（第 2、3 輪差異 0）綠、判準五（bak 三條）綠。

key-compare（另寫，扣 savedAt、rev、progressSeq.at／n、bak*，commandOutbox 納入比對）：B2 各段「輸入→輸出」皆僅第一輪新增 pristine，其餘 0 筆；B2 全鏈（樣本→A-3、樣本→B-2）非 pristine 差異合計 0。sample2 全鏈差異皆 0。

群組計數（相對樣本，A-3 與 B-2 相同）：B2 deck 4、tallyLoyalty 11、startingTalisman 4、inventory 5、roster 17、mercenaries 4、commandOutbox 394 筆、tallyHoldings／tallyCards 0；B2 無 stable、academy、inventoryRecords 鍵。sample2 deck 4、tallyHoldings 18、tallyCards 18、stable 1、academy 7 鍵、roster 14、inventory 2、mercenaries 3、inventoryRecords 19、tallyLoyalty 0 鍵；sample2 無 startingTalisman 鍵。各群組前後皆相同。

## 限制與偏差（照實記）

1. 段流程依 r64 慣例：一次執行即「讀入＋存 3 輪」，故 A 為三段（r64、r65、r64），B 為兩段（r64、r65）。B-1 與 A-1 步驟相同，仍分開執行。
2. 腳本為 r43-wt 磁碟上的本機未追蹤檔，未改動原檔。以副本在 scratchpad 執行，橫幅改為執行時帶入 ROOT、HEAD 與 status --porcelain。副本另加 seasonPass 觀察行（SP），不影響讀寫邏輯。
3. 比對用 key-compare 與群組比對為本次另寫，不入產物。規則同 r64。
4. B2 樣本取自 288f7151 的 `docs/reports/unseen-screens-b2/y3-spring-save.json`，以 git show 寫入 /dev/shm，未寫進工作樹。sample2 取 `r59-sample2.json` 的 `kv["player.save"]`，寫入 /dev/shm。兩者於驗收後已刪除。
5. 腳本 SAMPLE 常數仍讀 /dev/shm/b2y3.json（既有寫法），本次以副本保留此路徑。
6. 執行時 stderr 有環境警告（Node 無 indexedDB，回退 legacy storage；未傳入 hostNode，音效停用）。屬 Node 測試環境限制，不影響存檔比對，與 r64 同。
7. 兩棵驗收工作樹以 cp -al 硬連結 node_modules，未用 symlink。驗收後依序移除（先確認乾淨）。
8. r43-wt 主倉帶有既存未提交變更（非本次產生），本次未動。本報告與產物為新增的未追蹤檔。
9. seasonPass 比對：樣本無此欄，屬「樣本無此欄」，未推斷其存在或預期值。

## 未完成項

無。
