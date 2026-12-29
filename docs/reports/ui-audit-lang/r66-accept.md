# r66 驗收：讀存 roundtrip（服務層 ServiceLoader store）

- 驗收對象：cloud/v66-r66 = 9fb77914b6cb37ddd24006de9332071a2d4ed3e9（底 r65 = 91ee303954606e800b0fb2f4f18e082df7130c89）
- 原始輸出：docs/reports/ui-audit-lang/r66-accept-roundtrip.out.txt

## 結論

兩份樣本、A（雙向，含 B2 鏈 A-4）、B（單向）皆綠。紅數為 0。非 pristine 差異數為 0。
唯一差異是 B2 樣本第一輪讀入後新增 `pristine` 一鍵（值 false），屬允許項；sample2 無新增。
卡組（deck）、兵符（tallyHoldings／tallyCards）、虎符（tallyLoyalty）、startingTalisman（另列）、
裝備（inventory）、坐騎（stable）、學府（academy）、roster、mercenaries、commandOutbox、
itemAcquisitionLog、salaryLedger 皆逐值相同。bak 三條各段皆綠。

seasonPass：兩份樣本皆無此欄，記為「樣本無此欄」，未推斷其存在。

## 段落與結果

| 段 | 流程 | B2 真實存檔 | sample2 |
|---|---|---|---|
| A-1 | r65 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| A-2 | r66 讀 A-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| A-3 | r65 讀 A-2 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |
| A-4 | r66 讀 A-3 結果、存 3 輪（僅 B2，供②） | 綠；差異 0 | 不適用 |
| B-1 | r65 讀樣本、存 3 輪 | 綠；差異 1（pristine 新增） | 綠；差異 0 |
| B-2 | r66 讀 B-1 結果、存 3 輪 | 綠；差異 0 | 綠；差異 0 |

key-compare（扣 savedAt、rev、progressSeq.at／n、bak*，commandOutbox 納入比對）：
各段輸入→輸出皆僅 B2 第一輪新增 pristine；全鏈（樣本→A-3、樣本→A-4、樣本→B-2）非 pristine 差異合計 0。sample2 全鏈差異皆 0。

群組計數（B2，全鏈相同）：deck 4、tallyLoyalty 11、startingTalisman 107B、inventory 5、roster 17、mercenaries 4、commandOutbox 394、itemAcquisitionLog 12、salaryLedger 3；無 stable、academy、inventoryRecords 鍵。
群組計數（sample2，全鏈相同）：deck 4、tallyHoldings 18、tallyCards 18、stable 1、academy 7、roster 14、inventory 2、mercenaries 3、inventoryRecords 19、commandOutbox 1；無 startingTalisman、storyMeta、itemAcquisitionLog 鍵。

## 兩項特別檢查

### ① 第 2 年中途存檔讀進 r66

- 樣本都不在第 2 年中途：B2 為第 3 年第 1 季（春，totalSeasonsElapsed=8）；sample2 為第 1 年第 1 季（Governance）。寫明在此。
- 因此另做合成對照：以 B2 存檔為底，只改 gameTime 為第 2 年第 3 季、totalSeasonsElapsed=6（已過春、夏）。這是合成資料，非真實存檔。
- 結果：
  - 讀入 r66 不報錯；3 輪存讀 bak 三條綠；差異 0（含 pristine 以外無新增）。
  - storyMeta.seen 前後皆只有 `SEASON_STORY_first_year_zumao`（count 1），無 YEAR2_LETTER 相關鍵被補進。
  - itemAcquisitionLog 前後皆 12 筆、gameTime 不變，未見補發入帳。
  - 注意：r66 只改了年二信的 UI 與資料與測試（Year2LetterDesk.ts、Year2LettersZh.ts、year2-letters.json），存檔載入路徑（ServiceLoader、PlayerSaveService、OutboxSaveStore）在 r65→r66 之間未改。
- 未驗：「驅動跑兩季以上不卡死」未做。本次腳本只做讀存，沒有季推進驅動器。
- 限制：年二信由 story.trigger 觸發。本次探測時 story.trigger 回 STORY_NOT_FOUND（找不到劇本 YEAR2_LETTER_spring_a），即使 story-config.json 內有該劇本定義。原因未查。結果是年二信觸發路徑沒有真正跑起來，所以「是否會在讀入時補發」只是靠靜態比對與讀存差異為 0 來支撐，未直接觀察到推進。

### ② storyMeta.seen 跨 r65／r66 保留

- 樣本狀況：B2 有 storyMeta（seen 一筆 zumao、seq 1、done 1）；sample2 無此欄（樣本無此欄）。
- 做法：B2 鏈 A-2（r66 存）→ A-3（r65 讀寫）→ A-4（r66 讀）。比對 A-2 輸出與 A-4 輸入的 storyMeta、itemAcquisitionLog、salaryLedger、inventory。
- 結果：storyMeta.seen 保留（1 筆，at 與 count 不變）；itemAcquisitionLog 12 筆、salaryLedger 3 筆前後一致，未見重發獎勵。key-compare 全鏈差異 0。
- 未完整驗的部分：「r66 寫入新的年二信紀錄」這一步未達成。試用 story.trigger 寫入 YEAR2_LETTER_spring_a、summer_a，回 STORY_NOT_FOUND，無寫入。因此本次只驗到「既有 seen 紀錄跨 r65／r66 保留、不重發」，未驗到「r66 新寫入的年二信 seen 紀錄跨版本保留」。後者需先解決 STORY_NOT_FOUND，列為未完成。

## 限制與偏差（照實記）

1. 段流程以 r65 腳本為準。A-4 與 y2 對照段為本次加做。
2. 腳本為工作樹內磁碟上的本機未追蹤檔，未改動原檔。執行時以 scratchpad 副本，橫幅改為 shell 於執行前印出 ROOT、HEAD、status --porcelain。
3. key-compare 與群組比對為本次另寫，不入產物。
4. B2 樣本取自 288f7151 的 `docs/reports/unseen-screens-b2/y3-spring-save.json`，以 git show 寫入 /dev/shm；sample2 取 `r59-sample2.json` 的 `kv["player.save"]`。驗收後已刪。
5. 執行時 stderr 有環境警告（Node 無 indexedDB，回退 legacy storage；未傳入 hostNode，音效停用）。屬 Node 測試環境限制，同 r65。
6. 兩棵驗收工作樹以 cp -al 硬連結 node_modules，未用 symlink。驗收後依序移除。
7. 合成 y2 對照與 story.trigger 探測為本次自加，非派工單原定樣本；已於 roundtrip 輸出檔頭標明。

## 未完成項

- ①「驅動跑兩季以上不卡死」未做（無季推進驅動器；樣本不在第 2 年中途）。
- ② 「r66 新寫入年二信紀錄後跨版本保留」未驗（story.trigger 回 STORY_NOT_FOUND，原因未查）。
- seasonPass：樣本無此欄，未驗其存在與否。
