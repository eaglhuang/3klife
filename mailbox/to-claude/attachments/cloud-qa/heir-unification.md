# heirCards 與 unificationSeen 觸發情境與落盤量測（1231）

基底：d07f168715。測試檔：tests/HeirUnificationSave1231.test.ts（只加測試，未改遊戲程式）。補丁：docs/patches/heir-unification-tests-r41.patch（git apply --check 於獨立 worktree 通過）。

## heirCards
- 正式入口：GameSession.retireGeneral（GameSession.ts:12869）→ LegacyService.retireGeneral（LegacyService.ts:145、176）→ 退役自動存檔，stampSaveFields 寫入 heirCards（SaveCarryFields.ts:176）。
- 觸發：退役存檔 1 次（寫入 player.save 帶 heirCards 的次數）。沒卡時 0 次。V66Switches 沒有 heirCards 的開關，「開關關」情境不存在。
- 讀回：讀進遊戲再存，副本仍是同一張卡。
- 換局：restartWithBackup 的備份會剝除副本（PlayerSaveService.ts:2006 stripHeirCards），卡本體回到 mentor_cards；還原後主檔不帶 heirCards，再存一次才重新標上（累計 2 次）。
- 位元組（JSON 的 UTF-8）：無卡 5858、1 張 6466（差 608，其中副本子樹 557）。
- 最大張數：未找到教官卡上限的程式；測試量到 10 張（連續退役 10 位），副本子樹 5574，整檔 16879。實際上限取決於名冊人數，未窮舉。

## unificationSeen
- 正式入口：GameSession.markUnificationSeen（GameSession.ts:7289），由 LobbyScene.ts:7819 在關結局頁時呼叫；判斷用 pendingUnification（GameSession.ts:7274）。
- 觸發：關結局頁存檔 1 次；重複呼叫不再寫。
- 讀回：pendingUnification 為 null，不重播。
- 新局：startNewGame 清旗標（GameSession.ts:5729）；createSnapshot 只在 true 時寫入（GameSession.ts:14450），新局快照沒有此鍵；新局可再跳。
- 位元組：有 8184、無 8161，差 23（`,"unificationSeen":true`）。
- 注意：統一的城池狀態是直接注入 _worldSave（與既有 Unification.test.ts 相同），未走真實攻城路徑；判斷與關閉用的是正式方法。

## 送雲端前剝除
- SyncManager.ts:583：withoutHeldBack 剝除 unknownServerRoots；全量同步在 841 套用，增量在 606、620-621。
- SyncServerRoots.ts:186 SEND_UNKNOWN_ROOTS_TO_SERVER 固定 false；191-193 unknownServerRoots 回傳不在伺服器白名單的欄位。兩鍵都不在 SERVER_SAVE_ROOTS 中，故被剝除。
- CloudSaveSync.ts:29-32 WORLD_OWNED_ROOTS 也列出兩鍵，衝突套用時從本機補回。

## 驗證
- 新測試檔 3 項全過（heirCards 2 項、unificationSeen 1 項）。
- npx tsc --noEmit -p tsconfig.test.json：exit 0。
- 未跑全套測試。
