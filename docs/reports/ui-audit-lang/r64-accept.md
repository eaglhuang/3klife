# r64 驗收：讀存 roundtrip（服務層 ServiceLoader store）

- 驗收對象：cloud/v66-r64 = dba523706791a09c2ffb8588ffb7a08f096e9997（底 r63 = f4e9a99220b6328347acc2005eac559c09fea581）
- 原始輸出：docs/reports/ui-audit-lang/r64-accept-roundtrip.out.txt

## 結論

兩份樣本、A（雙向）、B（單向）皆綠。紅數為 0。非 pristine 差異數為 0。唯一差異是 B2 樣本第一輪讀入後新增 `pristine` 一鍵（值 false），屬允許項；sample2 無新增。卡組（deck）、兵符（tallyHoldings／tallyCards）、虎符（tallyLoyalty）、startingTalisman（另列）、裝備（inventory）、坐騎（stable）、學府（academy）、roster、mercenaries、nurture、commandOutbox 皆逐值相同。bak 三條各段皆綠。

與 r63 結果一致。預期「無存檔欄位異動、僅 pristine 允許差異」成立。

## 段落與結果

| 段 | 流程 | B2 真實存檔 | sample2 |
|---|---|---|---|
| A-1 | r63 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| A-2 | r64 讀 A-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| A-3 | r63 讀 A-2 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| B-1 | r63 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| B-2 | r64 讀 B-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |

每段判準一（讀入）綠、判準二（第 1 輪僅允許 pristine 新增）綠、判準四（第 2、3 輪差異 0）綠、判準五（bak 三條）綠。

key-compare（另寫，扣 savedAt、rev、progressSeq.at／n、bak*，commandOutbox 納入比對）：各段「輸入→輸出」皆僅 B2 第一輪新增 pristine，其餘 0 筆。B2 全鏈（樣本→A-3、樣本→B-2）與 sample2 全鏈（樣本→A-3）差異皆僅 pristine 或 0 筆。

群組計數（相對樣本，A-3 與 B-2 相同）：B2 deck 4、tallyLoyalty 11、startingTalisman 4、inventory 5、roster 17、mercenaries 4、commandOutbox 394 筆、tallyHoldings／tallyCards 0。sample2 deck 4、tallyHoldings 18、tallyCards 18、stable 1、academy 7 鍵、roster 14、inventory 2、mercenaries 3、tallyLoyalty 0 鍵、commandOutbox 1 筆。各群組皆相同。

## 限制與偏差（照實記）

1. 腳本為 r43-wt 磁碟上的本機未追蹤檔，未改動原檔。以副本在 scratchpad 執行，橫幅已改為執行時帶入：樣本路徑取 R_IN（未給時為 /dev/shm/b2y3.json），工作樹取 R_ROOT，並印出 HEAD 與 status --porcelain 是否為 0 行。所有段的 ROOT 與 HEAD 皆取自各段啟動時的輸出，與本次工作樹一致。
2. 比對用 key-compare 與群組比對為本次另寫，不入產物。規則同 r63。
3. 「虎符」對應存檔的 tallyLoyalty 鍵。B2 有 11 鍵、sample2 為 0 鍵，前後逐值相同。tallyHoldings／tallyCards 為兵符，B2 為 0 鍵、sample2 各 18 鍵，前後逐值相同。startingTalisman 為開局傳承靈符，不是虎符，另列：B2 有 4 鍵，前後逐值相同；sample2 無此鍵。
4. B2 樣本取自 288f7151 的 `docs/reports/unseen-screens-b2/y3-spring-save.json`，以 git show 寫入 /dev/shm，未寫進工作樹。sample2 取 `r59-sample2.json` 的 `kv["player.save"]`，寫入 /dev/shm。
5. 腳本 SAMPLE 常數仍讀 /dev/shm/b2y3.json（即使以 R_IN 指定 sample2 或接續段，該檔仍需存在），此為既有寫法，本次僅改橫幅，未改讀取邏輯。
6. 執行時 stderr 有環境警告（Node 無 indexedDB，回退 legacy storage；未傳入 hostNode，音效停用）。屬 Node 測試環境限制，不影響存檔比對，與 r63 同。
7. 兩棵驗收工作樹以 cp -al 硬連結 node_modules，未用 symlink。驗收後依序移除（先確認乾淨）。
8. r43-wt 主倉帶有既存未提交變更（非本次產生），本次未動。本報告與產物為新增的未追蹤檔。
9. B 段定義：B-1 為 r63 讀樣本並存 3 輪，B-2 為 r64 接續讀 B-1 結果並存 3 輪，即單向 r63→r64 一跳。

## 未完成項

無。
