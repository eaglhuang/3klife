結論：未見銀兩/道具重複入帳或主存檔被舊分頁蓋掉；但出巡的本機暫存不受版本戳保護，可讓同一趟出巡民心入帳兩次（v65 dbdc9a63e5，輕度）。

1. [確認] 同一趟出巡結算兩次。重現：A 出巡走 2 段 → 開 B（大廳開機把它當強制關閉結算）→ A 再走一段（暫存又寫回，A 尚未察覺落後、無提示）→ 重整後再結算。
   實測民心 60→62→64。LobbyScene.ts:2937-2947、2976；OutingFlow.ts:306；OutingInflight.ts:39（不查 runId、無寫入閘門）。
   反駁後仍成立：出巡過程不寫主存檔，A 無從察覺；上限為每季 ±10，靈玉有每日 grantKey 不重發。
2. [部分確認] 同理，舊分頁 A 的待領錦囊寫進本機（OutingBoxGate.ts:58），重整後新進度判定未領、可補發，疊在「強制關閉不給盲盒」的七成結算上。
   只實測到判定可補領，未跑實際入帳；同一 seed 只發一次，且盒子是 A 真的打出來的，算輕微。
3. [確認、無玩法影響] 舊分頁會把 localStorage 名冊蓋回舊版（主存檔仍是新版）：rosterBlocked 要等存檔被擋才生效（PlayerSaveService.ts:1316；PlayerRosterService.ts 的 persist）。
   實測快取剩 [base]、主存檔 [base,newchild]。反駁：讀檔以存檔內名冊覆寫快取，只可能污染「重新開始備份」裡的 roster 欄位，而還原後讀檔同樣蓋回。
4. 提示：沒有 storage 事件監聽，閒置舊分頁不提示、畫面是舊數字；要到寫檔被擋才彈「另一個分頁有較新的進度」（LobbyScene.ts:1238）。戰鬥中存檔暫緩（GameSession.ts:12653），要到結算才知道，該場白打。
5. 舊分頁仍可執行「重新開始／還原上一局」蓋掉新局（PlayerSaveService.ts:1598，換局不比對）；屬玩家確認的操作且新局會進備份，未列缺陷（讀碼，未實測）。
6. 出戰、換季、領獎、抽卡、入學、買賣：都落在 player.save 整份快照，寫入時版本戳比對與寫入同一交易（PlayerSaveService.ts:1382；IndexedDbAdapter.ts:97），舊分頁整筆被拒。此項靠讀碼與既有 tests/SaveMultiTab.test.ts（本次未重跑、未逐動作交錯）。
建議：出巡暫存帶分頁擁有者（比照戰鬥續打的 owner）或 runId 已結算記號；寫入前過 writable()。
方法：同一記憶體後端兩套 service/session＋假 localStorage，臨時腳本（已隨工作樹移除）；結算步驟照 LobbyScene 呼叫順序模擬，未跑 Cocos 畫面。
