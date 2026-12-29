# 結業連線券遺失：只讀碼結論（列 v67，不做補丁）

底：cloud/v66-r59 = c1282c30。只讀碼，未改程式、未跑遊戲。

## 結論
幾乎碰不到。列 v67 作補強，不是現有大量損失。

## 依據
- 綁定時機：LobbyScene.ts:1329 在 start() 內同步呼叫 bindWalletAuthority（全專案唯一呼叫者），先於大廳亮出，不等登入或網路。大廳不可能先於綁定開啟。
- 學府入口是否只在大廳內：未查。
- 入帳失敗原因（RewardCommands.ts）：WALLET_UNAVAILABLE（只在綁定前發生，且只影響 mentorTickets）、REWARD_UNAVAILABLE、REWARD_SETTLE_ROLLBACK（包住任何入帳錯誤）、REWARD_GRANT_KEY_CONFLICT、REWARD_BUNDLE_NOT_FOUND（配表未載入）。玩家正常流程幾乎碰不到；離線與存檔失敗未查。
- 失敗後沒有補發路徑；領取紀錄正確（失敗不寫 grantKey，不會誤記已領）。

## 四處嚴重度（失敗皆只 console.warn、無重試）
1. 結業 GameSession.ts:2426：連線券 10 張（S 評級 15 張）。走 io 路徑，不等配表；最有可能的一支，但仍屬冷啟動極端情況。
2. 學期 :3664：每學期 5 張，共 2 次（第 12、24 回合）；fire-and-forget，之後再寫紀錄會再領一次，有部分自癒。
3. 戰後里程碑 :5263-5275：道具戰法筆記 1 或 3 個（KILL_100 另送天氣道具）；不走錢包，只受配表未載入影響（未查）。
4. 軍令狀 :5286-5290：道具軍令狀 1～2 張；每勝都會重試，最耐失敗。

## 未決
- 學府入口是否只在大廳內（未查）。
- 離線與存檔失敗的入帳行為（未查）。
- 季末、成就、任務、街訪首訪的發獎寫法（未查）。
- 若 v67 要補，建議用 support-ticket:graduation:<childId> 鍵做判斷；E2 補丁（5564c8cc）讓一次性領獎紀錄永久保留，故不需新存檔欄位。
