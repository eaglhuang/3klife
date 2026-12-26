# 1227-c 小補丁三項（wt-l3 commit c402bccb27，基底 fef2435631，未 push）
## ① 禮物慢回
- 超過 1.5 秒的開局禮物，結束後（成功或失敗）再存一次（onGiftLate），失敗走背景重試＋提示；禮物不重發
## ② 抽池逾時：判定「會」，已改
- 重放本身一致：遲到的 reward.roll 照常寫命令紀錄與種子（LocalApiAdapter.ts _emitRecord；RewardCommands.ts:305-343），
  POOL_DESTINY 無貨幣＝B 級（CommandTier.ts:58-63），伺服器用同一種子重演（server-cf/src/commands/RewardReplay.ts）
- 但本機抽不寫紀錄：伺服器紀錄的名單與玩家拿到的不同（server-cf 沒有宿命名單驗證）
- 重複給（讀碼推得，未重現）：遲到命令用「執行當下」的發將入口（LobbyScene _rollDestinyRound）；
  若其間開過轉蛋畫面換成真入冊（_ensureGachaRewardPools），會多入冊 10 將
- 改法：逾時不改本機抽，跳重試視窗續等同一筆（不重送）；API 明確失敗才照舊本機抽。機率／規則／次數未動
- 視窗字沿用 ui.save_load_timeout.*（寫的是「讀取存檔花太久」，用在抽池不完全貼切，可再裁定）
## ③ 選出身存檔一直失敗
- 重試用完以 LobbyScene._showToast 顯示 ui.save.retry_failed
## 驗證
- tsc 0 錯；LetterStuck1227c 13 項及相關 14 套全過；3 種突變（拿掉補存、改回本機抽、拿掉提示）各轉紅
- 沒驗到：實機／Cocos（重試視窗層序、轉向）、LobbyScene 重試視窗接線無測試、全套沒跑
## 追加（存檔永不回應）
- 重試一次仍逾時：視窗多「重新整理」（reloadApp，佇列隨頁面丟掉）；仍不改本機抽
- 重轉等待中按重轉／確定：提示 ui.loading
