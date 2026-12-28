# 補測：雲端同步、裝備、冷封存、lordDeeds（基底 r9+pair/all+market-tea；補丁 out/fu/fix3.patch）
雲端＝本機 127.0.0.1 跑倉庫 server/src/sync 記憶體版；客戶端用真 SyncManager／CloudSaveSync（本機檔以 migrateFuMerge 代讀檔、套用用 stub）。
## 真問題與修正（紅：新測 7 失敗/1 過 → 綠：全過）
1. 雲端舊、本機已併：只送差異，雲端仍留 fu-shou；衝突後本機私銀 800→1110、碎片 12→20（重複相加）。重現：雲端放併前檔→讀舊檔→傅彤私銀+10→同步（cloudOld409）。
   修 SyncManager：雲端那份也先併再套本機差異（同錨點與 409 兩路）。
2. 顯示名「傅肜」與「傅彤」同時存在時變「傅彤~m」（避撞號誤及顯示字）。修 FuMergeMigration：只對代號避撞。
## 結果（y1/y5/y10，修後 21/21 過）
- 情境：雲端舊(同錨點/409/離線後重開)、雲端已併本機舊、兩邊各併後有新進度、重套失敗取伺服器版、從 player.save.bak 退回：不帶回 fu-shou、不重複相加、再同步不變。
- 裝備：傅肜衝突欄武器卸回倉庫(不刪)、另一件轉傅彤；lordSum 次數相加、事蹟筆數不減(5/33/63)；generals_active 併一筆(str 82)；二讀僅 savedAt 變、console.error 0。
- 冷封存：兩筆歷史紀錄都保留、id 都成 fu-tong（不併筆），是否要併請裁。
## 驗證
tsc(test) 0；cc-check 652＝基底；四道守門＋同步相關共 111/0。全套 24509 過 1 敗：I18nPermission，基底不含修正也敗(本地基底提交所致)。無存檔欄位/SAVE_VERSION 變更。
## 沒測到／已知限制
- 舊版(797)客戶端在雲端已併後回寫：推論可能帶回 fu-shou，未測、舊版改不到。
- 本次執行確認雲端乾淨後不再拉；他裝置舊版又上傳而錨點沒變(無行動紀錄)偵測不到。
- server-cf／正式後端、真 GameSession.applySnapshot、syncFull 路徑、雲端上的冷封存(本就不上傳)未測。
- 既有(非傅肜)：套用極快時 onSaved 會蓋掉衝突後的基準（測試 stub 加 20ms）；離線未送出的變更重開後不補送。
