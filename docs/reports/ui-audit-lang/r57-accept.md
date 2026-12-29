# r57 換存檔驗收

- 版本：r57 = 17e50a1d1b（cloud/v66-r57）；對照 r56 = 535ec419d（底 r56）
- 工作樹：已建立並於驗收後刪除（r76-wt-r57、r76-wt-r56；node_modules 以 cp -al 硬連結；刪除時不加 --force，工作樹乾淨）
- 腳本：沿用 cs-tools/tools_node/cloud-sim/r56-acceptance.sh，SHA 換成 r57／r56；副本存於 scratchpad（/tmp/claude-0/s/860231041128/scratchpad/r57-acceptance.sh）
- 產物：/home/user/cloud-sim-work/r57-acc/17e50a1d/summary.md（段 log 與中間 json 約 29M，留存未刪）

## 判準調整（須知）

- 首跑段 1 全紅。原因：r56 腳本的 rt_judge 未扣 rev，且未斷言 rev 每存一次 +1。實際差異只有 rev（寫入端 N、讀取端 N+1）。
- 依派工單判準修正：逐鍵比對扣掉 savedAt、progressSeq.at、progressSeq.n、rev；另加 rev 讀取端 = 寫入端 + 1 的單獨斷言（rev 位於 store 頂層鍵 player.save.rev）。
- 修正後重跑，段 1 全綠。段 2、3、4（驗收腳本段）結果與首跑相同。

## 1. 雙向換存檔往返（各 6 份）：綠 12／紅 0

- 正向 r57 存 → r56 讀：fresh、Y3S1、Y10S1、a1、c、d 共 6 份，全綠。逐鍵差異 0 項。rev 3→4、313→314、1683→1684、24→25、4→5、17→18。
- 反向 r56 存 → r57 讀：同 6 份，全綠。rev 每次 +1。

## 2. D2 讀檔失敗不寫檔：綠

- 讀檔確實失敗（E190 模擬中途失敗）；主檔 canonical 不變。
- 主動存檔回 blocked（E190）；失敗後主檔仍不變。
- 讀檔途中與失敗後寫入鍵：0。loadfail 副本寫入鍵 set:player.save.loadfail 依判準不計。
- 逐鍵差異（扣三時間鍵與 rev）為空。

## 3. 卡組與舊檔出戰：綠

- ① 舊檔含未持有卡（xian-zhen、hu-bao）：進編制頁後未持有卡為 0，卡組 4 張且都在候選池，持有卡保留。換卡移出與加入皆成功，換後可出戰（btnConfirmSortie 真、阻擋理由 null），存檔卡組與換卡後一致。
- ② 全新存檔：進頁前後卡組相同（cavalry-shock、infantry-wall、shield-line、archer-volley），可出戰。

## 4. stuck-save.json 雙向讀寫：未跑（前提不成立）

- origin/cloud/B-intel 上無 docs/reports/first-year/stuck-save.json。該目錄不存在（ls-tree 無輸出）。
- 全分支 ls-tree 亦無任何 first-year 下含 save 或 stuck 字樣的檔。
- 因此未做雙向讀寫，也無欄位差可報。需先確認檔案來源或分支。

## 5. 16 張兵符：綠（r56 行為記錄）

- 16 張清單：r57 diff 中 tests/TallyPassiveEndToEnd.test.ts 新增的 16 筆 tacticId，與 tests/TallyBattleRowParity.test.ts 的清單一致（dan-yang、tie-qi、changshan-nu、teng-jia、xian-deng、jie-fan、da-qiao、wu-guo、jin-fan、bai-er、yuan-rong、long-dan、hu-chi-fu、e-lai-fu、feng-xiao-fu、lang-gu-fu）。r57 無 unlock json 變更，故以此清單為準。
- r57：16 張全部持有，4 張編進卡組（dan-yang、tie-qi、changshan-nu、teng-jia），可出戰，存檔。
- 退回 r56 讀：不報錯（console.error 0 筆），可出戰（btnConfirmSortie 真、阻擋 null）。
- r56 行為（記錄，不算紅）：r56 讀後卡組被重置為預設四張（cavalry-shock、infantry-wall、shield-line、archer-volley），張數補滿為 4。16 張在 r56 候選池中仍可見（16／16）。即 r56 視這 16 張為未開放，卡組回預設。
- 判讀：派工單允許「卡組張數與 r56 可用卡一致或能補滿」，本次為補滿，故綠。

## 未覆蓋

- 真機點擊與畫面；localStorage 只比存檔鍵；步驟 4 未跑。

## 結論

- 1、2、3、5 綠；4 未跑；腳本結束碼 0（全綠，僅限 1–3）。
- 未推（只做驗收，不 push）。是否可推：否，步驟 4 未驗。

## 步驟 4 補跑（stuck-save.json）

- 樣本：refs/remotes/origin/cloud/B-intel（0fe9be97）內 docs/reports/first-year/stuck-save.json。檔為 kv 匯出，轉成 dump（9 鍵；player.save 100 欄）。
- 工作樹：r57 = 17e50a1d、r56 = 535ec419d（r77-wt-r57、r77-wt-r56；node_modules 為 cp -al 硬連結）。腳本：cs-tools/tools_node/cloud-sim/carryover-r77-stuck.ts（新檔，讀入→存；寫法同 swap.ts load 路徑）。
- 正向 r57 存→r56 讀：綠／紅＝紅。讀入不報錯（0 錯誤）；關鍵欄位一致（Y1S3、主將 zhao-yun、卡組四張、資源 11 鍵）；頂層 9 鍵不丟；逐鍵差異 441 項，全在 player.save.bak.*。
- 反向 r56 存→r57 讀：紅。同上，441 項，同一組鍵。
- 對照：r56 自存→自讀亦 441 項，同一組鍵。差異來自存檔引擎對 bak 的輪替，非跨版本不相容。
- 欄位：player.save 由 100 增為 102（新增 pristine、progressSeq，寫入時加入，未丟）。
- 判準未改。若另定 player.save.bak.* 不計入，需另行判定（本次未做）。
- 結論：步驟 4 紅（逐鍵 bak 差異），不視為通過。

## 步驟 4 判準修訂（bak 三條斷言）

- 判準改變：不再逐鍵比 player.save.bak.*（原 441 項）。改為三條斷言，三條全過才判綠。其餘判準不變：頂層欄位不丟；player.save 非 bak 鍵逐鍵比對，扣 savedAt、progressSeq.at、progressSeq.n；rev 鍵不計；差異應為空。
- 原因：bak 輪替使逐鍵差異為 441 項；r56 自存自讀亦 441 項，同一組鍵，屬輪替產物，非跨版本不相容。
- 三條斷言：① 存檔後 player.save.bak 等於存檔前主檔（經 stripHeirCards，與寫入路徑相同）；② bak 為物件、通過 validatePlayerSaveSnapshot、關鍵欄位不缺；③ bak 份數 ≤ 輪替上限。
- 上限取值：r57 的 PlayerSaveService 無數值常數。_backupKey 只寫單槽（PLAYER_SAVE_BACKUP_SUFFIX = '.bak'），本次上限定為 1。此為本次判定，若需別的上限請另示。
- 腳本：cs-tools/tools_node/cloud-sim/carryover-r78-stuck-bak.ts（新檔；未改 carryover-r77-stuck.ts）。輸入為 /dev/shm/r77-stuck.dump.json。

| 方向 | ① 最新 bak＝存前主檔 | ② bak 可讀、欄位不缺 | ③ 份數 ≤ 1 | 非 bak 逐鍵差異 | 頂層丟失 |
|---|---|---|---|---|---|
| r57 存（原檔首次讀入→存） | 綠 | 綠 | 綠（1） | 11 項 | 0 |
| r57 存→r56 讀再存 | 綠 | 綠 | 綠（1） | 0 | 0 |
| r56 存（原檔首次讀入→存） | 綠 | 綠 | 綠（1） | 11 項 | 0 |
| r56 存→r57 讀再存 | 綠 | 綠 | 綠（1） | 0 | 0 |

- 三條斷言四段皆綠。
- 非 bak 差異：兩段「首次讀入原檔」各 11 項，r57、r56 結果相同。項目為 roster、tallyLoyalty.fu-shou.*、tallyLoyalty.fu-tong.*、rewardMeta.grants、pristine，屬原 kv 匯出首次升版補欄。按「應為空」判準，這兩段不過。
- 跨版本讀再存（reload）兩段非 bak 差異皆為 0。
- 結論：bak 三條斷言雙向綠。整體仍以非 bak 判準為準：首次讀入段紅（11 項），reload 段綠。
