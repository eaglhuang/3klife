# 存檔整套（底 origin/cloud/v66-r23 801f1e7a65，已含 save-guard；未推送、未部署、伺服器未改）
series/ 依序 git apply（fields2.patch＝五支合併；取代舊 fields.patch）。整套：tsc 0、全套 25194 過 0 紅 5 略（含守門）。restart-confirm 未併。
1-heir-keys-keep：傳承鍵跟舊局走、只搬不刪（原 fix2-r18，解 save-guard 衝突）。只依賴 r23。
2-save-fields：progressSeq／pristine／heirCards、卡片標來源局、SaveAutoResolve（未接線）。依賴 1（測試按「重開後本機卡進整局備份」寫）。
3-retired-games：依賴 2。手機記換掉的編號（player.save.retired），還原撤銷；雲端是作廢局就不接回、不在其上套差異。
4-unification-seen：依賴 2、3（同檔上下文）。新欄 unificationSeen；不改畫面檔。
5-cross-tests：依賴 1～4。重開→存檔→關→開→還原，每步卡片、兩槽、備份、旗標（雙份槽開啟）。
反證：fields 各情境轉成測試（舊版 10 紅、現綠）；heir、save-guard 反證測試在全套內。
伺服器端只有設計與純函式 mergeAccountRetired＋測試：驗證通過才併手機紀錄，之後拒收作廢局推送。三欄與 unificationSeen 未進白名單，不上傳。
取捨待裁：雲端仍是作廢局時，新局暫不上傳（雲端原樣保留），要伺服器配合才能接續。若伺服器不回 409 直接收差異，仍可能混檔（未驗證）。
互讀：舊 r23 讀新檔再存，四欄不變、無頂層欄位遺失；新版讀回同；舊檔新版可讀（pristine=false）。
大小（30＋30 卡、新局快照、雙份槽）：遊玩中總量 170k→320k 字元（+150k，約 5MB 的 6%）；重開後約 153k→154k（卡在整局備份）。每存 +2.9ms（Node）。
seq＋pristine 70B；教官卡約 4.2KB、英靈約 0.7KB／張。
限制：匯入別局且本機有他局卡時，外來卡停放、畫面看不到；卡片標記約 25 字元／張；升級前的舊卡歸目前這局；未跑實機／瀏覽器。
指定子集跑法下 SaveGuard「連續切背景」會紅（基底 r23 同樣），全套與單跑皆綠。
