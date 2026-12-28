> 註：本報告部分結論已被 cloud-overwrite-guard-review.md 下修（{}／缺名冊不掉檔；真伺服器正常流程幾乎到不了）。fix5 單獨不視為完成。

# 雲端殘缺快照覆蓋本機（本機＝y3 真存檔 R27/Y3S1/銀2320；真 GameSession＋SyncManager＋CloudSaveSync；fetch 假、409 由腳本給、儲存在記憶體）
實測｜v64 ae06a01459、v65 797ab87c35、r11 三版結果相同，都會丟：
實測｜409 後雲端為「全新空局」(同或不同 npcId)→記憶體立刻換成 R13/Y1S1/無銀；第1次再存寫進主檔，第2次連 bak 也換掉，重開仍是空局。名冊空→R0，同樣落檔。
實測｜cityEconomy 缺鍵或 {}→城池經濟被換掉並落檔。syncFull 直接呼叫同樣會套用。
實測｜{}、缺 roster/gameTime：套用丟例外，記憶體摘要未變、之後存檔被拒(E190)、磁碟完好。
實測｜缺 deck：記憶體半清（名冊已換 13 人、名冊鏡像同步變），存檔被拒、磁碟完好、重開回 R27。故既有機制已擋「半清落檔」。
實測｜snapshot:null、404：pull 回 null→本機不動。重開遊戲只讀本機檔。
推論｜pullLatest 只在 SyncManager 內用、syncFull 遊戲內無呼叫端（搜尋所得）。
實測(搜尋)｜同步位址預設空字串，倉庫內無 setServerUrl 呼叫端或設定檔開啟；單機預設走不到。屬「開雲端存檔前必修」。
## 補丁（只改 CloudSaveSync＋新測；不依賴 fix4）
fix5-r11.patch：不含 fix4，實測 fix5→fix4 可疊。fix5-v65.patch：v65 底。
做法：{}、本機有而雲端缺 schemaVersion/savedAt/gameTime/roster/deck、名冊空、cityEconomy 空、另一局且季數較少→不套用、回報衝突；缺 cityEconomy 鍵且同局→沿用本機。
實測｜紅 8/11→綠；修後各情境磁碟保留（下列例外）；r11 同步套件＋四道守門 122/0、v65 97/0、tsc 0。r11＋fix5 全套 24562 過 1 敗(I18nPermission，基底既有紅)。
未擋（請裁）｜同一 npcId 但進度倒退的完整雲端檔仍照伺服器為準套用（實測）；另一裝置「重新開始」的新局會被擋（推論）。
未解（推論）｜被擋時 SyncManager 已採用雲端錨點，雲端維持殘缺、不再 409；提示沿用「套用失敗/重試」框，重試無作用，文案待定。
沒測｜真伺服器、實機 UI、戰鬥進行中收到衝突。
