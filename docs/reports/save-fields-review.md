# fields.patch 反駁（r18 1330590caa；重現：同目錄 refute-repro.ts，放 tests/_ref.ts 跑）
結論：「空間不足不犧牲」「存檔判斷可靠」不成立。
## 實測（MemoryStorage＋模擬容量）
1. 掉資料：20 張卡、空間緊，存檔先刪光 .loadfail／.prerestore，仍放不下才丟 heirCards；無卡時兩份保留。(_saveStamped→_saveNow→_dropOldestCopy)
2. 重新開始：同條件回 BACKUP_FAILED（基底 r18 同重現：成功、兩份副本保留）。
3. 舊局卡帶進新局：restart 後新局 heirCards 含舊卡、pristine=false。
4. 匯入別局：外來卡永久併入本機、本機卡 stars 0→9；再存回自己那局仍帶著，無法移除。
5. 誤判新局：第 0 季加武將／神諭次數（合成快照），pristine=true，遇不同編號雲端即 adopt-cloud（有備份，但違反手機為主）。
6. 還原上一局：舊編號若已記為換掉，resolveSaves 回 adopt-cloud，剛還原的局又被蓋掉。
7. 讀寫：每次 save 的 get 由 1 增為 5 次；load 20 次與基底相同。
## 推論（未實測）
- 雲端缺 npcPlayerId 時忽略流水號只比年季（E：同年季即手機蓋雲端、留備份）；舊檔各裝置補不同號。
- 同局分岔時流水號是「存檔次數」非進度，存得多的舊年份可蓋掉玩得遠的手機（符合規則4、牴觸規則1）。
- 判斷尚未接線、伺服器未收三欄：5、6 目前不影響玩家；1～4 不受開關限制，上線即生效。
建議：配額錯誤先丟 heirCards 再清副本；restart 信封去 heirCards；換局時清或標記卡來源；還原時撤銷「已換掉」。
