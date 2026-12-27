**結論**：雲端存檔換機**實際未啟用**（預設不連任何伺服器）；就算強制開啟，換機也不符設計——第二台被 403 擋死，修掉驗證後仍會靜默掉進度，且單機離線一次雲端就永久停更。
現況：①舊路徑 SyncManager 位址預設空（core/systems/SyncManager.ts），建置設定無注入；伺服器是單一帳號記憶體假實作(server/src/sync.ts:40)。
②新路徑 server-cf 需 GAME_API_URL/localhost，只上傳命令；save.pull 僅取版本號(CommandUploader.ts:54-57)、不套快照；每台各自訪客帳號，客戶端未接 auth/restore。
設計依據（docs/遊戲規格文件/系統規格書/）：雲端伺服器架構總綱:83「綁定後可跨裝置」、:93「連線時 save.pull 對帳、顯示最後同步時間」；命令上傳…協定規格書-shards/shard-b.md:69-75（409 重套→失敗 server-wins **並提示本機部分進度以雲端為準**；兩邊差異大**讓玩家選**）；伺服端存檔快照…規格書.md:75-77（409 下發雲端快照覆蓋）。
實跑：真 ServiceLoader/GameSession/SyncManager/CloudSaveSync＋repo 的 server/src/sync.ts 架在 127.0.0.1；y1/y3 同一局真存檔。「重開」＝新存檔服務重讀、記憶體佇列歸零。RAW＝現況金鑰；AUTH＝**測試假設**第二台能拿到當前金鑰。
|情境|RAW|AUTH|符合設計|
|---|---|---|---|
|①A 先傳(Y4S1)，B 舊檔(Y2S1)開遊戲|開啟零請求；存檔 403，雲端保住 A|開啟零請求仍看舊檔；玩一季後 409→server-wins，B 該季作廢|否（未開場對帳）|
|②B 舊檔先傳，A(Y4S1)後連（同工作階段/重開皆同）|A 403，雲端永遠停在舊 B|**A 倒退成 Y2S2，8 季消失**，再存即蓋掉磁碟|否（沒有選擇畫面）|
|③兩邊離線各玩、先後連上|復網零請求，之後 400，雲端停 Y2S1|同左|否|
合併(merged)分支本次一次都沒走到（409 全是 server-wins），**未重現重複入帳**；日誌重複 0。
**最小重現**
1. 換機鎖死：A 同步一次（金鑰輪換）→B 用初始金鑰存檔→delta 403，pull 亦無權；無任何提示（sync.ts:163；SyncManager.ts:96）。
2. 掉 8 季：雲有 B(Y2S1)；A 離線換季 8 次；B 連線換季 1 次；A 連線換季 1 次→A 變 Y2S2；再玩一季、重開仍是 Y2S3。提示只有「已同步為最新進度」。
3. 套用不落盤：②或①的 server-wins 後，記憶體 Y4S1、磁碟仍是 B 舊檔 Y2S2；不再操作就重開→舊檔配新錨點，之後 delta 400（core/managers/CloudSaveSync.ts:105-125 只 applySnapshot 不存檔）。
4. 離線即永久停更（不必換機）：同步一次→離線換季 4 次→復網：佇列 4 筆、零請求；再玩 4 季皆 400。因 queued/failed 也推進基準(CloudSaveSync.ts:78)，佇列只在 _pendingSaveForOnline 有值才送而無人設定(SyncManager.ts:949-956)。
5. 既有存檔第一次開同步：基準＝剛讀的檔(CloudSaveSync.ts:55-60)，只送差異→400，雲端一直是空的。
6. 限流：開 10 次/分，連玩 12 季→429，雲端停 Y3S4、本機 Y5S1，之後未補送（壓縮時間下實跑，真人節奏觸發頻率未驗）。
建議（未改，啟用前必修）：開場 pull 對帳；成功才推進基準、失敗保留可重送；套用後立即落盤；覆蓋前讓玩家選並備份本機；真帳號驗證；移除 ?syncServer=。
重跑：out/sz/cloud_harness.ts 放回工作樹 zz/cloud.ts（AUTH 兩輪內建；LIMIT=1 跑限流）。
